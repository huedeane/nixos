import { execAsync } from "ags/process"
import { Gtk } from "ags/gtk4"
import { MonitorFocusContext } from "../../../lib/context"
import app from "ags/gtk4/app"
import style from "./application.scss"
import { hyprLua, pointer } from "../../../lib/utils"

app.apply_css(style)

// Nerd Font icons: view-dashboard for the overview, the NixOS logo for rofi
const ICON_OVERVIEW = "\u{f056e}"
const ICON_NIXOS = "\uf313"

// The bar's left button opens the ScrollOverview on hover and toggles it on click
// (open_overview, toggle_overview in hyprland.lua); the right one opens rofi's app list
const openOverview = () => hyprLua("toggle_overview()")
const openRofi = () => execAsync("rofi -show drun").then(console.log)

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
      onClicked={overview ? openOverview : openRofi}
    >
      {overview && <Gtk.EventControllerMotion onEnter={() => hyprLua("open_overview()")} />}
      <label label={overview ? ICON_OVERVIEW : ICON_NIXOS} />
    </button>
  )
}
