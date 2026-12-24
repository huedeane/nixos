// Libraries
import { createState } from "ags"
import { Gtk } from "ags/gtk4"

// Project
import { palette } from "@lib/palette"
import { colored, pointer, sleep } from "@lib/utils"
import { copyText } from "@shared/service/clipboard"
import { wired } from "./service/wired"
import { ICON } from "./icons"
import { Fill, Section } from "./parts"

const COPIED_MS = 1500

// The cable in use, on top of the Network page; not there without one
export default function WiredCard() {
  const [copied, setCopied] = createState(false)
  const copy = () => {
    copyText(wired.peek()?.ip ?? "")
    setCopied(true)
    sleep(COPIED_MS).then(() => setCopied(false))
  }
  return (
    <box visible={wired((w) => w !== null)} orientation={Gtk.Orientation.VERTICAL}>
      <Section title="Wired" />
      <box cssClasses={["wired"]} spacing={10}>
        <label cssClasses={["icon", "good"]} label={ICON.ethernet} />
        <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} spacing={2}>
          <label xalign={0} useMarkup label={`${colored("Wired", palette.text, true)} <span size="small">${colored("connected", palette.green)}</span>`} />
          <Fill classes={["dim", "wired-details"]} label={wired((w) => [w?.name, w?.speed, w?.ip].filter(Boolean).join(" ┊ "))} />
        </box>
        <button
          name="copy-ip"
          cursor={pointer}
          valign={Gtk.Align.CENTER}
          cssClasses={["stop", "action", "copy-ip"]}
          sensitive={wired((w) => !!w?.ip)}
          onClicked={copy}
        >
          <label label={copied((c) => (c ? "✓ Copied" : `${ICON.copy} Copy IP`))} />
        </button>
      </box>
      <Section title="Wi-Fi" />
    </box>
  )
}
