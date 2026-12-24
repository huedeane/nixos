// Libraries
import { createState } from "ags"
import AstalNetwork from "gi://AstalNetwork"
import NM from "gi://NM"

export type Wired = { name: string; speed: string; ip: string }

const client = AstalNetwork.get_default().get_client()

// The connected cable, null without one
const [wired, setWired] = createState<Wired | null>(null, {
  equals: (a, b) => a?.name === b?.name && a?.speed === b?.speed && a?.ip === b?.ip,
})
export { wired }

const speedText = (mbps: number) => (mbps >= 1000 ? `${mbps / 1000} Gb/s` : mbps > 0 ? `${mbps} Mb/s` : "")

const isEthernet = (device: NM.Device): device is NM.DeviceEthernet => device.get_device_type() === NM.DeviceType.ETHERNET

export const refreshWired = () => {
  const device = client
    .get_devices()
    .filter(isEthernet)
    .find((d) => d.get_state() === NM.DeviceState.ACTIVATED)
  if (!device) return setWired(null)
  setWired({
    name: device.get_iface() ?? "",
    speed: speedText(device.get_speed()),
    ip: device.get_ip4_config()?.get_addresses()[0]?.get_address() ?? "",
  })
}

const watch = (device: NM.Device) => {
  if (isEthernet(device)) for (const property of ["state", "speed", "ip4-config"]) device.connect(`notify::${property}`, refreshWired)
}

client.get_devices().forEach(watch)
client.connect("device-added", (_, device) => (watch(device as NM.Device), refreshWired()))
client.connect("device-removed", refreshWired)
refreshWired()
