// Libraries
import { Gdk, Gtk } from "ags/gtk4"
import Graphene from "gi://Graphene"
import GLib from "gi://GLib"

export const pointer = Gdk.Cursor.new_from_name("pointer", null)

// Global stylesheet at a lower priority than app.apply_css, so each feature's scoped rules beat it whatever the load order
export const applyBaseCss = (css: string) => {
  const provider = new Gtk.CssProvider()
  provider.load_from_string(css)
  Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default()!, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION - 1)
}

// Point a bar popover at the middle of the screen instead of its button
export const centerOnScreen = (popover: Gtk.Popover) => {
  const button = popover.get_parent()
  const root = button?.get_root() as Gtk.Widget | null
  if (!button || !root) return
  const [ok, point] = button.compute_point(root, new Graphene.Point({ x: 0, y: 0 }))
  if (!ok) return
  popover.set_pointing_to(
    new Gdk.Rectangle({
      x: Math.round(root.get_width() / 2 - point.x),
      y: 0,
      width: 1,
      height: button.get_height(),
    }),
  )
}

// Keep a bar popover's right edge on the screen's while it's open, for buttons in the bar's right-hand group; rechecked each frame since the button can grow (Tailscale's pill)
export const alignToScreenRight = (popover: Gtk.Popover) => {
  let tick = 0
  let last = ""
  const align = () => {
    const button = popover.get_parent()
    const root = button?.get_root() as Gtk.Widget | null
    if (!button || !root) return
    const [ok, point] = button.compute_point(root, new Graphene.Point({ x: 0, y: 0 }))
    if (!ok) return
    // Runs before layout: a button about to grow or shrink keeps its right edge, so aim from where its left edge will be, or GTK moves the popover with it for a frame
    const [, natural] = button.measure(Gtk.Orientation.HORIZONTAL, -1)
    const left = point.x + button.get_width() - natural
    const [, width] = popover.measure(Gtk.Orientation.HORIZONTAL, -1)
    const x = Math.min(Math.round(root.get_width() - width / 2), root.get_width()) - Math.round(left)
    const key = `${x}/${button.get_height()}`
    if (key === last) return
    last = key
    popover.set_pointing_to(new Gdk.Rectangle({ x, y: 0, width: 1, height: button.get_height() }))
  }
  popover.connect("show", () => {
    last = ""
    align()
    tick = popover.add_tick_callback(() => (align(), GLib.SOURCE_CONTINUE))
  })
  popover.connect("closed", () => {
    if (tick) popover.remove_tick_callback(tick)
    tick = 0
  })
}

// A closed popover leaves its button stuck in the hover state
export const clearHover = (widget: Gtk.Widget) => {
  widget.unset_state_flags(Gtk.StateFlags.PRELIGHT)
  for (let c = widget.get_first_child(); c; c = c.get_next_sibling()) clearHover(c)
}

// Resolves after `ms` milliseconds on the GLib main loop
export const sleep = (ms: number) =>
  new Promise<void>((resolve) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      resolve()
      return GLib.SOURCE_REMOVE
    }),
  )

// Pango markup for `text` in `color`, optionally bold
export const colored = (text: string, color: string, bold = false) => {
  const span = `<span foreground="${color}">${GLib.markup_escape_text(text, -1)}</span>`
  return bold ? `<b>${span}</b>` : span
}
