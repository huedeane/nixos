// Libraries
import { createState } from "ags"

// Project
import { hyprLua, onHyprEvent } from "./hyprland"

// True while the ScrollOverview plugin is open: it enters the `scrolloverview` submap
// (hyprland.lua) for as long as the overview is up, and Hyprland announces submap changes
const [overviewOpen, setOverviewOpen] = createState(false)

onHyprEvent((event, data) => {
  if (event === "submap") setOverviewOpen(data === "scrolloverview")
})

export { overviewOpen }

// open_overview and toggle_overview in hyprland.lua
export const openOverview = () => hyprLua("open_overview()")
export const toggleOverview = () => hyprLua("toggle_overview()")
