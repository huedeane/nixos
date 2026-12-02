// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { palette } from "@lib/palette"
import { colored, pointer } from "@lib/utils"
import { clickableBorder, closeOnFocusLoss } from "@shared/service/popover"
import { clockDate, clockTime } from "./service/datetime"

// Styles
import style from "./style/datetime.scss"

app.apply_css(style)

const DIVIDER_DOTS = 3

export default function DateTime() {
  const time = clockTime()
  const date = clockDate()
  const isFocused = MonitorFocusContext.use()

  return (
    <menubutton
      $={clickableBorder}
      cursor={pointer}
      cssClasses={isFocused((f) =>
        f ? ["datetime", "component", "focused"] : ["datetime", "component"],
      )}
    >
      <box spacing={12}>
        <label cssClasses={["date", "text"]} label={date} />
        <box cssClasses={["divider"]} orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} spacing={4}>
          {Array.from({ length: DIVIDER_DOTS }, () => (
            <box cssClasses={["dot"]} />
          ))}
        </box>
        <label cssClasses={["time", "text"]} useMarkup label={time((t) => colored(t, palette.yellow))} />
      </box>
      <popover $={closeOnFocusLoss}>
        <Gtk.Calendar />
      </popover>
    </menubutton>
  )
}
