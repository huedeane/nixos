// Libraries
import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { openOverview } from "@shared/service/overview"

// Styles
import style from "./style/hot-corner.scss"

app.apply_css(style)

// As big as the bar's padding (header-bar.scss), so it covers the gap a flung cursor lands in
// before the bar's top-left button
const SIZE = 20

// A monitor's top-left is only a corner when no monitor sits to its left; otherwise the cursor
// passes over it moving between screens
const isLeftmost = (gdkmonitor: Gdk.Monitor) => {
  const { x, y, height } = gdkmonitor.get_geometry()
  return !app.get_monitors().some((m) => {
    const g = m.get_geometry()
    return m !== gdkmonitor && g.x + g.width === x && g.y < y + height && y < g.y + g.height
  })
}

// Top-left hot corner: touching it opens the ScrollOverview, like hovering the bar's button
// (open_overview in hyprland.lua)
export default function HotCorner(gdkmonitor: Gdk.Monitor) {
  if (!isLeftmost(gdkmonitor)) return null
  const { TOP, LEFT } = Astal.WindowAnchor

  return (
    <window
      visible
      namespace="hot-corner"
      cssClasses={["hot-corner"]}
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.TOP}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.NONE}
      anchor={TOP | LEFT}
      application={app}
    >
      <box widthRequest={SIZE} heightRequest={SIZE}>
        <Gtk.EventControllerMotion onEnter={openOverview} />
      </box>
    </window>
  )
}
