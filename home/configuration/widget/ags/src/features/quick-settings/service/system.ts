// Libraries
import { createBinding, createComputed, createState } from "ags"
import { execAsync } from "ags/process"
import AstalBattery from "gi://AstalBattery"
import AstalPowerProfiles from "gi://AstalPowerProfiles"
import GLib from "gi://GLib"

// Project
import { refreshBacklight } from "./brightness"

const run = (...command: string[]) => execAsync(command)
const succeeds = (...command: string[]) => run(...command).then(() => true).catch(() => false)

// Battery
const source = AstalBattery.get_default()
export const battery = {
  present: createComputed(
    [createBinding(source, "isPresent"), createBinding(source, "deviceType")],
    (present, type) => present && type === AstalBattery.Type.BATTERY,
  ),
  percentage: createBinding(source, "percentage"),
  charging: createBinding(source, "charging"),
  toEmpty: createBinding(source, "timeToEmpty"),
  toFull: createBinding(source, "timeToFull"),
}

// Power mode
const profiles = AstalPowerProfiles.get_default()
export const powerMode = createBinding(profiles, "activeProfile")
export const setPowerMode = (name: string) => profiles.set_active_profile(name)

// Night Light, Keep Awake and the end times are systemd user units, so they outlive an ags restart
const NIGHT_LIGHT = "quick-settings-night-light"
const KEEP_AWAKE = "quick-settings-keep-awake"
const DND = "quick-settings-dnd"
const NIGHT_LIGHT_K = "4000"
const MORNING_HOUR = 7

const [nightLight, setNightLight] = createState(false)
const [keepAwake, setKeepAwake] = createState(false)
const [dnd, setDnd] = createState(false)
const [dndEnds, setDndEnds] = createState(false)
export { nightLight, keepAwake, dnd, dndEnds }

const isActive = (unit: string) => succeeds("systemctl", "--user", "--quiet", "is-active", unit)
const stop = (unit: string) => succeeds("systemctl", "--user", "stop", unit)

const nextMorning = () => {
  const now = GLib.DateTime.new_now_local()
  const day = now.get_hour() < MORNING_HOUR ? now : now.add_days(1)!
  return GLib.DateTime.new_local(day.get_year(), day.get_month(), day.get_day_of_month(), MORNING_HOUR, 0, 0)!
}

export const morning = () => nextMorning().format("%H:%M")!
export const morningIsTomorrow = () => nextMorning().get_day_of_month() !== GLib.DateTime.new_now_local().get_day_of_month()

const systemdRun = (unit: string, ...rest: string[]) => run("systemd-run", "--user", "--quiet", "--collect", `--unit=${unit}`, ...rest)
const inTheMorning = (unit: string, ...command: string[]) =>
  systemdRun(`${unit}-end`, `--on-calendar=${nextMorning().format("%Y-%m-%d %H:%M:%S")}`, ...command)

export const refreshSystem = async () => {
  refreshBacklight()
  const [night, awake, paused, ends] = await Promise.all([
    isActive(`${NIGHT_LIGHT}.service`),
    isActive(`${KEEP_AWAKE}.service`),
    run("dunstctl", "is-paused").then((out) => out.trim() === "true").catch(() => false),
    isActive(`${DND}-end.timer`),
  ])
  setNightLight(night)
  setKeepAwake(awake)
  setDnd(paused)
  setDndEnds(ends)
}

// One switch at a time, so a double press can't start the same unit twice
let busy = false
const change = (action: () => Promise<unknown>) => async () => {
  if (busy) return
  busy = true
  await action().catch(console.error)
  busy = false
  await refreshSystem()
}

export const toggleNightLight = change(async () => {
  const on = await isActive(`${NIGHT_LIGHT}.service`)
  await stop(`${NIGHT_LIGHT}-end.timer`)
  if (on) return stop(`${NIGHT_LIGHT}.service`)
  await systemdRun(
    NIGHT_LIGHT,
    `--setenv=WAYLAND_DISPLAY=${GLib.getenv("WAYLAND_DISPLAY") ?? ""}`,
    `--setenv=HYPRLAND_INSTANCE_SIGNATURE=${GLib.getenv("HYPRLAND_INSTANCE_SIGNATURE") ?? ""}`,
    "hyprsunset",
    "--temperature",
    NIGHT_LIGHT_K,
  )
  return inTheMorning(NIGHT_LIGHT, "systemctl", "--user", "stop", `${NIGHT_LIGHT}.service`)
})

// hypridle counts systemd's idle inhibitors, so this stops the auto lock and the screens turning off
export const toggleKeepAwake = change(async () => {
  if (await isActive(`${KEEP_AWAKE}.service`)) return stop(`${KEEP_AWAKE}.service`)
  return systemdRun(
    KEEP_AWAKE,
    "systemd-inhibit",
    "--what=idle",
    "--who=Quick Settings",
    "--why=Keep Awake is on",
    "sleep",
    "infinity",
  )
})

export const toggleDnd = change(async () => {
  const on = (await run("dunstctl", "is-paused")).trim() === "true"
  await stop(`${DND}-end.timer`)
  await run("dunstctl", "set-paused", `${!on}`)
  if (!on) await inTheMorning(DND, "dunstctl", "set-paused", "false")
})

// Session actions, the same commands as the binds in hyprland.lua
const shell = (command: string) => run("sh", "-c", command).catch(console.error)
export const lockScreen = () => shell("loginctl lock-session")
export const suspend = () => shell("systemctl suspend")
export const logOut = () => shell("ags request logout | grep -q logging || uwsm stop")
export const restart = () => shell("systemctl reboot")
export const powerOff = () => shell("systemctl poweroff")

refreshSystem()
