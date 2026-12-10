// Libraries
import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import cairo from "cairo"

// Styles
import style from "./style/popup-dim.scss"

app.apply_css(style)

type Dim = { window: Astal.Window; area: Gtk.DrawingArea; open: Set<Gtk.Popover>; hole: Gtk.Widget | null }

// One dim layer per monitor, keyed by connector; the bar popovers on it that are open, and the
// button of the newest one, left undimmed
const dims = new Map<string, Dim>()

// The bar components' corner radius ($radius)
const RADIUS = 10

// Adds a bar widget's outline (border box, rounded like the components) to the path, in this
// layer's coordinates
const outline = (dim: Dim, cr: cairo.Context, widget: Gtk.Widget) => {
  const root = widget.get_root() as Gtk.Widget | null
  // The border box: get_width/get_height and compute_point leave out the border and padding
  const [ok, box] = root ? widget.compute_bounds(root) : [false, null]
  if (!ok || !box) return
  // Both surfaces sit at the monitor's top-left; the bar's padding is outside its root widget,
  // so its coordinates are offset by the surface transform
  const [bx, by] = widget.get_native()!.get_surface_transform()
  const [dx, dy] = dim.window.get_surface_transform()
  const [x, y] = [box.get_x() + bx - dx, box.get_y() + by - dy]
  const [w, h, r] = [box.get_width(), box.get_height(), RADIUS]
  cr.newSubPath()
  cr.arc(x + w - r, y + r, r, -Math.PI / 2, 0)
  cr.arc(x + w - r, y + h - r, r, 0, Math.PI / 2)
  cr.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI)
  cr.arc(x + r, y + r, r, Math.PI, (3 * Math.PI) / 2)
  cr.closePath()
}

// Black everywhere but the open popover's button; popup-dim.scss sets the strength
const draw = (dim: Dim, cr: cairo.Context, width: number, height: number) => {
  cr.setSourceRGBA(0, 0, 0, 1)
  cr.rectangle(0, 0, width, height)
  if (dim.hole) outline(dim, cr, dim.hole)
  cr.setFillRule(cairo.FillRule.EVEN_ODD)
  cr.fill()
}

// Mapped only while a popover is open
const sync = (dim: Dim) => {
  dim.area.queue_draw()
  dim.window.visible = dim.open.size > 0
}

// Darkens the whole screen behind the bar's popovers (launcher, notifications), like Hyprland's
// dim_around does for rofi and the floating TUIs, except the button that opened it. It sits on
// the top layer above the bar, and Hyprland draws layer popups after every top-layer surface, so
// the popover stays undimmed. Only mapped while dimming, and on and off at once, without the
// popover's slide: Hyprland drops a layer that never draws anything
export default function PopupDim(gdkmonitor: Gdk.Monitor) {
  const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
  // window and area are filled in as the widgets are built
  const dim = { open: new Set(), hole: null } as unknown as Dim

  return (
    <window
      visible={false}
      namespace="popup-dim"
      cssClasses={["popup-dim-window"]}
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.TOP}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.NONE}
      anchor={TOP | BOTTOM | LEFT | RIGHT}
      application={app}
      $={(self) => {
        dim.window = self
        dims.set(gdkmonitor.connector ?? "", dim)
        // Clicks pass straight through; the popover closes itself on a click outside it
        self.connect("map", () => self.get_surface()?.set_input_region(new cairo.Region()))
      }}
    >
      <Gtk.DrawingArea
        cssClasses={["popup-dim"]}
        hexpand
        vexpand
        $={(self) => {
          dim.area = self
          self.set_draw_func((_, cr, width, height) => draw(dim, cr, width, height))
        }}
      />
    </window>
  )
}

// The hole's bounds in its bar, to notice the button growing while open (Tailscale's pill)
const boundsKey = (widget: Gtk.Widget) => {
  const root = widget.get_root() as Gtk.Widget | null
  const [ok, box] = root ? widget.compute_bounds(root) : [false, null]
  return ok && box ? `${box.get_x()}/${box.get_y()}/${box.get_width()}/${box.get_height()}` : ""
}

// Dims the popover's monitor while it's open, redrawing the hole whenever its button moves or resizes
export const dimAround = (popover: Gtk.Popover) => {
  const dim = () => {
    const bar = popover.get_parent()?.get_root() as Astal.Window | null | undefined
    return dims.get(bar?.gdkmonitor?.connector ?? "")
  }
  let tick = 0
  popover.connect("show", () => {
    const d = dim()
    if (!d) return
    d.open.add(popover)
    d.hole = popover.get_parent()
    sync(d)
    let last = d.hole ? boundsKey(d.hole) : ""
    tick = popover.add_tick_callback(() => {
      const key = d.hole === popover.get_parent() && d.hole ? boundsKey(d.hole) : last
      if (key !== last) (last = key), d.area.queue_draw()
      return true
    })
  })
  popover.connect("closed", () => {
    if (tick) popover.remove_tick_callback(tick)
    tick = 0
    const d = dim()
    if (!d) return
    d.open.delete(popover)
    sync(d)
  })
}
