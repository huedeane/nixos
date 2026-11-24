import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createBinding, createComputed, createState } from "ags"
import { MonitorFocusContext } from "../../lib/context"
import { hyprLua } from "../../lib/utils"
import { revealed } from "../../shared/startup/startup"
import app from "ags/gtk4/app"
import style from "./header-bar.scss"
import Hyprland from "gi://AstalHyprland"
import Application from "./application/application"
import Workspace from "./workspace/workspace"
import DateTime from "./datetime/datetime"
import Volume from "../../shared/volume/volume"
import Battery from "../../shared/battery/battery"
import Microphone from "../../shared/microphone/microphone"
import Media from "./media/media"
import Notification from "../../shared/notification/notification"
import Launcher from "./launcher/launcher"

app.apply_css(style)

const hypr = Hyprland.get_default()

// Connectors of the monitors whose bar is dimmed: Hyprland's dim_around for a floating TUI is
// drawn below the bar's layer, so hyprland.lua sends `ags request dim <monitor> ...` (none to
// undim) and the bar dims itself to match
const [dimmed, setDimmed] = createState<string[]>([])
export const dimBars = (connectors: string[]) => (setDimmed(connectors), "ok")
// Hyprland only sends it on window and workspace events, so ask for the current state on start
hyprLua("sync_bar_dim(true)")

export default function Bar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor

  const focusedMon = createBinding(hypr, "focusedMonitor")
  const focused = createComputed(
    () => focusedMon()?.name === gdkmonitor.connector,
  )

  return (
    <window
      visible
      name="bar"
      cssClasses={dimmed((d) => ["header-bar-component", ...(d.includes(gdkmonitor.connector ?? "") ? ["dim"] : [])])}
      gdkmonitor={gdkmonitor}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
    >
      <MonitorFocusContext value={focused}>
        {() => (
          <centerbox
            cssClasses={revealed((r) => (r ? ["header-bar", "revealed"] : ["header-bar"]))}
            hexpand
            halign={Gtk.Align.FILL}
          >
            <box $type="start" halign={Gtk.Align.START} spacing={10}>
              <Application overview />
              <Workspace gdkmonitor={gdkmonitor} />
              <Media />
            </box>
            <box $type="center" halign={Gtk.Align.CENTER} spacing={10}>
              <Launcher />
              <DateTime />
              <Notification />
            </box>
            <box $type="end" halign={Gtk.Align.END} spacing={10}>
              <Battery />
              <Microphone />
              <Volume />
              <Application />
            </box>
          </centerbox>
        )}
      </MonitorFocusContext>
    </window>
  )
}
