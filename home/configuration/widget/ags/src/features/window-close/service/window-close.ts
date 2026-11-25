// Libraries
import { execAsync } from "ags/process"

// Project
import { settledLayout } from "@shared/service/hyprland"
import type { Layout } from "@shared/service/hyprland"

export type Target = { address: string; monitor: string; x: number; y: number } | null

// The focused window's top-right corner, relative to its monitor; null when there's none or it's
// fullscreen
const activeCorner = ({ monitors, active: w }: Layout): Target => {
  const monitor = monitors.find((m) => m.id === w.monitor)
  if (!w.address || !monitor || w.fullscreen === 2) return null
  return {
    address: w.address,
    monitor: monitor.name,
    x: w.at[0] + w.size[0] + 1 - monitor.x,
    y: w.at[1] - 2 - monitor.y,
  }
}

export const target = settledLayout<Target>(activeCorner, null)

export const closeWindow = (address: string) =>
  execAsync([
    "hyprctl",
    "dispatch",
    `hl.dsp.window.close({ window = "address:${address}" })`,
  ]).catch(console.error)
