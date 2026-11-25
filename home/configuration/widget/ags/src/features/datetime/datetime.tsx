// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { pointer } from "@lib/utils"
import { closeOnFocusLoss } from "@shared/service/popover"
import { clockDate, clockTime } from "./service/datetime"

// Styles
import style from "./style/datetime.scss"

app.apply_css(style)

export default function DateTime() {
  const time = clockTime()
  const date = clockDate()
  const isFocused = MonitorFocusContext.use()

  return (
    <menubutton
      cursor={pointer}
      cssClasses={isFocused((f) =>
        f ? ["datetime", "component", "focused"] : ["datetime", "component"],
      )}
    >
      <box spacing={8}>
        <label label={date} />
        <label label={"-"} />
        <label label={time} />
      </box>
      <popover $={closeOnFocusLoss}>
        <Gtk.Calendar />
      </popover>
    </menubutton>
  )
}
