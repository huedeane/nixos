// Libraries
import { createComputed } from "ags"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { batteryState } from "./service/battery"

// Styles
import style from "./style/battery.scss"

app.apply_css(style)

const CHARGING = "󰂄"
const LEVELS = ["󰁺", "󰁻", "󰁼", "󰁽", "󰁾", "󰁿", "󰂀", "󰂁", "󰂂", "󰁹"]

export default function Battery() {
  const isFocused = MonitorFocusContext.use()
  const { percentage, charging, isPresent } = batteryState()

  const icon = createComputed([percentage, charging], (p, c) => {
    if (c) return CHARGING
    return LEVELS[Math.min(9, Math.max(0, Math.floor(p * 10)))]
  })

  return (
    <box
      visible={isPresent}
      cssClasses={isFocused((f) =>
        f ? ["battery", "component", "focused"] : ["battery", "component"],
      )}
      spacing={10}
    >
      <label label={icon} />
      <label cssClasses={["text"]} label={percentage((p) => `${Math.round(p * 100)}%`)} />
    </box>
  )
}
