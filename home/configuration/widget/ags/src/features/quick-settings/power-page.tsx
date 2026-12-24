// Libraries
import { Accessor, createState } from "ags"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"

// Project
import { palette } from "@lib/palette"
import { colored } from "@lib/utils"
import { lockScreen, logOut, powerOff, restart, suspend } from "./service/system"
import { ICON } from "./icons"
import { BackButtons, Fill, Row } from "./parts"
import type { Nav } from "./parts"

const CONFIRM_S = 10

const ITEMS = [
  { id: "lock-now", icon: ICON.lock, label: "Lock", hint: "super+win+l", action: lockScreen },
  { id: "suspend", icon: ICON.moon, label: "Suspend", hint: "", action: suspend },
  { id: "log-out", icon: ICON.logout, label: "Log Out", hint: "", action: logOut },
  { id: "restart", icon: ICON.restart, label: "Restart", hint: "", action: restart },
]

// `focused` is the name of the focused stop: moving off Power Off, going back or closing the panel calls it off
export default function PowerPage({ nav, focused }: { nav: Nav; focused: Accessor<string> }) {
  // Seconds until it powers off by itself; 0 while not asked
  const [left, setLeft] = createState(0)
  let timer = 0

  const cancel = () => {
    if (timer) GLib.source_remove(timer)
    timer = 0
    setLeft(0)
  }
  const confirm = () => {
    cancel()
    nav.closeThen(powerOff)
  }
  const arm = () => {
    setLeft(CONFIRM_S)
    timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
      if (left.peek() > 1) return setLeft((s) => s - 1), GLib.SOURCE_CONTINUE
      timer = 0
      confirm()
      return GLib.SOURCE_REMOVE
    })
  }
  focused.subscribe(() => {
    if (timer && focused.peek() !== "power-off") cancel()
  })

  return (
    <box orientation={Gtk.Orientation.VERTICAL} $={(self) => self.connect("unmap", cancel)}>
      <box cssClasses={["rows"]} orientation={Gtk.Orientation.VERTICAL} spacing={8}>
        {ITEMS.map(({ id, icon, label, hint, action }) => (
          <Row name={id} onClicked={() => nav.closeThen(action)}>
            <label cssClasses={["icon"]} label={icon} />
            <Fill classes={["name"]} label={label} />
            <label cssClasses={["faint"]} label={hint} />
          </Row>
        ))}
        <Row name="power-off" classes={left((s) => (s ? ["filled", "armed"] : []))} onClicked={() => (left.peek() ? confirm() : arm())}>
          <label cssClasses={["icon"]} label={ICON.power} />
          <Fill classes={["name"]} label="Power Off" />
        </Row>
        <label
          cssClasses={["confirm"]}
          visible={left((s) => s > 0)}
          xalign={0}
          useMarkup
          label={left(
            (s) =>
              `${colored("⏎ again to confirm", palette.overlay1)} ${colored("Power Off", palette.text)} ${colored(`· auto in ${s}s`, palette.overlay1)}`,
          )}
        />
      </box>
      <BackButtons nav={nav} />
    </box>
  )
}
