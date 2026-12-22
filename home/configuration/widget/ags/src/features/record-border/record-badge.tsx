// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { region } from "./service/record-border"

// Styles
import style from "./style/record-badge.scss"

app.apply_css(style)

// Red in the bar with a blinking dot while screen-gif.sh is recording, gone otherwise
export default function RecordBadge() {
  const isFocused = MonitorFocusContext.use()

  return (
    <box
      visible={region((r) => r !== null)}
      cssClasses={isFocused((f) => (f ? ["record-badge", "component", "focused"] : ["record-badge", "component"]))}
      spacing={10}
    >
      <box cssClasses={["record-dot"]} valign={Gtk.Align.CENTER} />
      <label cssClasses={["text"]} label="Recording" />
    </box>
  )
}
