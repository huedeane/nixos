// Libraries
import { createComputed, createState } from "ags"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"

// One exit node per city: the best server there (online first, then Mullvad's priority)
export type City = { key: string; country: string; city: string; ip: string; host: string; mullvad: boolean }
export type Country = { name: string; cities: City[] }
export type Device = { name: string; ip: string; online: boolean }

const POLL_S = 3
const PING_FRESH_US = 60 * 1_000_000
// The pill re-pings its exit node this often
const EXIT_PING_S = 5
const MULLVAD = ".mullvad.ts.net."

const sameDevice = (a: Device, b: Device) => a.name === b.name && a.ip === b.ip && a.online === b.online

const [backend, setBackend] = createState("NoState")
const [self, setSelf] = createState<Device>({ name: GLib.get_host_name(), ip: "", online: false }, { equals: sameDevice })
const [others, setOthers] = createState<Device[]>([])
const [exitNode, setExitNode] = createState<City | null>(null, { equals: (a, b) => a?.key === b?.key && a?.ip === b?.ip })
const [countries, setCountries] = createState<Country[]>([])
// Round trip in ms per city key; null while it didn't answer
const [pings, setPings] = createState<Map<string, number | null>>(new Map())
// City keys with a ping still out
const [pinging, setPinging] = createState<Set<string>>(new Set())

const running = backend((b) => b === "Running")
// Every machine of the tailnet: this one, then the ones that are on
const devices = createComputed(() => [self(), ...others().map((d) => ({ ...d, online: d.online && running() }))])

// The exit node last in use ("Country/City"), for turning it back on
const LAST_FILE = `${GLib.get_user_state_dir()}/ags/exit-node`
const readLast = () => {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(LAST_FILE)[1])
  } catch {
    return ""
  }
}
let last = readLast()
const remember = (key: string) => {
  if (key === last) return
  last = key
  GLib.mkdir_with_parents(GLib.path_get_dirname(LAST_FILE), 0o755)
  GLib.file_set_contents(LAST_FILE, key)
}

const tailscale = (...args: string[]) => execAsync(["tailscale", ...args])

type Peer = {
  ID: string
  HostName: string
  DNSName: string
  TailscaleIPs?: string[]
  Online?: boolean
  ExitNodeOption?: boolean
  Location?: { Country: string; City: string; Priority?: number }
}

// Every exit node seen, by node ID, so the current one can be named without the 800 KB peer list
const byId = new Map<string, City>()

// The name Tailscale shows: a phone's own host name is its model
const nameOf = (p: { DNSName?: string; HostName?: string }) => p.DNSName?.split(".")[0] || p.HostName || GLib.get_host_name()

const cityOf = (p: Peer): City => {
  const country = p.Location?.Country ?? "Tailnet"
  const city = p.Location?.City ?? p.HostName
  return {
    key: `${country}/${city}`,
    country,
    city,
    ip: p.TailscaleIPs?.[0] ?? "",
    host: p.HostName,
    mullvad: p.DNSName.endsWith(MULLVAD),
  }
}

// The full peer list, grouped into countries and cities
export const loadExitNodes = async (): Promise<void> => {
  const status = await tailscale("status", "--json").then(JSON.parse).catch(() => null)
  if (!status) return
  const best = new Map<string, { city: City; score: number }>()
  const peers = Object.values((status.Peer ?? {}) as Record<string, Peer>)
  setOthers(
    peers
      .filter((p) => !p.Location && !p.DNSName.endsWith(MULLVAD))
      .map((p) => ({ name: nameOf(p), ip: p.TailscaleIPs?.[0] ?? "", online: p.Online ?? false }))
      .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name)),
  )
  for (const peer of peers) {
    if (!peer.ExitNodeOption) continue
    const city = cityOf(peer)
    byId.set(peer.ID, city)
    const score = (peer.Online ? 1000 : 0) + (peer.Location?.Priority ?? 0)
    const current = best.get(city.key)
    if (!current || score > current.score) best.set(city.key, { city, score })
  }
  const grouped = new Map<string, City[]>()
  for (const { city } of best.values()) grouped.set(city.country, [...(grouped.get(city.country) ?? []), city])
  setCountries(
    [...grouped.entries()]
      .map(([name, cities]) => ({ name, cities: cities.sort((a, b) => a.city.localeCompare(b.city)) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  )
  await refresh()
}

let changing = false

// This device and the exit node in use, from the small no-peers status
const refresh = async (): Promise<void> => {
  const status = await tailscale("status", "--json", "--peers=false").then(JSON.parse).catch(() => null)
  // An exit node change is under way, so this may still be the old one
  if (changing) return
  if (!status) return setBackend("NoState")
  const wasRunning = running.peek()
  setBackend(status.BackendState ?? "NoState")
  setSelf({ name: nameOf(status.Self ?? {}), ip: status.Self?.TailscaleIPs?.[0] ?? "", online: running.peek() })
  // Just connected: which devices are on is only in the full list
  if (running.peek() && !wasRunning) return loadExitNodes()
  // A stopped Tailscale still reports the exit node it'll go back to, but nothing goes through it
  const id: string | undefined = status.BackendState === "Running" ? status.ExitNodeStatus?.ID : undefined
  if (!id) return setExitNode(null)
  if (!byId.has(id)) await loadExitNodes()
  const node = byId.get(id) ?? null
  const wasNew = node?.key !== exitNode.peek()?.key
  setExitNode(node)
  if (node) remember(node.key)
  if (node && wasNew) ping(node, true)
}

// Mullvad relays don't answer Tailscale pings, but their public address answers ICMP
const measure = async (city: City) => {
  const out = city.mullvad
    ? await execAsync(["ping", "-4", "-c", "1", "-W", "2", `${city.host}.relays.mullvad.net`]).catch(() => "")
    : await tailscale("ping", "-c", "1", "--timeout", "2s", city.ip).catch(() => "")
  const ms = out.match(/time=([\d.]+)/)?.[1] ?? out.match(/ in ([\d.]+)ms/)?.[1]
  return ms ? Math.round(Number(ms)) : null
}

const pingedAt = new Map<string, number>()

export const ping = async (city: City, force = false) => {
  const last = pingedAt.get(city.key)
  if (!force && last && GLib.get_monotonic_time() - last < PING_FRESH_US) return
  pingedAt.set(city.key, GLib.get_monotonic_time())
  setPinging((old) => new Set(old).add(city.key))
  const ms = await measure(city)
  setPings((old) => new Map(old).set(city.key, ms))
  setPinging((old) => {
    const next = new Set(old)
    next.delete(city.key)
    return next
  })
}

export const pingCountry = (name: string) => countries.peek().find((c) => c.name === name)?.cities.forEach((c) => ping(c))

// Shown right away; refresh puts it back if it failed
export const useExitNode = async (city: City | null) => {
  if (changing) return
  changing = true
  setExitNode(city)
  if (city) ping(city, true)
  await tailscale("set", `--exit-node=${city?.ip ?? ""}`, "--exit-node-allow-lan-access").catch(console.error)
  changing = false
  await refresh()
}

// Tailscale's own pick, usually the nearest
const suggested = async () => {
  const out = await tailscale("exit-node", "suggest").catch(() => "")
  const host = out.match(/exit node: ([^.\s]+)/)?.[1]
  return [...byId.values()].find((city) => city.host === host)
}

// Off, or back to the last one used
export const toggleExitNode = async () => {
  if (exitNode.peek()) return useExitNode(null)
  if (countries.peek().length === 0) await loadExitNodes()
  const all = countries.peek().flatMap((c) => c.cities)
  const city = all.find((c) => c.key === last) ?? (await suggested()) ?? all[0]
  if (city) return useExitNode(city)
}

// `tailscale up` with no flags only brings it back up, keeping every other setting; any flag (even --timeout) makes it demand all of them
export const toggleRunning = () =>
  (running.peek() ? tailscale("down") : tailscale("up")).then(refresh).catch(console.error)

GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, POLL_S, () => (refresh(), GLib.SOURCE_CONTINUE))
GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, EXIT_PING_S, () => {
  const node = exitNode.peek()
  if (node) ping(node, true)
  return GLib.SOURCE_CONTINUE
})
refresh()

export { backend, running, devices, exitNode, countries, pings, pinging }
