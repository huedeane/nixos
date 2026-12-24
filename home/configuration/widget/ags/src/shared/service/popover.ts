// Libraries
import { Astal, Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Graphene from "gi://Graphene"

// Project
import { focusedClientMonitorName, focusedMonitorName, hyprLua, onFocusMove } from "./hyprland"

// Open bar popovers, most recently opened last
const openPopovers = new Set<Gtk.Popover>()

// Hyprland's damage tracking misses parts of bar popovers and leaves stale borders behind,
// so it redraws the whole screen only while one of them is open
export const trackFullRedraw = (popover: Gtk.Popover) => {
  const update = () => hyprLua(`hl.config({ debug = { damage_tracking = ${openPopovers.size > 0 ? 0 : 2} } })`)
  popover.connect("show", () => (openPopovers.add(popover), update()))
  popover.connect("closed", () => (openPopovers.delete(popover), update()))
}

// Super+Shift+F (`ags request focus-popup`): park the cursor in the middle of the newest open
// popover, or hand over to Hyprland's focus_topmost_float when none is open
export const focusPopup = () => {
  const popover = [...openPopovers].at(-1)
  const popup = popover?.get_surface() as Gdk.Popup | null | undefined
  const bar = popover?.get_parent()?.get_root() as Astal.Window | null | undefined
  const monitor = bar?.gdkmonitor?.get_geometry()
  if (!popup || !monitor) return hyprLua("focus_topmost_float()"), "float"
  // The popup's position is relative to the bar, which sits at the monitor's top-left
  const x = Math.round(monitor.x + popup.get_position_x() + popup.get_width() / 2)
  const y = Math.round(monitor.y + popup.get_position_y() + popup.get_height() / 2)
  hyprLua(`park_cursor({ x = ${x}, y = ${y} })`)
  return "popup"
}

// Popovers that slide up before they close, and how to close them
const sliders = new Map<Gtk.Popover, () => void>()
export const dismiss = (popover: Gtk.Popover) => (sliders.get(popover) ?? (() => popover.popdown()))()

// Matches slide-up in style.scss
const SLIDE_UP_MS = 250

// Plays the opening slide in reverse, then closes; a click outside still closes at once, as Hyprland ends the popup itself
export const slideOnClose = (popover: Gtk.Popover) => {
  let timer = 0
  popover.connect("show", () => popover.add_css_class("slide-in"))
  popover.connect("closed", () => {
    if (timer) GLib.source_remove(timer)
    timer = 0
    popover.remove_css_class("slide-in")
    popover.remove_css_class("slide-out")
  })
  sliders.set(popover, () => {
    if (timer || !popover.visible) return
    popover.remove_css_class("slide-in")
    popover.add_css_class("slide-out")
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SLIDE_UP_MS, () => {
      timer = 0
      popover.popdown()
      return GLib.SOURCE_REMOVE
    })
  })
  // Before GTK's own Esc, which closes at once, but after the panel's (clearing a search)
  const keys = new Gtk.EventControllerKey()
  keys.connect("key-pressed", (_, keyval) => {
    if (keyval !== Gdk.KEY_Escape) return false
    dismiss(popover)
    return true
  })
  popover.add_controller(keys)
  popover.connect("destroy", () => sliders.delete(popover))
}

// Bar popovers close as soon as Hyprland moves focus somewhere else. Otherwise one can lose
// its input grab but stay on screen, ignoring every click and key until it's toggled again
const autoClose = new Map<Gtk.Popover, number>()
// Opening a popover can itself shuffle focus, so ignore events right after it shows
const OPEN_GRACE_MS = 300

export const closeOnFocusLoss = (popover: Gtk.Popover) => {
  popover.connect("show", () => autoClose.set(popover, GLib.get_monotonic_time()))
  popover.connect("closed", () => autoClose.delete(popover))
}

// A burst of focus events is judged once it settles: a VNC tap bounces focus to the other monitor and back
const FOCUS_SETTLE_MS = 150
let burstStart = 0
let workspaceMoved = false
let settleTimer = 0

onFocusMove((event, data) => {
  // An empty activewindowv2 is focus leaving every window, not moving to another one
  if (autoClose.size === 0 || (event === "activewindowv2" && data === "")) return
  if (!settleTimer) burstStart = GLib.get_monotonic_time()
  else GLib.source_remove(settleTimer)
  if (event === "workspacev2") workspaceMoved = true
  settleTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, FOCUS_SETTLE_MS, () => {
    settleTimer = 0
    closeIfFocusLeft()
    workspaceMoved = false
    return GLib.SOURCE_REMOVE
  })
})

// Focus left a popover if its monitor lost focus, its workspace changed, or a window on its monitor took focus
const closeIfFocusLeft = () => {
  for (const [popover, shownAt] of autoClose) {
    if ((burstStart - shownAt) / 1000 <= OPEN_GRACE_MS) continue
    const bar = popover.get_parent()?.get_root() as Astal.Window | null | undefined
    const monitor = bar?.gdkmonitor?.connector
    if (workspaceMoved || focusedMonitorName() !== monitor || focusedClientMonitorName() === monitor) dismiss(popover)
  }
}

// The panel's CSS margin (room for its shadow and the gap under the bar) is still the popover's surface, so a click there closes it like one outside
export const closeOnMarginClick = (popover: Gtk.Popover) => {
  const click = new Gtk.GestureClick({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  click.connect("pressed", (_, _n, x, y) => {
    const [ok, bounds] = popover.get_child()?.compute_bounds(popover) ?? [false, null]
    if (!ok || !bounds || bounds.contains_point(new Graphene.Point({ x, y }))) return
    click.set_state(Gtk.EventSequenceState.CLAIMED)
    dismiss(popover)
  })
  popover.add_controller(click)
}

// The frame's border shows hover but lies outside the inner button, so a click there toggles the popover too
export const clickableBorder = (menubutton: Gtk.MenuButton) => {
  const click = new Gtk.GestureClick()
  click.connect("released", (_, _n, x, y) => {
    if (menubutton.pick(x, y, Gtk.PickFlags.DEFAULT) !== menubutton) return
    const popover = menubutton.get_popover()
    if (popover?.visible) dismiss(popover)
    else popover?.popup()
  })
  menubutton.add_controller(click)
}

// Hyprland's Esc bind asks for closePopups on every press, a moment after the panel gets the key; a panel that used Esc itself (folding a list) calls this to stay open
const ESC_BIND_MS = 500
let escUsedAt = -Infinity
export const keepOpenOnEsc = () => (escUsedAt = GLib.get_monotonic_time() / 1000)

export const closePopups = () => {
  if (GLib.get_monotonic_time() / 1000 - escUsedAt < ESC_BIND_MS) return "0"
  const count = autoClose.size
  for (const popover of [...autoClose.keys()]) dismiss(popover)
  return `${count}`
}
