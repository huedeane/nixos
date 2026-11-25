// Libraries
import { createState } from "ags"

// Project
import { hyprLua } from "@shared/service/hyprland"

// Connectors of the monitors whose bar is dimmed: Hyprland's dim_around for a floating TUI is
// drawn below the bar's layer, so hyprland.lua sends `ags request dim <monitor> ...` (none to
// undim) and the bar dims itself to match
const [dimmed, setDimmed] = createState<string[]>([])
export const dimBars = (connectors: string[]) => (setDimmed(connectors), "ok")
// Hyprland only sends it on window and workspace events, so ask for the current state on start
hyprLua("sync_bar_dim(true)")

export { dimmed }
