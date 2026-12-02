// Libraries
import { createState } from "ags"
import { execAsync, subprocess } from "ags/process"
import GLib from "gi://GLib"

export type Viewer = { id: string; address: string; name: string; since: number }
export type Output = { name: string; width: number; height: number; captured: boolean }

const [viewers, setViewers] = createState<Viewer[]>([])
const [outputs, setOutputs] = createState<Output[]>([])
const [detached, setDetached] = createState(false)
// Hostname in title case ("Desktop") until renamed
const host = GLib.get_host_name()
const [sessionName, setSessionName] = createState(host.charAt(0).toUpperCase() + host.slice(1))
// Wall clock in µs, ticking every 30s for the "connected for" times
const [now, setNow] = createState(GLib.get_real_time())
GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 30, () => (setNow(GLib.get_real_time()), GLib.SOURCE_CONTINUE))

const ctl = (...args: string[]) => execAsync(["wayvncctl", "--json", ...args])

// Tailscale device name of an address (its MagicDNS name's first label); the address itself off the tailnet
const names = new Map<string, string>()
const deviceName = async (address: string) => {
  if (!names.has(address)) {
    const name = await execAsync(["tailscale", "whois", "--json", address])
      .then((out) => (JSON.parse(out).Node?.Name ?? "").split(".")[0] || address)
      .catch(() => address)
    names.set(address, name)
  }
  return names.get(address)!
}

// wayvnc doesn't report connect times, so a viewer's time starts when it's first seen
const firstSeen = new Map<string, number>()

const refresh = async () => {
  const list: { id: string; address: string | null }[] = await ctl("client-list").then(JSON.parse).catch(() => [])
  const next = await Promise.all(
    list.map(async (c) => {
      const id = String(c.id)
      const address = c.address ?? "unknown"
      if (!firstSeen.has(id)) firstSeen.set(id, GLib.get_real_time())
      return { id, address, name: await deviceName(address), since: firstSeen.get(id)! }
    }),
  )
  setNow(GLib.get_real_time())
  setViewers(next)
  // wayvnc lists outputs in Wayland announce order (DP-2 first here), so sort them by name
  const outputList: Output[] = await ctl("output-list").then(JSON.parse).catch(() => [])
  setOutputs(outputList.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
}

// -w waits for wayvnc to start and -r follows it across restarts; every event re-reads the state
subprocess(
  ["wayvncctl", "-w", "-r", "--json", "event-receive"],
  (line) => {
    if (line.includes('"detached"')) setDetached(true)
    if (line.includes('"wayvnc-startup"')) {
      setDetached(false)
      ctl("set-desktop-name", sessionName.get()).catch(console.error)
    }
    refresh()
  },
  () => {},
)
refresh()

export const kick = (id: string) => ctl("client-disconnect", id).catch(console.error)
export const kickAll = () => viewers.get().forEach((v) => kick(v.id))
export const showOutput = (name: string) => ctl("output-set", name).then(refresh).catch(console.error)
export const cycleOutput = () => ctl("output-cycle").then(refresh).catch(console.error)
export const restart = () => execAsync(["systemctl", "--user", "restart", "wayvnc"]).catch(console.error)
export const openLog = () =>
  execAsync(["uwsm", "app", "--", "kitty", "journalctl", "--user", "-u", "wayvnc", "-f"]).catch(console.error)

// The name VNC clients show for this desktop
export const rename = (name: string) =>
  ctl("set-desktop-name", name)
    .then(() => setSessionName(name))
    .catch(console.error)

// Detach stops capturing Hyprland without dropping viewers; attach picks it back up
export const toggleDetach = () =>
  detached.get()
    ? ctl("attach", GLib.getenv("WAYLAND_DISPLAY") ?? "wayland-1")
        .then(() => (setDetached(false), refresh()))
        .catch(console.error)
    : ctl("detach").then(() => setDetached(true)).catch(console.error)

export { viewers, outputs, detached, sessionName, now }
