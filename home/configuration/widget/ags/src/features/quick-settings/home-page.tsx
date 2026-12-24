// Libraries
import { Accessor, createComputed } from "ags"
import { Gtk } from "ags/gtk4"

// Project
import { pointer } from "@lib/utils"
import { bluetoothOn, connected, hasBluetooth, toggleBluetooth } from "./service/bluetooth"
import { hasWifi, toggleWifi, wifiName, wifiOn } from "./service/wifi"
import { wired } from "./service/wired"
import { brightness, hasBrightness, setBrightness } from "./service/brightness"
import { openSettings } from "./service/launch"
import {
  dnd, dndEnds, keepAwake, lockScreen, morning, morningIsTomorrow, nightLight, powerMode,
  setPowerMode, toggleDnd, toggleKeepAwake, toggleNightLight,
} from "./service/system"
import type { Kind } from "./service/audio"
import { ICON } from "./icons"
import { Fill, PanelButton } from "./parts"
import type { Nav } from "./parts"
import { AudioRow, BrightnessRow } from "./slider-row"
import { MODES } from "./power-mode-page"

type TileProps = {
  name: string
  icon: string | Accessor<string>
  label: string
  on: Accessor<boolean>
  status: Accessor<string>
  onToggle: () => void
  onDetails?: () => void
  visible?: Accessor<boolean>
}

// The left part toggles, the › part (drawn over the end of the tile) opens its page
function Tile({ name, icon, label, on, status, onToggle, onDetails, visible }: TileProps) {
  const classes = (extra: string) => on((o) => [extra, ...(o ? ["on"] : [])])
  return (
    <overlay visible={visible ?? true} hexpand>
      <button name={name} cursor={pointer} cssClasses={on((o) => ["stop", "tile", ...(o ? ["on"] : []), ...(onDetails ? ["split"] : [])])} onClicked={onToggle}>
        <box spacing={10}>
          <label cssClasses={["icon"]} label={icon} />
          <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
            <Fill classes={["name"]} label={label} />
            <Fill classes={["status"]} label={status} />
          </box>
        </box>
      </button>
      {onDetails ? (
        <button
          $type="overlay"
          halign={Gtk.Align.END}
          focusable={false}
          cursor={pointer}
          cssClasses={classes("details")}
          onClicked={onDetails}
        >
          <label label={ICON.right} />
        </button>
      ) : (
        []
      )}
    </overlay>
  )
}

type Props = {
  nav: Nav
  openList: Accessor<Kind | null>
  toggleList: (kind: Kind) => void
  foldList: () => void
}

const UNTIL_OFF = "until you turn it off"

export default function HomePage({ nav, openList, toggleList, foldList }: Props) {
  const bluetoothStatus = createComputed(() => {
    if (!bluetoothOn()) return "off"
    const list = connected()
    return list.length === 0 ? "on" : list.length === 1 ? list[0].name : `${list.length} connected`
  })
  const dndStatus = createComputed(() => {
    if (!dnd()) return "off"
    if (!dndEnds()) return UNTIL_OFF
    return morningIsTomorrow() ? "until tomorrow" : `until ${morning()}`
  })
  const togglePowerMode = () => setPowerMode(powerMode.peek() === "performance" ? "balanced" : "performance")

  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <box cssClasses={["block"]} orientation={Gtk.Orientation.VERTICAL} spacing={10}>
        <AudioRow kind="output" label="Output" open={openList((k) => k === "output")} onToggle={() => toggleList("output")} onPick={foldList} />
        <AudioRow kind="input" label="Input" open={openList((k) => k === "input")} onToggle={() => toggleList("input")} onPick={foldList} />
        <BrightnessRow visible={hasBrightness} value={brightness} onChange={setBrightness} />
      </box>

      <box cssClasses={["block"]} orientation={Gtk.Orientation.VERTICAL} spacing={8}>
        <box homogeneous spacing={8}>
          <Tile
            name="wifi"
            icon={wired((w) => (w ? ICON.ethernet : ICON.wifi))}
            label="Network"
            visible={createComputed(() => hasWifi() || !!wired())}
            on={createComputed(() => wifiOn() || !!wired())}
            status={createComputed(() => {
              const cable = wired()
              if (cable) return ["Wired", cable.speed].filter(Boolean).join(" · ")
              return wifiOn() ? wifiName() || "not connected" : "off"
            })}
            onToggle={toggleWifi}
            onDetails={() => nav.open("wifi")}
          />
          <Tile
            name="bluetooth"
            icon={ICON.bluetooth}
            label="Bluetooth"
            visible={hasBluetooth}
            on={bluetoothOn}
            status={bluetoothStatus}
            onToggle={toggleBluetooth}
            onDetails={() => nav.open("bluetooth")}
          />
        </box>
        <box homogeneous spacing={8}>
          <Tile
            name="power-mode"
            icon={ICON.bolt}
            label="Power Mode"
            on={powerMode((m) => m === "performance")}
            status={powerMode((m) => MODES.find((mode) => mode.id === m)?.label ?? m)}
            onToggle={togglePowerMode}
            onDetails={() => nav.open("power-mode")}
          />
          <Tile
            name="night-light"
            icon={ICON.moon}
            label="Night Light"
            on={nightLight}
            status={nightLight(() => `until ${morning()}`)}
            onToggle={toggleNightLight}
          />
        </box>
        <box homogeneous spacing={8}>
          <Tile
            name="keep-awake"
            icon={ICON.cup}
            label="Keep Awake"
            on={keepAwake}
            status={keepAwake((on) => (on ? UNTIL_OFF : "off"))}
            onToggle={toggleKeepAwake}
          />
          <Tile name="dnd" icon={ICON.bellOff} label="Do Not Disturb" on={dnd} status={dndStatus} onToggle={toggleDnd} />
        </box>
      </box>

      <box cssClasses={["block"]} spacing={6}>
        <PanelButton name="shot" icon={ICON.camera} label="Screenshot" onClicked={() => nav.open("shot")} />
        <PanelButton name="record" icon={ICON.record} label="Record" onClicked={() => nav.open("record")} />
        <PanelButton name="settings" icon={ICON.cog} label="Settings" onClicked={() => nav.closeThen(openSettings)} />
        <PanelButton name="lock" icon={ICON.lock} label="Lock" onClicked={() => nav.closeThen(lockScreen)} />
        <PanelButton name="power" icon={ICON.power} label="Power" onClicked={() => nav.open("power")} />
      </box>
    </box>
  )
}
