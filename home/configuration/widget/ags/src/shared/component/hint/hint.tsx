// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { colored } from "@lib/utils"
import { palette } from "@lib/palette"

// Styles
import style from "./style/hint.scss"

app.apply_css(style)

function Key({ label }: { label: string }) {
  return (
    <box cssClasses={["key"]} valign={Gtk.Align.CENTER}>
      <label useMarkup label={colored(label, palette.subtext0)} />
    </box>
  )
}

// Keyboard hint for a panel footer: key caps, then what they do ("arrows move")
export default function Hint({ keys, label }: { keys: string[]; label: string }) {
  return (
    <box cssClasses={["hint"]} spacing={4}>
      {keys.map((k) => (
        <Key label={k} />
      ))}
      <label useMarkup label={colored(label, palette.overlay1)} />
    </box>
  )
}
