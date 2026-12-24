// Libraries
import { Gtk } from "ags/gtk4"

// Project
import { focusedMonitor } from "@shared/service/hyprland"
import { capture, TARGETS } from "./service/capture"
import type { Capture, Target } from "./service/capture"
import { ICON } from "./icons"
import { BackButtons, Fill, Row } from "./parts"
import type { Nav } from "./parts"

const QUESTION: Record<Capture, string> = {
  shot: "What do you want to capture?",
  record: "What do you want to record?",
}

// The Shot and Record pages
export default function CapturePage({ nav, kind }: { nav: Nav; kind: Capture }) {
  const choices = {
    area: { icon: ICON.area, label: "Area", note: "drag a box" },
    screen: { icon: ICON.monitor, label: "Screen", note: focusedMonitor()((m) => `the monitor you're on (${m?.name ?? "?"})`) },
    window: { icon: ICON.window, label: "Window", note: `click the window to ${kind === "shot" ? "capture" : "record"}` },
  } satisfies Record<Target, object>
  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <label cssClasses={["dim", "question"]} xalign={0} label={QUESTION[kind]} />
      <box cssClasses={["rows"]} orientation={Gtk.Orientation.VERTICAL} spacing={8}>
        {TARGETS.map((target, i) => (
          <Row name={`${kind}-${target}`} classes={["choice"]} onClicked={() => nav.closeThen(() => capture[kind](target))}>
            <label cssClasses={["icon"]} label={choices[target].icon} />
            <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} spacing={2}>
              <Fill classes={["name"]} label={choices[target].label} />
              <Fill classes={["dim"]} label={choices[target].note} />
            </box>
            <label cssClasses={["number"]} label={`${i + 1}`} />
          </Row>
        ))}
      </box>
      <BackButtons nav={nav} />
    </box>
  )
}
