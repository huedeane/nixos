// Libraries
import { Gtk } from "ags/gtk4"
import { createPoll } from "ags/time"

// Project
import { hostName, osVersion, uptime } from "./service/machine-info"

const ICON_DESKTOP = "\u{f108}"

const Divider = () => <box cssClasses={["divider"]} valign={Gtk.Align.CENTER} />

// Bottom left: hostname, NixOS version and uptime, in a pill like reboot and shutdown
export default function MachineInfo() {
  return (
    <box cssClasses={["pill", "machine"]} halign={Gtk.Align.START} valign={Gtk.Align.END}>
      <label cssClasses={["icon"]} label={ICON_DESKTOP} />
      <label cssClasses={["host"]} label={hostName()} />
      <Divider />
      <label label={osVersion()} />
      <Divider />
      <label cssClasses={["uptime"]} label={createPoll(uptime(), 60_000, uptime)} />
    </box>
  )
}
