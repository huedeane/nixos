// Libraries
import { createComputed, createState } from "ags"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { pointer } from "@lib/utils"
import { onFocusMove } from "@shared/service/hyprland"
import { overviewOpen } from "@shared/service/overview"
import { focusWindow, peeks } from "./service/column-peek"
import type { Peek, Side } from "./service/column-peek"

// Styles
import style from "./style/column-peek.scss"

app.apply_css(style)

const CHEVRON = { left: "\u{f053}", right: "\u{f054}" }

function PeekStrip(gdkmonitor: Gdk.Monitor, side: Side) {
  const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
  const [hovered, setHovered] = createState(false)

  const here = peeks((p) => p[gdkmonitor.connector ?? ""]?.[side] ?? null)

  // A cursor warp (moving focus to another monitor/window) never sends the strip a leave
  // event, so it stayed lit with the pointer elsewhere. Drop the hover whenever focus moves or
  // the strip changes neighbour; motion over the strip turns it back on.
  let address = here.peek()?.address
  here.subscribe(() => {
    const next = here.peek()?.address
    if (next !== address) setHovered(false)
    address = next
  })
  onFocusMove(() => setHovered(false))

  const margin = (f: (p: Peek) => number) => here((p) => (p ? Math.max(Math.round(f(p)), 0) : 0))

  // Anchored to every edge and placed by margins, so Hyprland sizes the surface. Sizing it from
  // the content instead let it grow with a wider neighbour but never shrink back (GTK windows
  // keep their largest size), leaving the strip wider than the column it covers.

  return (
    <window
      // Hidden in the ScrollOverview, where windows are shrunk into workspace cards
      visible={createComputed([here, overviewOpen], (h, o) => h !== null && !o)}
      namespace="column-peek"
      cssClasses={["column-peek"]}
      gdkmonitor={gdkmonitor}
      layer={Astal.Layer.TOP}
      exclusivity={Astal.Exclusivity.IGNORE}
      keymode={Astal.Keymode.NONE}
      anchor={TOP | BOTTOM | LEFT | RIGHT}
      marginLeft={margin((p) => p.x)}
      marginTop={margin((p) => p.y)}
      marginRight={margin((p) => p.mw - p.x - p.w)}
      marginBottom={margin((p) => p.mh - p.y - p.h)}
      application={app}
    >
      <box cursor={pointer} cssClasses={hovered((h) => (h ? ["strip", side, "hover"] : ["strip", side]))}>
        <Gtk.EventControllerMotion
          onEnter={() => setHovered(true)}
          onMotion={() => setHovered(true)}
          onLeave={() => setHovered(false)}
        />
        <Gtk.GestureClick
          onReleased={() => {
            const p = here.peek()
            setHovered(false)
            if (p) focusWindow(p.address)
          }}
        />
        <label
          cssClasses={["chevron"]}
          // Too narrow a strip would be stretched by the icon, so it only shows when it fits
          visible={here((p) => (p?.w ?? 0) >= 24)}
          hexpand
          halign={Gtk.Align.CENTER}
          label={CHEVRON[side]}
        />
      </box>
    </window>
  )
}

// Clickable strip over each half-visible neighbour column: pointer cursor on hover, click focuses it
export default function ColumnPeek(gdkmonitor: Gdk.Monitor) {
  return [PeekStrip(gdkmonitor, "left"), PeekStrip(gdkmonitor, "right")]
}
