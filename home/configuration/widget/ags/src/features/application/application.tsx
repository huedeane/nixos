// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { pointer } from "@lib/utils"
import { openOverview, toggleOverview } from "@shared/service/overview"

// Styles
import style from "./style/application.scss"

app.apply_css(style)

// Nerd Font icon: view-dashboard
const ICON_OVERVIEW = "\u{f056e}"

// The bar's left button opens the ScrollOverview on hover and toggles it on click
// (open_overview, toggle_overview in hyprland.lua)
export default function Application() {
  const isFocused = MonitorFocusContext.use()

  return (
    <button
      cursor={pointer}
      cssClasses={isFocused((f) => [
        "application",
        "component",
        ...(f ? ["focused"] : []),
      ])}
      onClicked={toggleOverview}
    >
      <Gtk.EventControllerMotion onEnter={openOverview} />
      <label label={ICON_OVERVIEW} />
    </button>
  )
}
