// Libraries
import { createState } from "ags"
import GLib from "gi://GLib"

// Project
import { hyprLua, onHyprEvent } from "./hyprland"

// True while the ScrollOverview plugin is open: it enters the `scrolloverview` submap
// (hyprland.lua) for as long as the overview is up, and Hyprland announces submap changes
const [overviewOpen, setOverviewOpen] = createState(false)

onHyprEvent((event, data) => {
  if (event === "submap") setOverviewOpen(data === "scrolloverview")
})

export { overviewOpen }

// A tap (VNC, touch) enters and clicks at once, so a click this soon after hover opened it is ignored
const HOVER_CLICK_MS = 500
let openedAt = 0
const now = () => GLib.get_monotonic_time() / 1000

// open_overview and toggle_overview in hyprland.lua
export const openOverview = () => {
  if (!overviewOpen.get()) openedAt = now()
  hyprLua("open_overview()")
}
export const toggleOverview = () => {
  if (now() - openedAt < HOVER_CLICK_MS) return
  hyprLua("toggle_overview()")
}
