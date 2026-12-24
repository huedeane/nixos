// Project
import { focusedMonitorName, hyprExec, hyprLua } from "@shared/service/hyprland"

// In the pages' order, which is also their number keys
export const TARGETS = ["area", "screen", "window"] as const
export type Target = (typeof TARGETS)[number]
export type Capture = "shot" | "record"

// Area is the same as Super+P (hyprland.lua); slurp's -r allows only clicks, no dragging
const SHOT: Record<Target, () => unknown> = {
  area: () => hyprLua("screenshot()"),
  screen: () => hyprExec("grimblast save output - | satty -f -"),
  window: () => hyprExec("SLURP_ARGS=-r grimblast --freeze save area - | satty -f -"),
}

export const capture: Record<Capture, (target: Target) => unknown> = {
  shot: (target) => SHOT[target](),
  record: (target) => hyprExec(`screen-gif.sh start ${target === "screen" ? focusedMonitorName() : target} copy`),
}
