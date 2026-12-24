// Libraries
import { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import Pango from "gi://Pango"

// Project
import { pointer } from "@lib/utils"
import { ICON } from "./icons"

export type Page = "home" | "wifi" | "bluetooth" | "power-mode" | "power" | "shot" | "record"
// What a page gets from the panel: open another page, go back, or close the panel and then do something
export type Nav = { open: (page: Page) => void; back: () => void; closeThen: (action: () => void) => void }

type Text = string | Accessor<string>
type Classes = string[] | Accessor<string[]>

// A label that fills its space and is cut short, so long names never widen the panel
export function Fill({ label, classes = [] }: { label: Text; classes?: string[] }) {
  return (
    <label
      cssClasses={classes}
      hexpand
      xalign={0}
      widthChars={1}
      maxWidthChars={1}
      ellipsize={Pango.EllipsizeMode.END}
      label={label}
    />
  )
}

// Everything tab and the arrows can land on has the "stop" class and a name (quick-settings-panel.tsx)
type RowProps = {
  name: string
  classes?: Classes
  onClicked: () => void
  children?: JSX.Element | JSX.Element[]
}

export function Row({ name, classes = [], onClicked, children }: RowProps) {
  const all = (extra: string[]) => ["stop", "row", ...extra]
  return (
    <button
      name={name}
      cursor={pointer}
      cssClasses={classes instanceof Accessor ? classes.as(all) : all(classes)}
      onClicked={onClicked}
    >
      <box spacing={10}>{children}</box>
    </button>
  )
}

export function PanelButton({ name, icon, label, onClicked }: { name: string; icon: string; label: string; onClicked: () => void }) {
  return (
    <button name={name} cursor={pointer} hexpand cssClasses={["stop", "action"]} onClicked={onClicked}>
      <box spacing={6} halign={Gtk.Align.CENTER}>
        <label cssClasses={["icon"]} label={icon} />
        <label label={label} />
      </box>
    </button>
  )
}

export function BackButtons({ nav, settings }: { nav: Nav; settings?: { label: string; open: () => void } }) {
  return (
    <box cssClasses={["back-buttons"]} spacing={8} homogeneous>
      <PanelButton name="back" icon={ICON.left} label="Back" onClicked={nav.back} />
      {settings ? (
        <PanelButton name="settings" icon={ICON.cog} label={settings.label} onClicked={() => nav.closeThen(settings.open)} />
      ) : (
        []
      )}
    </box>
  )
}

// First row of the Wi-Fi and Bluetooth pages
export function SwitchRow({ icon, label, on, onClicked }: { icon: string; label: string; on: Accessor<boolean>; onClicked: () => void }) {
  return (
    <Row name="switch" classes={on((o) => (o ? ["switch", "on"] : ["switch"]))} onClicked={onClicked}>
      <label cssClasses={["icon"]} label={icon} />
      <Fill classes={["name"]} label={label} />
      <label cssClasses={["status"]} label={on((o) => (o ? "on" : "off"))} />
      <box cssClasses={["track"]} valign={Gtk.Align.CENTER} hexpand={false}>
        <box cssClasses={["knob"]} hexpand halign={on((o) => (o ? Gtk.Align.END : Gtk.Align.START))} />
      </box>
    </Row>
  )
}

export function Section({ title, count }: { title: string; count?: Accessor<string> }) {
  return (
    <box cssClasses={["section"]} hexpand spacing={8}>
      <label cssClasses={["title"]} label={title} />
      <box cssClasses={["line"]} hexpand valign={Gtk.Align.CENTER} />
      {count ? <label cssClasses={["dim"]} label={count} visible={count((c) => c !== "")} /> : []}
    </box>
  )
}

// Stands in for the list while the switch is off
export function OffNote({ title, visible }: { title: string; visible: Accessor<boolean> }) {
  return (
    <box cssClasses={["off-note"]} visible={visible} orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.FILL} spacing={6}>
      <label vexpand valign={Gtk.Align.END} label={title} />
      <label vexpand valign={Gtk.Align.START} cssClasses={["dim"]} label="⏎ on the switch or space to turn it on" />
    </box>
  )
}

// Exactly six rows, so the scroll bar ends with the last one
const ROW_PX = 32
const ROW_GAP_PX = 8
const LIST_ROWS = 6
export const LIST_MAX_PX = LIST_ROWS * (ROW_PX + ROW_GAP_PX) - ROW_GAP_PX
