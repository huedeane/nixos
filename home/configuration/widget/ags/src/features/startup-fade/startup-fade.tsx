// Libraries
import { Astal, Gdk } from "ags/gtk4"
import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import cairo from "cairo"

// Project
import { shouldFade, setRevealed } from "@shared/service/startup"
import { sleep } from "@lib/utils"
import { endSession, hideCursor, showStartupCursor, startWallpaper, waitForWallpaper } from "./service/startup-fade"

// Styles
import style from "./style/startup-fade.scss"

app.apply_css(style)

// Hold black briefly so the wallpaper and bar can map underneath, then fade out
const HOLD_MS = 250
const FADE_MS = 3000

export default function StartupFade(gdkmonitor: Gdk.Monitor) {
  if (!shouldFade) return null
  const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

  return (
    <window
      visible
      namespace="startup-fade"
      cssClasses={["startup-fade-window"]}
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.OVERLAY}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.NONE}
      anchor={TOP | BOTTOM | LEFT | RIGHT}
      application={app}
      $={(self) => {
        const onMap = async () => {
          // Let every click pass through to the windows underneath
          self.get_surface()?.set_input_region(new cairo.Region())
          await startWallpaper()
          await waitForWallpaper()
          await sleep(HOLD_MS)
          self.add_css_class("faded")
          await sleep(FADE_MS + 100)
          showStartupCursor()
          setRevealed(true)
          self.destroy()
        }
        if (self.get_mapped()) onMap()
        else self.connect("map", onMap)
      }}
    >
      <box cssClasses={["startup-fade"]} hexpand vexpand />
    </window>
  )
}

const LOGOUT_FADE_MS = 1500
let loggingOut = false

// Super+Ctrl+Shift+Escape (`ags request logout`): fade every monitor to black, then end the session
export function logout() {
  if (loggingOut) return "already logging out"
  loggingOut = true
  const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

  // Hide the cursor for the whole fade; the session ends before it would need to come back
  hideCursor()

  for (const gdkmonitor of app.get_monitors()) {
    ;(
      <window
        visible
        namespace="startup-fade"
        cssClasses={["startup-fade-window", "logout", "faded"]}
        gdkmonitor={gdkmonitor}
        layer={Astal.Layer.OVERLAY}
        exclusivity={Astal.Exclusivity.IGNORE}
        keymode={Astal.Keymode.NONE}
        anchor={TOP | BOTTOM | LEFT | RIGHT}
        application={app}
        $={(self) => {
          // Starts transparent and darkens a frame after mapping, so the transition runs
          const onMap = () =>
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => (self.remove_css_class("faded"), GLib.SOURCE_REMOVE))
          if (self.get_mapped()) onMap()
          else self.connect("map", onMap)
        }}
      >
        <box cssClasses={["startup-fade"]} hexpand vexpand />
      </window>
    )
  }

  // Ends the session once every monitor is black
  sleep(LOGOUT_FADE_MS + 150).then(endSession)
  return "logging out"
}
