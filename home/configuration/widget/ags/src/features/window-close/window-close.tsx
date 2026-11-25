// Libraries
import { createComputed, createState } from "ags"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { pointer } from "@lib/utils"
import { onFocusMove } from "@shared/service/hyprland"
import { overviewOpen } from "@shared/service/overview"
import { closeWindow, target } from "./service/window-close"
import { palette } from "@lib/palette"

// Styles
import style from "./style/window-close.scss"

app.apply_css(style)

const SIZE = 29
const ICON = "\u{f00d}"
const LAVENDER = palette.lavender
const RED = palette.red

export default function WindowClose(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT } = Astal.WindowAnchor
  const [hovered, setHovered] = createState(false)

  const here = target((t) => (t?.monitor === gdkmonitor.connector ? t : null))

  // A cursor warp never sends the button a leave event, so drop the hover whenever focus
  // moves; motion over the button turns it back on
  onFocusMove(() => setHovered(false))

  return (
    <window
      // Hidden in the ScrollOverview, where windows are shrunk into workspace cards
      visible={createComputed([here, overviewOpen], (h, o) => h !== null && !o)}
      namespace="window-close"
      cssClasses={["window-close"]}
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.TOP}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.NONE}
      anchor={TOP | LEFT}
      marginLeft={here((t) => (t?.x ?? 0) - (SIZE - 1) / 2)}
      marginTop={here((t) => (t?.y ?? 0) - (SIZE - 1) / 2)}
      application={app}
    >
      <box
        cursor={pointer}
        cssClasses={hovered((h) => (h ? ["dot", "hover"] : ["dot"]))}
        widthRequest={SIZE}
        heightRequest={SIZE}
      >
        <Gtk.EventControllerMotion
          onEnter={() => setHovered(true)}
          onMotion={() => setHovered(true)}
          onLeave={() => setHovered(false)}
        />
        <Gtk.GestureClick
          onReleased={() => {
            const t = target.peek()
            if (t) closeWindow(t.address)
          }}
        />
        <label
          hexpand
          halign={Gtk.Align.CENTER}
          useMarkup
          label={hovered((h) => `<b><span foreground="${h ? RED : LAVENDER}">${ICON}</span></b>`)}
        />
      </box>
    </window>
  )
}
