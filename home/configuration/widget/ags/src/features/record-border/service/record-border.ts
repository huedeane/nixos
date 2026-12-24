// Libraries
import { createState } from "ags"
import GLib from "gi://GLib"

// Project
import { hyprExec } from "@shared/service/hyprland"

export type Region = { x: number; y: number; w: number; h: number }

// The area being recorded, or null when nothing is
const [region, setRegion] = createState<Region | null>(null)
const [what, setWhat] = createState("Area")
const [paused, setPaused] = createState(false)
const [elapsed, setElapsed] = createState("0:00")
const [size, setSize] = createState("")
export { region, what, paused, elapsed, size }

const STATE = `${GLib.get_user_runtime_dir()}/screen-gif`
export const FOLDER_LABEL = "~/Videos/Recordings"

// Size of the video parts so far; the GIF made from them comes out different
const readSize = () => {
  let bytes = 0
  try {
    const dir = GLib.Dir.open(STATE, 0)
    for (let name = dir.read_name(); name; name = dir.read_name()) {
      if (!name.startsWith("part-")) continue
      const file = GLib.MappedFile.new(`${STATE}/${name}`, false)
      bytes += file.get_length()
    }
  } catch {
    // A part can vanish while it's being saved
  }
  return `${(bytes / 1_000_000).toFixed(1)} MB`
}

const TICK_MS = 500
let timer = 0
const stopClock = () => {
  if (timer) GLib.source_remove(timer)
  timer = 0
}
const startClock = (before: number, running: boolean) => {
  stopClock()
  const startedAt = GLib.get_monotonic_time() / 1000
  const tick = () => {
    const ms = before + (running ? GLib.get_monotonic_time() / 1000 - startedAt : 0)
    const seconds = Math.floor(ms / 1000)
    setElapsed(`${Math.floor(seconds / 60)}:${`${seconds % 60}`.padStart(2, "0")}`)
    setSize(readSize())
    return GLib.SOURCE_CONTINUE
  }
  tick()
  timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TICK_MS, tick)
}

export const stopAndSave = () => hyprExec("screen-gif.sh stop")
export const discard = () => hyprExec("screen-gif.sh cancel")
export const togglePause = () => hyprExec(`screen-gif.sh ${paused.peek() ? "resume" : "pause"}`)
// A recording outlives an ags restart, so ask the script about one already going
export const recoverRecording = () => hyprExec("screen-gif.sh status")

const USAGE = "usage: record-border show X Y W H [WHAT] [ELAPSED_MS] [running|paused] | hide"

// `ags request record-border …`, sent by screen-gif.sh
export const handleRecordBorder = (args: string[]) => {
  const [action, ...rest] = args
  if (action === "hide") return stopClock(), setRegion(null), "ok"
  const [x, y, w, h] = rest.slice(0, 4).map(Number)
  if (action !== "show" || [x, y, w, h].some((n) => !Number.isFinite(n))) return USAGE
  const [kind = "Area", ms = "0", state = "running"] = rest.slice(4)
  setWhat(kind)
  setPaused(state === "paused")
  startClock(Number(ms) || 0, state !== "paused")
  setRegion({ x, y, w, h })
  return "ok"
}
