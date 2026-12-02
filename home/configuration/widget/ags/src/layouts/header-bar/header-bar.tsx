// Libraries
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createComputed } from "ags"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { focusedMonitor } from "@shared/service/hyprland"
import { revealed } from "@shared/service/startup"
import { dimmed } from "./service/header-bar"
import Application from "@features/application/application"
import Workspace from "@features/workspace/workspace"
import DateTime from "@features/datetime/datetime"
import Volume from "@features/volume/volume"
import Battery from "@features/battery/battery"
import Microphone from "@features/microphone/microphone"
import Media from "@features/media/media"
import Notification from "@features/notification/notification"
import Launcher from "@features/launcher/launcher"
import Vnc from "@features/vnc/vnc"

// Styles
import style from "./style/header-bar.scss"

app.apply_css(style)

export default function Bar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor

  const focusedMon = focusedMonitor()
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
              <Vnc />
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
