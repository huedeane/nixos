// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Styles
import style from "./style/dot-divider.scss"

app.apply_css(style)

const DOTS = 3

// Three stacked dots between the parts of a bar pill (VNC, Tailscale)
export default function DotDivider() {
  return (
    <box cssClasses={["dot-divider"]} orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} spacing={4}>
      {Array.from({ length: DOTS }, () => (
        <box cssClasses={["dot"]} />
      ))}
    </box>
  )
}
