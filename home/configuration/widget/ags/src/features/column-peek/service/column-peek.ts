// Libraries
import { execAsync } from "ags/process"

// Project
import { settledLayout } from "@shared/service/hyprland"

// Matches general.border_size, so the strip also covers the neighbour's border
const BORDER = 3

export type Side = "left" | "right"
// mw/mh: the monitor's logical size, for the right/bottom margins
export type Peek = { address: string; x: number; y: number; w: number; h: number; mw: number; mh: number }
export type Peeks = Record<string, Partial<Record<Side, Peek>>>

// Scrolling-layout neighbours that hang off the left/right edge of each monitor
const findPeeks = (monitors: any[], clients: any[]): Peeks => {
  const result: Peeks = {}
  for (const m of monitors) {
    const sides: Partial<Record<Side, Peek>> = {}
    result[m.name] = sides
    if (m.specialWorkspace?.name) continue

    const left = m.x
    const right = m.x + m.width / m.scale
    const tiled = clients.filter(
      (c) => c.mapped && !c.hidden && c.workspace.id === m.activeWorkspace.id && !c.floating,
    )
    if (tiled.some((c) => c.fullscreen > 0)) continue

    for (const c of tiled) {
      const x0 = c.at[0] - BORDER
      const x1 = c.at[0] + c.size[0] + BORDER
      const box = {
        address: c.address,
        y: c.at[1] - BORDER - m.y,
        h: c.size[1] + BORDER * 2,
        mw: m.width / m.scale,
        mh: m.height / m.scale,
      }
      if (x0 < left && x1 > left) sides.left = { ...box, x: 0, w: x1 - left }
      if (x0 < right && x1 > right) sides.right = { ...box, x: x0 - left, w: right - x0 }
    }
  }
  return result
}

export const peeks = settledLayout<Peeks>(({ monitors, clients }) => findPeeks(monitors, clients), {})

export const focusWindow = (address: string) =>
  execAsync(["hyprctl", "dispatch", `hl.dsp.focus({ window = "address:${address}" })`]).catch(console.error)
