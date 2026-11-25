// Libraries
import { createState } from "ags"

export type Region = { x: number; y: number; w: number; h: number }

// The area being recorded, or null when nothing is
const [region, setRegion] = createState<Region | null>(null)

export { region }

// `ags request record-border show X Y W H` / `ags request record-border hide`
export const handleRecordBorder = (args: string[]) => {
  const [action, ...nums] = args
  if (action === "hide") return setRegion(null), "ok"
  const [x, y, w, h] = nums.map(Number)
  if (action !== "show" || [x, y, w, h].some((n) => !Number.isFinite(n))) return "usage: record-border show X Y W H | hide"
  setRegion({ x, y, w, h })
  return "ok"
}
