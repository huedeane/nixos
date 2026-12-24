// Libraries
import { createComputed, For } from "ags"
import { Gtk } from "ags/gtk4"
import Pango from "gi://Pango"

// Project
import { palette } from "@lib/palette"
import { colored } from "@lib/utils"
import {
  addresses, bluetoothOn, connected, failed, pairing, pickDevice, searching, setSearch, states, toggleBluetooth,
} from "./service/bluetooth"
import { openBluetoothSettings } from "./service/launch"
import { ICON } from "./icons"
import { BackButtons, Fill, LIST_MAX_PX, OffNote, Row, Section, SwitchRow } from "./parts"
import type { Nav } from "./parts"

// BlueZ's icon names, as the kind of device shown next to its name
const KINDS: Record<string, string> = {
  "audio-headset": "headphones",
  "audio-headphones": "headphones",
  "audio-card": "speaker",
  "input-mouse": "mouse",
  "input-keyboard": "keyboard",
  "input-gaming": "controller",
  "input-tablet": "tablet",
  phone: "phone",
  computer: "computer",
}

function DeviceRow({ address }: { address: string }) {
  const device = states((list) => list.find((d) => d.address === address))
  const kind = device((d) => KINDS[d?.icon ?? ""] ?? "")
  const status = createComputed(() => {
    const d = device()
    if (pairing() === address) return "pairing…"
    if (d?.connecting) return "connecting…"
    if (failed() === address) return "couldn't connect"
    if (!d?.connected) return d?.paired ? "paired" : "new"
    return d.battery >= 0 ? `connected · ${Math.round(d.battery * 100)}%` : "connected"
  })
  return (
    <Row
      name={`bluetooth-${address}`}
      classes={device((d) => (d?.connected ? ["filled"] : []))}
      onClicked={() => pickDevice(address)}
    >
      <label cssClasses={device((d) => (d?.connected ? ["icon"] : ["icon", "dim"]))} label={ICON.bluetooth} />
      <label
        cssClasses={["name"]}
        hexpand
        xalign={0}
        widthChars={1}
        maxWidthChars={1}
        ellipsize={Pango.EllipsizeMode.END}
        useMarkup
        label={createComputed(() => `${colored(device()?.name ?? "", palette.text)} <span size="small" weight="normal">${colored(kind(), palette.overlay1)}</span>`)}
      />
      <label cssClasses={createComputed(() => (failed() === address ? ["bad"] : device()?.connected ? ["good"] : ["dim"]))} label={status} />
    </Row>
  )
}

export default function BluetoothPage({ nav }: { nav: Nav }) {
  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <SwitchRow icon={ICON.bluetooth} label="Bluetooth" on={bluetoothOn} onClicked={toggleBluetooth} />
      <Section title="Devices" count={createComputed(() => (bluetoothOn() ? `${connected().length} connected` : ""))} />
      <OffNote title="Bluetooth is off" visible={bluetoothOn((on) => !on)} />
      <Gtk.ScrolledWindow
        cssClasses={["list"]}
        visible={createComputed(() => bluetoothOn() && addresses().length > 0)}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        overlayScrolling={false}
        propagateNaturalHeight
        maxContentHeight={LIST_MAX_PX}
      >
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
          <For each={addresses}>{(address) => <DeviceRow address={address} />}</For>
        </box>
      </Gtk.ScrolledWindow>
      <box visible={bluetoothOn} cssClasses={addresses((a) => (a.length > 0 ? ["below-list"] : []))} orientation={Gtk.Orientation.VERTICAL}>
        <Row name="pair" onClicked={() => setSearch(!searching.peek())}>
          <label cssClasses={["icon", "dim"]} visible={searching((s) => !s)} label={ICON.right} />
          <Gtk.Spinner visible={searching} spinning={searching} valign={Gtk.Align.CENTER} />
          <Fill classes={["dim"]} label={searching((s) => (s ? "Looking for devices… ⏎ to stop" : "Pair new device…"))} />
        </Row>
      </box>
      <BackButtons nav={nav} settings={{ label: "Bluetooth Settings", open: openBluetoothSettings }} />
    </box>
  )
}
