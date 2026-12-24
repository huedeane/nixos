// Libraries
import { Accessor, createComputed } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { hints } from "@lib/hints"
import type { Keys } from "@lib/hints"
import { pointer } from "@lib/utils"
import { discard, elapsed, FOLDER_LABEL, paused, region, size, stopAndSave, togglePause, what } from "./service/record-border"

// Styles
import style from "./style/record-panel.scss"

app.apply_css(style)

const ICON = { stop: "\u{f04d}", pause: "\u{f04c}", play: "\u{f04b}" }

// The screen holding the area's top-left corner
const screenName = () => {
  const r = region()
  const monitor = r && app.get_monitors().find((m) => {
    const geo = m.get_geometry()
    return r.x >= geo.x && r.x < geo.x + geo.width && r.y >= geo.y && r.y < geo.y + geo.height
  })
  return monitor?.connector ?? ""
}

type ButtonProps = { name: string; icon?: string | Accessor<string>; label: string | Accessor<string>; onClicked: () => void }

function PanelButton({ name, icon, label, onClicked }: ButtonProps) {
  return (
    <button name={name} cursor={pointer} hexpand cssClasses={["action", name]} onClicked={onClicked}>
      <box spacing={8} halign={Gtk.Align.CENTER}>
        {icon ? <label cssClasses={["icon"]} label={icon} /> : []}
        <label label={label} />
      </box>
    </button>
  )
}

function Details({ parts }: { parts: (string | Accessor<string>)[] }) {
  return (
    <box spacing={8}>
      {parts.flatMap((part, i) => [...(i > 0 ? [<box cssClasses={["separator"]} />] : []), <label cssClasses={["dim"]} label={part} />])}
    </box>
  )
}

export default function RecordPanel({ closeThen }: { closeThen: (action: () => void) => void }) {
  let panel: Gtk.Box
  let row: Gtk.Box

  const buttons = () => {
    const list: Gtk.Widget[] = []
    for (let c = row.get_first_child(); c; c = c.get_next_sibling()) list.push(c)
    return list
  }
  const focusedAt = () => buttons().findIndex((b) => b.is_focus())
  const move = (by: number) => buttons()[Math.max(0, Math.min(focusedAt() + by, buttons().length - 1))].grab_focus()

  const onKey = (keyval: number) => {
    if (keyval === Gdk.KEY_Left) return move(-1), true
    if (keyval === Gdk.KEY_Right) return move(1), true
    // GTK's own Enter waits 250 ms before it clicks
    if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) return buttons()[Math.max(0, focusedAt())].emit("clicked"), true
    if (keyval === Gdk.KEY_space) return togglePause(), true
    if (keyval === Gdk.KEY_d) return closeThen(discard), true
    return false
  }

  const footer = paused((p): Keys => [["⏎", "save"], ["space", p ? "resume" : "pause"], ["d", "discard"], ["esc", "close"]])

  return (
    <box
      cssClasses={paused((p) => (p ? ["record-panel", "paused"] : ["record-panel"]))}
      orientation={Gtk.Orientation.VERTICAL}
      $={(self) => {
        panel = self
        self.connect("map", () => {
          buttons()[0].grab_focus()
          ;(self.get_root() as Gtk.Window | null)?.set_focus_visible(true)
        })
      }}
    >
      <Gtk.EventControllerKey
        propagationPhase={Gtk.PropagationPhase.CAPTURE}
        onKeyPressed={(_ctl, keyval, _code, state) => {
          if (state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK)) return false
          ;(panel.get_root() as Gtk.Window | null)?.set_focus_visible(true)
          return onKey(keyval)
        }}
      />

      <label cssClasses={["title"]} xalign={0} label="Recording" />

      <box cssClasses={["block"]} orientation={Gtk.Orientation.VERTICAL} spacing={4}>
        <box spacing={10}>
          <label cssClasses={["elapsed"]} label={elapsed} />
          <label cssClasses={["state"]} valign={Gtk.Align.CENTER} label={paused((p) => (p ? "Paused" : "Recording"))} />
        </box>
        <Details parts={[what, createComputed(() => `${region()?.w ?? 0}×${region()?.h ?? 0} on ${screenName()}`)]} />
        <Details parts={["GIF", "15 fps", size((s) => `${s} so far`)]} />
        <label cssClasses={["dim"]} xalign={0} label={`→ ${FOLDER_LABEL}`} />
      </box>

      <box cssClasses={["block"]} spacing={8} homogeneous $={(self) => (row = self)}>
        <PanelButton name="save" icon={ICON.stop} label="Save" onClicked={() => closeThen(stopAndSave)} />
        <PanelButton
          name="pause"
          icon={paused((p) => (p ? ICON.play : ICON.pause))}
          label={paused((p) => (p ? "Resume" : "Pause"))}
          onClicked={togglePause}
        />
        <PanelButton name="discard" label="Discard" onClicked={() => closeThen(discard)} />
      </box>

      <label cssClasses={["footer"]} xalign={0} useMarkup label={footer(hints)} />
    </box>
  )
}
