import { createState } from "ags"
import Hyprland from "gi://AstalHyprland"

// True while the ScrollOverview plugin is open: it enters the `scrolloverview` submap
// (hyprland.lua) for as long as the overview is up, and Hyprland announces submap changes
const [overviewOpen, setOverviewOpen] = createState(false)

Hyprland.get_default().connect("event", (_, event, data) => {
  if (event === "submap") setOverviewOpen(data === "scrolloverview")
})

export { overviewOpen }
