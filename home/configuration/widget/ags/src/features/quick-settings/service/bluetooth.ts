// Libraries
import { createBinding, createComputed, createState } from "ags"
import { execAsync } from "ags/process"
import AstalBluetooth from "gi://AstalBluetooth"

const PAIR_S = 30

const bluetooth = AstalBluetooth.get_default()

export const hasBluetooth = createBinding(bluetooth, "adapter").as((adapter) => adapter !== null)
export const bluetoothOn = createBinding(bluetooth, "isPowered")
export const devices = createBinding(bluetooth, "devices")

export const toggleBluetooth = () => bluetooth.toggle()

export type BluetoothDevice = {
  address: string
  name: string
  icon: string
  paired: boolean
  connected: boolean
  connecting: boolean
  battery: number
}

const stateOf = (device: AstalBluetooth.Device): BluetoothDevice => ({
  address: device.address,
  name: device.alias || device.name || device.address,
  icon: device.icon ?? "",
  paired: device.paired,
  connected: device.connected,
  connecting: device.connecting,
  battery: device.batteryPercentage,
})

export const [states, setStates] = createState<BluetoothDevice[]>([])
export const [addresses, setAddresses] = createState<string[]>([], { equals: (a, b) => a.join() === b.join() })
export const [searching, setSearching] = createState(false)
export const [pairing, setPairing] = createState("")
export const [failed, setFailed] = createState("")

export const connected = createComputed(() => states().filter((d) => d.connected))

// Paired devices, plus named ones nearby while searching; `resort` puts the connected ones first
export const refreshDevices = (resort = false) => {
  const shown = bluetooth
    .get_devices()
    .filter((d) => d.paired || (searching.peek() && !!d.name))
    .map(stateOf)
  const sorted = [...shown]
    .sort(
      (a, b) =>
        Number(b.connected) - Number(a.connected) ||
        Number(b.paired) - Number(a.paired) ||
        a.name.localeCompare(b.name),
    )
    .map((d) => d.address)
  const kept = resort ? [] : addresses.peek().filter((address) => sorted.includes(address))
  setStates(shown)
  setAddresses([...kept, ...sorted.filter((address) => !kept.includes(address))])
}

export const setSearch = (on: boolean) => {
  if (on === searching.peek()) return
  try {
    if (on) bluetooth.adapter?.start_discovery()
    else bluetooth.adapter?.stop_discovery()
  } catch (e) {
    // BlueZ refuses to stop a search it already ended itself, such as after Bluetooth went off
    console.error(e)
  }
  setSearching(on)
  refreshDevices()
}

// Through bluetoothctl, as Astal's pair() blocks the whole bar until the device answers
const pair = async (address: string) => {
  const run = (...args: string[]) => execAsync(["bluetoothctl", "--timeout", `${PAIR_S}`, ...args])
  await run("--agent", "NoInputNoOutput", "pair", address)
  await run("trust", address)
  await run("connect", address)
}

// Connects or disconnects a paired device; pairs a new one
export const pickDevice = async (address: string) => {
  const device = bluetooth.get_devices().find((d) => d.address === address)
  if (!device || device.connecting || pairing.peek()) return
  setFailed("")
  try {
    if (device.connected) await device.disconnect_device()
    else if (device.paired) await device.connect_device()
    else {
      setPairing(address)
      await pair(address)
    }
  } catch (e) {
    console.error(e)
    setFailed(address)
  }
  setPairing("")
  refreshDevices()
}

devices.subscribe(() => refreshDevices())
refreshDevices(true)
