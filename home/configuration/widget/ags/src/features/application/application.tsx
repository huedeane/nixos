// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { pointer } from "@lib/utils"
import { openOverview, toggleOverview } from "@shared/service/overview"
import { openRofi } from "./service/application"

// Styles
import style from "./style/application.scss"

app.apply_css(style)

// Nerd Font icons: view-dashboard for the overview, the NixOS logo for rofi
const ICON_OVERVIEW = "\u{f056e}"
const ICON_NIXOS = "\uf313"

// The bar's left button opens the ScrollOverview on hover and toggles it on click
// (open_overview, toggle_overview in hyprland.lua); the right one opens rofi's app list
export default function Application({ overview = false }: { overview?: boolean } = {}) {
  const isFocused = MonitorFocusContext.use()

  return (
    <button
      cursor={pointer}
      cssClasses={isFocused((f) => [
        "application",
        "component",
        ...(overview ? ["overview"] : []),
        ...(f ? ["focused"] : []),
      ])}
      onClicked={overview ? toggleOverview : openRofi}
    >
      {overview && <Gtk.EventControllerMotion onEnter={openOverview} />}
      <label label={overview ? ICON_OVERVIEW : ICON_NIXOS} />
    </button>
  )
}
