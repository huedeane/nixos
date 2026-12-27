// Libraries
import { createBinding, createState } from "ags"
import type { Accessor } from "ags"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import Hyprland from "gi://AstalHyprland"

const hypr = Hyprland.get_default()

// Runs Lua in Hyprland (hyprland.lua's globals, hl.*)
export const hyprLua = (code: string) => execAsync(["hyprctl", "dispatch", `function() ${code} end`]).catch(console.error)

// Starts a command from Hyprland, so it isn't tied to ags and its restarts
export const hyprExec = (command: string) => hyprLua(`hl.dispatch(hl.dsp.exec_cmd(${JSON.stringify(command)}))`)

// Focuses a window, switching to its workspace if needed
export const focusWindow = (address: string) =>
  execAsync(["hyprctl", "dispatch", `hl.dsp.focus({ window = "address:${address}" })`]).catch(console.error)

// The monitor Hyprland has focused, kept up to date
export const focusedMonitor = () => createBinding(hypr, "focusedMonitor")

// Connector name of the monitor Hyprland has focused right now
export const focusedMonitorName = () => hypr.get_focused_monitor()?.get_name()

// Connector name of the monitor the focused window is on
export const focusedClientMonitorName = () => hypr.get_focused_client()?.get_monitor()?.get_name()

// Calls back on every Hyprland IPC event (name and data, e.g. "submap", "scrolloverview")
export const onHyprEvent = (callback: (event: string, data: string) => void) =>
  hypr.connect("event", (_, event, data) => callback(event, data))

// Calls back whenever Hyprland moves focus to another window, workspace or monitor
export const onFocusMove = (callback: (event: string, data: string) => void) =>
  onHyprEvent((event, data) => {
    if (event === "activewindowv2" || event === "workspacev2" || event === "focusedmonv2") callback(event, data)
  })

// Hyprland's monitors, clients and activewindow, as its JSON objects
export type Layout = { monitors: any[]; clients: any[]; active: any }

const listeners = new Set<(layout: Layout | null) => void>()

// Straight to Hyprland's socket: at 10 polls a second, starting hyprctl each time cost ~15% of a core
const request = (message: string) =>
  new Promise<string>((resolve, reject) =>
    hypr.message_async(message, (_, res) => {
      try {
        resolve(hypr.message_finish(res))
      } catch (e) {
        reject(e)
      }
    }),
  )

// One request for all three; the replies come one after another, split by blank lines
const fetchLayout = () =>
  request("[[BATCH]]j/monitors;j/clients;j/activewindow")
    .then((out) => {
      const [monitors, clients, active] = out.split(/\n\s*\n/)
      // With no window focused, activewindow may not be JSON; that mustn't drop the other two
      const activeWindow = () => {
        try {
          return JSON.parse(active ?? "") ?? {}
        } catch {
          return {}
        }
      }
      return { monitors: JSON.parse(monitors), clients: JSON.parse(clients), active: activeWindow() } as Layout
    })
    .catch(() => null)
    .then((layout) => listeners.forEach((listener) => tryListener(listener, layout)))

// One listener failing mustn't blank the others
const tryListener = (listener: (layout: Layout | null) => void, layout: Layout | null) => {
  try {
    listener(layout)
  } catch (e) {
    console.error(e)
  }
}

let pending = 0
const refresh = () => {
  if (pending) return
  pending = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 30, () => {
    pending = 0
    fetchLayout()
    return GLib.SOURCE_REMOVE
  })
}

let polling = false
const startPolling = () => {
  if (polling) return
  polling = true
  onHyprEvent(refresh)
  refresh()
  // Column resizes (colresize/fit, mouse drags) send no IPC event, so poll as well; fast enough
  // that whatever follows the windows reappears promptly once the animation ends
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
    fetchLayout()
    return GLib.SOURCE_CONTINUE
  })
}

// Hyprland reports where windows are headed, not where they are mid-animation (windowsMove,
// speed 6 = 600ms), so a value derived from it only shows once it has held that long
const SETTLE_MS = 600

// `derive` applied to the window layout, kept up to date; `empty` while windows are moving, and
// when the request fails
export const settledLayout = <T,>(derive: (layout: Layout) => T, empty: T): Accessor<T> => {
  const [value, setValue] = createState<T>(empty)
  const emptyJson = JSON.stringify(empty)
  let sample = ""
  let sampleAt = 0
  let last = ""
  listeners.add((layout) => {
    const next = layout ? derive(layout) : empty
    const json = JSON.stringify(next)
    const now = GLib.get_monotonic_time() / 1000
    if (json !== sample) {
      sample = json
      sampleAt = now
    }
    const settled = now - sampleAt >= SETTLE_MS
    const shownJson = settled ? json : emptyJson
    if (shownJson === last) return
    last = shownJson
    setValue(settled ? next : empty)
  })
  startPolling()
  return value
}
