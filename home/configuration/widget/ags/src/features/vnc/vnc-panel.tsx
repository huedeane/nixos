// Libraries
import { createState, For } from "ags"
import type { Accessor } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { palette } from "@lib/palette"
import { colored, pointer } from "@lib/utils"
import Hint from "@shared/component/hint/hint"
import {
  cycleOutput,
  detached,
  kick,
  kickAll,
  now,
  openLog,
  outputs,
  rename,
  restart,
  sessionName,
  showOutput,
  toggleDetach,
  viewers,
} from "./service/vnc"
import type { Output, Viewer } from "./service/vnc"

// Styles
import style from "./style/vnc-panel.scss"

app.apply_css(style)

const ICON_VNC = "\u{f0379}"
const ICON_EDIT = "\u{f0cb6}"
const ICON_RESTART = "\u{f0450}"
const ICON_LOG = "\u{f09a8}"
const ICON_DETACH = "\u{f0d1}"
const ICON_CLOSE = "×"

const { text: TEXT, subtext0: SUBTEXT, overlay1: DIM, mantle: MANTLE, yellow: YELLOW, red: RED } = palette

const since = (start: number, current: number) => {
  const s = Math.max(0, (current - start) / 1_000_000)
  if (s < 60) return "now"
  if (s < 3600) return `${Math.floor(s / 60)}m`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

function ViewerRow({ viewer }: { viewer: Viewer }) {
  return (
    <box cssClasses={["viewer"]} name={`viewer-${viewer.id}`} spacing={14} focusable>
      <label valign={Gtk.Align.CENTER} useMarkup label={colored(ICON_VNC, RED)} />
      <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER} spacing={2}>
        <label xalign={0} useMarkup label={colored(viewer.name, TEXT, true)} />
        <label
          cssClasses={["meta"]}
          xalign={0}
          useMarkup
          label={now((n) => colored(`${viewer.address}  ⁝  ${since(viewer.since, n)}`, DIM))}
        />
      </box>
      <button cursor={pointer} focusable={false} cssClasses={["kick"]} valign={Gtk.Align.CENTER} onClicked={() => kick(viewer.id)}>
        <label useMarkup label={colored(ICON_CLOSE, RED, true)} />
      </button>
    </box>
  )
}

function OutputCard({ output }: { output: Output }) {
  return (
    <button
      cursor={pointer}
      hexpand
      cssClasses={output.captured ? ["output", "captured"] : ["output"]}
      onClicked={() => showOutput(output.name)}
    >
      <box spacing={14}>
        <box cssClasses={["screen"]} valign={Gtk.Align.CENTER} />
        <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
          <label xalign={0} useMarkup label={colored(output.name, output.captured ? TEXT : SUBTEXT, true)} />
          <label cssClasses={["meta"]} xalign={0} useMarkup label={colored(`${output.width}×${output.height}`, DIM)} />
        </box>
      </box>
    </button>
  )
}

function Action({ icon, label, onClicked }: { icon: string; label: string | Accessor<string>; onClicked: () => void }) {
  return (
    <button cursor={pointer} cssClasses={["action"]} onClicked={onClicked}>
      <box spacing={6}>
        <label useMarkup label={colored(icon, SUBTEXT)} />
        <label useMarkup label={typeof label === "string" ? colored(label, SUBTEXT) : label} />
      </box>
    </button>
  )
}

// Name button; turns into an entry while renaming, Enter applies it
function SessionName() {
  const [editing, setEditing] = createState(false)

  return (
    <box>
      <button cursor={pointer} visible={editing((e) => !e)} cssClasses={["rename"]} onClicked={() => setEditing(true)}>
        <label useMarkup label={sessionName((n) => colored(`${n} ${ICON_EDIT}`, TEXT))} />
      </button>
      <entry
        visible={editing}
        cssClasses={["rename-entry"]}
        widthChars={12}
        $={(self) => {
          self.connect("notify::visible", () => {
            if (!self.visible) return
            self.set_text(sessionName.get())
            self.grab_focus()
          })
        }}
        onActivate={(self) => {
          const name = self.get_text().trim()
          if (name) rename(name)
          setEditing(false)
        }}
      />
    </box>
  )
}

// The viewer whose row has focus, else the only/first one
const targetViewer = (panel: Gtk.Widget) => {
  let w = (panel.get_root() as Gtk.Root | null)?.get_focus() ?? null
  while (w && !w.get_name().startsWith("viewer-")) w = w.get_parent()
  return w ? w.get_name().slice("viewer-".length) : viewers.get()[0]?.id
}

// Tab switches the monitor viewers see, Delete disconnects one
export const panelKey = (panel: Gtk.Widget, keyval: number) => {
  if (keyval === Gdk.KEY_Tab) return cycleOutput(), true
  if (keyval === Gdk.KEY_Delete) {
    const id = targetViewer(panel)
    if (id) kick(id)
    return true
  }
  return false
}

// lockScreen: without the log button, as its terminal would open behind the lock
export function VncPanel({ lockScreen = false }: { lockScreen?: boolean } = {}) {
  return (
    <box cssClasses={["vnc-panel"]} orientation={Gtk.Orientation.VERTICAL}>
      <Gtk.EventControllerKey
        propagationPhase={Gtk.PropagationPhase.CAPTURE}
        onKeyPressed={(ctl, keyval) => panelKey(ctl.get_widget()!, keyval)}
      />

      <box cssClasses={["header"]} spacing={8}>
        <label hexpand xalign={0} useMarkup label={colored("Remote Session", YELLOW, true)} />
        <SessionName />
        <button cursor={pointer} cssClasses={["disconnect"]} onClicked={kickAll}>
          <label useMarkup label={colored("Disconnect All", MANTLE, true)} />
        </button>
      </box>

      <label cssClasses={["section"]} xalign={0} useMarkup label={colored("Viewers", YELLOW, true)} />
      <box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
        <For each={viewers}>{(viewer) => <ViewerRow viewer={viewer} />}</For>
      </box>

      <label cssClasses={["section"]} xalign={0} useMarkup label={colored("Streaming", YELLOW, true)} />
      <box spacing={8} homogeneous>
        <For each={outputs}>{(output) => <OutputCard output={output} />}</For>
      </box>

      <box cssClasses={["actions"]} spacing={8}>
        <Action icon={ICON_RESTART} label="Restart VNC" onClicked={restart} />
        {!lockScreen && <Action icon={ICON_LOG} label="Log" onClicked={openLog} />}
        <Action
          icon={ICON_DETACH}
          label={detached((d) => colored(d ? "Attach" : "Detach", d ? RED : SUBTEXT))}
          onClicked={toggleDetach}
        />
      </box>

      <box cssClasses={["footer"]} spacing={14}>
        <Hint keys={["tab"]} label="monitor" />
        <Hint keys={["del"]} label="kick" />
        <Hint keys={["esc"]} label="close" />
        <label hexpand xalign={1} useMarkup label={viewers((v) => colored(`viewers: ${v.length}`, DIM))} />
      </box>
    </box>
  )
}
