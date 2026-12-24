// Libraries
import { createBinding, createComputed, createState } from "ags"
import AstalNetwork from "gi://AstalNetwork"
import Gio from "gi://Gio"

// Project
import { sleep } from "@lib/utils"

export type Network = { ssid: string; strength: number; secured: boolean; saved: boolean; connected: boolean }

const CONNECT_S = 30
const SCAN_MAX_MS = 15000
// Long enough to see that refresh did something
const REFUSED_MS = 700

const network = AstalNetwork.get_default()
const wifi = createBinding(network, "wifi")

export const hasWifi = wifi.as((w) => w !== null)
export const wifiOn = createBinding(network, "wifi", "enabled").as((on) => on ?? false)
export const wifiName = createBinding(network, "wifi", "ssid").as((ssid) => ssid ?? "")

export const [networks, setNetworks] = createState<Network[]>([])
// SSIDs in the order the list shows them; only changes when a network comes or goes
export const [ssids, setSsids] = createState<string[]>([], { equals: (a, b) => a.join("\n") === b.join("\n") })
// The network being joined, the one waiting for a password, and the one that last failed
export const [joining, setJoining] = createState("")
export const [askingFor, setAskingFor] = createState("")
export const [failed, setFailed] = createState("")

export const toggleWifi = () => {
  const device = wifi.peek()
  if (device) device.enabled = !device.enabled
}

const savedSsids = () => {
  const decoder = new TextDecoder()
  return new Set(
    (network.get_client()?.get_connections() ?? []).flatMap((connection) => {
      const bytes = connection.get_setting_wireless()?.get_ssid()?.toArray()
      return bytes ? [decoder.decode(bytes)] : []
    }),
  )
}

const rank = (n: Network) => (n.connected ? 2 : n.saved ? 1 : 0)

// One entry per SSID with its strongest signal; `resort` puts the connected and saved ones first, otherwise rows keep their place so the focused one doesn't move
export const refreshNetworks = (resort = false) => {
  const device = wifi.peek()
  if (!device?.enabled) return setNetworks([]), setSsids([])
  const saved = savedSsids()
  const current = device.activeAccessPoint?.ssid
  const found = new Map<string, Network>()
  for (const ap of device.get_access_points()) {
    const ssid = ap.ssid
    if (!ssid || (found.get(ssid)?.strength ?? -1) >= ap.strength) continue
    found.set(ssid, {
      ssid,
      strength: ap.strength,
      secured: ap.requiresPassword,
      saved: saved.has(ssid),
      connected: ssid === current,
    })
  }
  const sorted = [...found.values()].sort((a, b) => rank(b) - rank(a) || b.strength - a.strength).map((n) => n.ssid)
  const kept = resort ? [] : ssids.peek().filter((ssid) => found.has(ssid))
  setNetworks([...found.values()])
  setSsids([...kept, ...sorted.filter((ssid) => !kept.includes(ssid))])
}

// Looking for networks: while a scan runs, and after turning on until the first ones show up
const [scanning, setScanning] = createState(false)
export const looking = createComputed(() => wifiOn() && (scanning() || ssids().length === 0))

export const scan = async () => {
  const device = wifi.peek()
  if (!device?.enabled || scanning.peek()) return
  const card = device.device
  setScanning(true)
  // NetworkManager answers the request at once, and changes last-scan when the scan is done
  let done = () => {}
  const scanned = new Promise<void>((resolve) => (done = resolve))
  const handler = card.connect("notify::last-scan", () => done())
  card.request_scan_async(null, (_, res) => {
    try {
      card.request_scan_finish(res)
    } catch {
      // Refused, such as right after another scan: the list is already fresh
      sleep(REFUSED_MS).then(done)
    }
  })
  await Promise.race([scanned, sleep(SCAN_MAX_MS)])
  card.disconnect(handler)
  setScanning(false)
  refreshNetworks()
}

// The password goes in through stdin, so it never shows in the process list
const nmcli = (args: string[], input: string | null = null) =>
  new Promise<boolean>((resolve) => {
    const { STDIN_PIPE, STDOUT_SILENCE, STDERR_SILENCE } = Gio.SubprocessFlags
    const process = Gio.Subprocess.new(["nmcli", ...args], STDIN_PIPE | STDOUT_SILENCE | STDERR_SILENCE)
    process.communicate_utf8_async(input, null, (_, res) => {
      try {
        process.communicate_utf8_finish(res)
        resolve(process.get_successful())
      } catch (e) {
        console.error(e)
        resolve(false)
      }
    })
  })

const join = async (ssid: string, password: string | null) => {
  const wasSaved = savedSsids().has(ssid)
  setFailed("")
  setJoining(ssid)
  const ask = password === null ? [] : ["--ask"]
  const input = password === null ? null : `${password}\n`
  const ok = await nmcli([...ask, "-w", `${CONNECT_S}`, "device", "wifi", "connect", ssid], input)
  setJoining("")
  if (ok) setAskingFor("")
  else {
    setFailed(ssid)
    // A failed first try leaves a profile with the wrong password behind
    if (!wasSaved) await nmcli(["connection", "delete", "id", ssid])
  }
  refreshNetworks()
}

// Joins a saved or open network; a secured one asks for its password first
export const pickNetwork = (ssid: string) => {
  const target = networks.peek().find((n) => n.ssid === ssid)
  if (!target || target.connected || joining.peek()) return
  setFailed("")
  if (target.secured && !target.saved) return setAskingFor(ssid)
  join(ssid, null)
}

export const submitPassword = (password: string) => {
  if (password && !joining.peek()) join(askingFor.peek(), password)
}
