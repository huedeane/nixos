// Libraries
import { Gtk } from "ags/gtk4"

// Project
import { powerMode, setPowerMode } from "./service/system"
import { BackButtons, Fill, Row } from "./parts"
import type { Nav } from "./parts"

// power-profiles-daemon's names, and how the panel shows them
export const MODES = [
  { id: "power-saver", label: "Power Saver", note: "longer battery, slower" },
  { id: "balanced", label: "Balanced", note: "default" },
  { id: "performance", label: "Performance", note: "faster, louder fans" },
]

export default function PowerModePage({ nav }: { nav: Nav }) {
  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <box cssClasses={["rows"]} orientation={Gtk.Orientation.VERTICAL} spacing={8}>
        {MODES.map(({ id, label, note }) => (
          <Row
            name={`mode-${id}`}
            classes={powerMode((m) => (m === id ? ["filled", "picked"] : []))}
            onClicked={() => (setPowerMode(id), nav.back())}
          >
            <box cssClasses={["radio"]} valign={Gtk.Align.CENTER} hexpand={false}>
              <box cssClasses={["radio-dot"]} halign={Gtk.Align.CENTER} valign={Gtk.Align.CENTER} hexpand />
            </box>
            <Fill classes={["name"]} label={label} />
            <label cssClasses={["dim"]} label={note} />
          </Row>
        ))}
      </box>
      <BackButtons nav={nav} />
    </box>
  )
}
