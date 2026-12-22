// Libraries
import { Astal, Gdk } from "ags/gtk4"
import app from "ags/gtk4/app"
import cairo from "cairo"

// Project
import { region } from "./service/record-border"

// Styles
import style from "./style/record-border.scss"

app.apply_css(style)

// Border is drawn just outside the recorded area so it never ends up in the GIF
const WIDTH = 3

export default function RecordBorder(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT } = Astal.WindowAnchor
  const geo = gdkmonitor.get_geometry()

  // Only the monitor holding the region's top-left corner draws it, unless all of it is recorded (no room outside)
  const here = region((r) =>
    r &&
    r.x >= geo.x &&
    r.x < geo.x + geo.width &&
    r.y >= geo.y &&
    r.y < geo.y + geo.height &&
    !(r.w >= geo.width && r.h >= geo.height)
      ? r
      : null,
  )

  return (
    <window
      visible={here((r) => r !== null)}
      namespace="record-border"
      cssClasses={["record-border-window"]}
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.OVERLAY}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.NONE}
      anchor={TOP | LEFT}
      marginLeft={here((r) => Math.max((r?.x ?? 0) - geo.x - WIDTH, 0))}
      marginTop={here((r) => Math.max((r?.y ?? 0) - geo.y - WIDTH, 0))}
      application={app}
      $={(self) => {
        // Let every click pass through to the windows underneath
        self.connect("map", () => self.get_surface()?.set_input_region(new cairo.Region()))
      }}
    >
      <box
        cssClasses={["record-border"]}
        widthRequest={here((r) => (r?.w ?? 1) + WIDTH * 2)}
        heightRequest={here((r) => (r?.h ?? 1) + WIDTH * 2)}
      />
    </window>
  )
}
