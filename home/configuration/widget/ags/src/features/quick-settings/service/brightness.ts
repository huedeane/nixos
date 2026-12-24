// Libraries
import { createState } from "ags"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"

// Project
import { STEP, toStep } from "@lib/step"

const BACKLIGHTS = "/sys/class/backlight"
const CONNECTORS = "/sys/class/drm"

const list = (path: string) => {
  const names: string[] = []
  try {
    const dir = GLib.Dir.open(path, 0)
    for (let name = dir.read_name(); name; name = dir.read_name()) names.push(name)
  } catch {
    return []
  }
  return names
}

const readText = (path: string) => {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(path)[1]).trim()
  } catch {
    return ""
  }
}

// A built-in screen's backlight; without one, the monitors themselves over their cable (DDC, ddcutil)
const backlight: string | undefined = list(BACKLIGHTS)[0]

const [brightness, setShown] = createState(0)
const [hasBrightness, setHasBrightness] = createState(backlight !== undefined)
export { brightness, hasBrightness }

// Cheap, so it can be polled; does nothing for monitors
export const refreshBacklight = () => {
  if (!backlight) return
  const read = (file: string) => Number(readText(`${BACKLIGHTS}/${backlight}/${file}`))
  setShown(read("brightness") / Math.max(1, read("max_brightness")))
}

// A monitor that answers: the number of its i2c bus and its highest brightness
type Monitor = { bus: string; max: number }
let monitors: Monitor[] = []

// DisplayPort's own bus is a folder in the connector; other cables only have the ddc link
const busOf = (connector: string) => {
  const own = list(connector).find((name) => /^i2c-\d+$/.test(name))
  if (own) return own.slice("i2c-".length)
  try {
    return GLib.file_read_link(`${connector}/ddc`).match(/i2c-(\d+)$/)?.[1] ?? null
  } catch {
    return null
  }
}

// The i2c bus numbers of the connected monitors
const buses = () =>
  list(CONNECTORS)
    .sort()
    .map((name) => `${CONNECTORS}/${name}`)
    .filter((connector) => readText(`${connector}/status`) === "connected")
    .map(busOf)
    .filter((bus) => bus !== null)

// MCCS code for brightness
const BRIGHTNESS = "10"
// async, as execAsync throws straight away when ddcutil is missing
const ddcutil = async (bus: string, ...command: string[]) => execAsync(["ddcutil", "--bus", bus, ...command])

// "VCP 10 C 50 100": current and highest; nothing from a monitor that is off, switched away or has DDC/CI turned off
const readMonitor = async (bus: string) => {
  const out = await ddcutil(bus, "--brief", "getvcp", BRIGHTNESS).catch(() => "")
  const [, value, max] = out.match(/VCP 10 C (\d+) (\d+)/) ?? []
  return Number(max) > 0 ? { bus, max: Number(max), value: Number(value) } : null
}

let reading = false
let writing = false
let wanted: number | null = null

// Takes a moment per monitor, so only when the panel opens
export const refreshMonitors = async () => {
  if (backlight || reading || writing) return
  reading = true
  const found = (await Promise.all(buses().map(readMonitor))).filter((m) => m !== null)
  reading = false
  monitors = found
  setHasBrightness(found.length > 0)
  // The slider may have been moved meanwhile
  if (found.length > 0 && !writing) setShown(found[0].value / found[0].max)
}

// ddcutil's checks take 300-900 ms of each write, which is 70-90 ms without them
const FAST = ["--noverify", "--skip-ddc-checks"]

// Monitors are slower than a dragged slider: one write at a time, always the latest value
const writeMonitors = async () => {
  if (writing) return
  writing = true
  while (wanted !== null) {
    const value = wanted
    wanted = null
    await Promise.all(
      monitors.map(({ bus, max }) => ddcutil(bus, ...FAST, "setvcp", BRIGHTNESS, `${Math.round(value * max)}`).catch(console.error)),
    )
  }
  writing = false
}

// Never fully dark, or the panel couldn't be seen to turn it back up
export const setBrightness = (value: number) => {
  const next = Math.max(STEP, toStep(value))
  setShown(next)
  if (backlight) return execAsync(["brightnessctl", "-q", "-c", "backlight", "set", `${Math.round(next * 100)}%`]).catch(console.error)
  wanted = next
  writeMonitors()
}

refreshMonitors()
