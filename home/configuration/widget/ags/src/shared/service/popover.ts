// Libraries
import { Astal, Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"

// Project
import { hyprLua, onFocusMove } from "./hyprland"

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

// Bar popovers close as soon as Hyprland moves focus somewhere else. Otherwise one can lose
// its input grab but stay on screen, ignoring every click and key until it's toggled again
const autoClose = new Map<Gtk.Popover, number>()
// Opening a popover can itself shuffle focus, so ignore events right after it shows
const OPEN_GRACE_MS = 300

export const closeOnFocusLoss = (popover: Gtk.Popover) => {
  popover.connect("show", () => autoClose.set(popover, GLib.get_monotonic_time()))
  popover.connect("closed", () => autoClose.delete(popover))
}

onFocusMove((event, data) => {
  // An empty activewindowv2 is focus leaving every window, not moving to another one
  if (autoClose.size === 0 || (event === "activewindowv2" && data === "")) return
  const now = GLib.get_monotonic_time()
  for (const [popover, shownAt] of autoClose) {
    if ((now - shownAt) / 1000 > OPEN_GRACE_MS) popover.popdown()
  }
})

export const closePopups = () => {
  const count = autoClose.size
  for (const popover of [...autoClose.keys()]) popover.popdown()
  return `${count}`
}
