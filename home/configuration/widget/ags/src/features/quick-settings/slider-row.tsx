// Libraries
import { Accessor, createBinding, createComputed, For } from "ags"
import { Gtk } from "ags/gtk4"
import type AstalWp from "gi://AstalWp"

// Project
import { STEP } from "@lib/step"
import { pointer } from "@lib/utils"
import { devices, level, portOf, setVolume, toggleMuted, useDevice } from "./service/audio"
import type { Kind, Port } from "./service/audio"
import { ICON } from "./icons"
import { Fill } from "./parts"

const percent = (value: number) => `${Math.round(value * 100)}%`

type SliderProps = {
  name: string
  label: string
  icon: string | Accessor<string>
  classes?: Accessor<string[]>
  value: Accessor<number>
  text: Accessor<string>
  onChange: (value: number) => void
  // Makes the icon a button (mute)
  onIcon?: () => void
  children?: JSX.Element | JSX.Element[]
}

function SliderRow({ name, label, icon, classes, value, text, onChange, onIcon, children }: SliderProps) {
  return (
    <box cssClasses={classes ? classes((c) => ["slider-row", ...c]) : ["slider-row"]} spacing={10}>
      <button
        name={`${name}-mute`}
        valign={Gtk.Align.CENTER}
        cssClasses={onIcon ? ["stop", "slider-icon"] : ["slider-icon"]}
        focusable={!!onIcon}
        canTarget={!!onIcon}
        cursor={pointer}
        onClicked={() => onIcon?.()}
      >
        <label cssClasses={["icon"]} label={icon} />
      </button>
      <label cssClasses={["slider-name", "dim"]} xalign={0} label={label} />
      <slider
        name={name}
        cssClasses={["stop"]}
        hexpand
        valign={Gtk.Align.CENTER}
        cursor={pointer}
        step={STEP}
        value={value}
        onChangeValue={({ value }) => onChange(value)}
      />
      <label cssClasses={["slider-value"]} xalign={1} label={text} />
      {children ?? []}
    </box>
  )
}

export function BrightnessRow({ visible, value, onChange }: { visible: Accessor<boolean>; value: Accessor<number>; onChange: (value: number) => void }) {
  return (
    <box visible={visible}>
      <SliderRow name="brightness" label="Brightness" icon={ICON.brightness} value={value} text={value(percent)} onChange={onChange}>
        {/* As wide as the ▾ of the rows above, so the sliders line up */}
        <box cssClasses={["chevron-space"]} />
      </SliderRow>
    </box>
  )
}

const HEADPHONES = ["headset", "headphone"]
const PORT_ICONS: Record<Port, string> = {
  Bluetooth: ICON.headphones,
  USB: ICON.usb,
  HDMI: ICON.monitor,
  "Built-in": ICON.speaker,
}

const iconOf = (kind: Kind, device: AstalWp.Endpoint) => {
  if (kind === "input") return ICON.mic
  if (HEADPHONES.some((word) => (device.icon ?? "").includes(word))) return ICON.headphones
  return PORT_ICONS[portOf(device)]
}

function Device({ kind, device, onPick }: { kind: Kind; device: AstalWp.Endpoint; onPick: () => void }) {
  const inUse = createBinding(device, "isDefault")
  const description = createBinding(device, "description")
  return (
    <button
      name={`device-${kind}`}
      cursor={pointer}
      cssClasses={inUse((used) => ["row", "device", ...(used ? ["filled"] : [])])}
      onClicked={() => (useDevice(device), onPick())}
    >
      <box spacing={10}>
        <label cssClasses={["icon", "dim"]} label={iconOf(kind, device)} />
        <Fill classes={["name"]} label={description((d) => d ?? device.get_name() ?? "unknown")} />
        <label cssClasses={inUse((used) => (used ? ["good"] : ["dim"]))} label={inUse((used) => (used ? "in use" : portOf(device)))} />
      </box>
    </button>
  )
}

type AudioProps = {
  kind: Kind
  label: string
  open: Accessor<boolean>
  onToggle: () => void
  onPick: () => void
}

// Volume slider with a ▾ that opens its device list right under it
export function AudioRow({ kind, label, open, onToggle, onPick }: AudioProps) {
  const { volume, muted } = level(kind)
  const icon = kind === "output" ? [ICON.volume, ICON.volumeOff] : [ICON.mic, ICON.micOff]
  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <SliderRow
        name={kind}
        label={label}
        icon={muted((m) => icon[m ? 1 : 0])}
        classes={muted((m) => (m ? ["muted"] : []))}
        value={volume}
        text={createComputed(() => (muted() ? "muted" : percent(volume())))}
        onChange={(value) => setVolume(kind, value)}
        onIcon={() => toggleMuted(kind)}
      >
        <button
          name={`${kind}-devices`}
          valign={Gtk.Align.CENTER}
          cursor={pointer}
          cssClasses={open((o) => ["stop", "chevron", ...(o ? ["open"] : [])])}
          onClicked={onToggle}
        >
          <label label={open((o) => (o ? ICON.up : ICON.down))} />
        </button>
      </SliderRow>
      <box cssClasses={["devices"]} visible={open} orientation={Gtk.Orientation.VERTICAL} spacing={6}>
        <For each={devices[kind]}>{(device) => <Device kind={kind} device={device} onPick={onPick} />}</For>
        <label cssClasses={["dim"]} visible={devices[kind]((list) => list.length === 0)} label="No devices" />
      </box>
    </box>
  )
}
