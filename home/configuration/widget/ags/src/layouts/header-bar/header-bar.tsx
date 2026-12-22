// Libraries
import { Astal, Gtk, Gdk } from "ags/gtk4"
import { createComputed, createState } from "ags"
import app from "ags/gtk4/app"
import GLib from "gi://GLib"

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
import RecordBadge from "@features/record-border/record-badge"
import Vnc from "@features/vnc/vnc"
import Tailscale from "@features/tailscale/tailscale"

// Styles
import style from "./style/header-bar.scss"

app.apply_css(style)

export default function Bar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor

  const focusedMon = focusedMonitor()
  const focused = createComputed(
    () => focusedMon()?.name === gdkmonitor.connector,
  )

  // GTK skips CSS animations on unmapped widgets, so the fall only plays if "revealed" lands after the bar is on screen
  const [mapped, setMapped] = createState(false)
  const landed = createComputed([revealed, mapped], (r, m) => r && m)

  return (
    <window
      visible
      name="bar"
      cssClasses={dimmed((d) => ["header-bar-component", ...(d.includes(gdkmonitor.connector ?? "") ? ["dim"] : [])])}
      gdkmonitor={gdkmonitor}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
      $={(self) => {
        // Waits for a run of smooth frames, so startup work blocking the main loop can't eat the animation
        let last = 0
        let smooth = 0
        self.add_tick_callback((_, clock) => {
          const now = clock.get_frame_time()
          smooth = last && now - last < 40_000 ? smooth + 1 : 0
          last = now
          if (smooth < 6) return GLib.SOURCE_CONTINUE
          setMapped(true)
          return GLib.SOURCE_REMOVE
        })
      }}
    >
      <MonitorFocusContext value={focused}>
        {() => (
          <centerbox
            cssClasses={landed((r) => (r ? ["header-bar", "revealed"] : ["header-bar"]))}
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
            <box $type="end" cssClasses={["end"]} halign={Gtk.Align.END} spacing={10}>
              <RecordBadge />
              <Vnc />
              <Battery />
              <Tailscale />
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
