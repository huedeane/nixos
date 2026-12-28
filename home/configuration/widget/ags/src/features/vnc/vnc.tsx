// Libraries
import { createState, onCleanup } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import Graphene from "gi://Graphene"

// Project
import { MonitorFocusContext } from "@lib/context"
import { clearHover, pointer } from "@lib/utils"
import { dimAround } from "@shared/component/popup-dim/popup-dim"
import {
  clickableBorder, closeOnFocusLoss, closeOnMarginClick, slideOnClose, trackFullRedraw,
} from "@shared/service/popover"
import { viewers } from "./service/vnc"
import { panelKey, VncPanel } from "./vnc-panel"
import DotDivider from "@shared/component/dot-divider/dot-divider"

// Styles
import style from "./style/vnc.scss"

app.apply_css(style)

const ICON_VNC = "\u{f0379}"

// Lock screen panel, shared by its windows so it stays open when the card moves to another monitor
const [lockPanel, setLockPanel] = createState(false)

// Keys passed on from another monitor's lock window; true when the open panel has the focus and takes them
export const lockPanelKey = (focus: Gtk.Widget | null, keyval: number) => {
  let widget = focus
  while (widget && !widget.has_css_class("vnc-popup")) widget = widget.get_parent()
  if (!widget) return false
  if (keyval === Gdk.KEY_Escape) setLockPanel(false)
  else panelKey(widget, keyval)
  return true
}

type Props = {
  // The panel opens inside the window under the pill, as a session lock can't be relied on to show popovers
  lockScreen?: boolean
  // Called when that panel closes, to give the password field its focus back
  onPanelClosed?: () => void
}

// Red with a pulsing dot while someone is connected, gone when nobody is
export default function Vnc({ lockScreen = false, onPanelClosed }: Props = {}) {
  const isFocused = MonitorFocusContext.use()
  const count = viewers((v) => v.length)
  const visible = count((c) => c > 0)
  const classes = isFocused((f) => (f ? ["vnc", "component", "focused"] : ["vnc", "component"]))

  const content = (
    <box spacing={10}>
      <box cssClasses={["pulse"]} valign={Gtk.Align.CENTER} />
      <label cssClasses={["icon"]} label={ICON_VNC} />
      <box visible={count((c) => c === 1)} spacing={10}>
        <label cssClasses={["text"]} label="VNC" />
        <DotDivider />
      </box>
      <label
        cssClasses={["who", "text"]}
        label={viewers((v) => (v.length === 1 ? v[0].name : `${v.length} viewers`))}
      />
    </box>
  )

  if (lockScreen) {
    onCleanup(viewers.subscribe(() => viewers.get().length === 0 && setLockPanel(false)))
    onCleanup(() => setLockPanel(false))
    return (
      <box
        orientation={Gtk.Orientation.VERTICAL}
        visible={visible}
        $={(self) => {
          // A click anywhere else closes the panel, like the bar's
          const click = new Gtk.GestureClick({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
          click.connect("pressed", (_, _n, x, y) => {
            const [ok, bounds] = self.compute_bounds(self.get_root() as unknown as Gtk.Widget)
            if (ok && !bounds.contains_point(new Graphene.Point({ x, y }))) setLockPanel(false)
          })
          const id = self.connect("realize", () => {
            self.disconnect(id)
            ;(self.get_root() as unknown as Gtk.Widget).add_controller(click)
          })
        }}
      >
        <button
          cursor={pointer}
          halign={Gtk.Align.START}
          cssClasses={lockPanel((o) => ["vnc", "component", ...(o ? ["open"] : [])])}
          onClicked={() => setLockPanel(!lockPanel.get())}
        >
          {content}
        </button>
        <box
          cssClasses={["vnc-popup"]}
          halign={Gtk.Align.START}
          visible={lockPanel}
          $={(self) => {
            // After the password field, which takes the focus when it appears
            self.connect("map", () =>
              GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (self.child_focus(Gtk.DirectionType.TAB_FORWARD), GLib.SOURCE_REMOVE)),
            )
            self.connect("notify::visible", () => self.visible || onPanelClosed?.())
          }}
        >
          <Gtk.EventControllerKey
            onKeyPressed={(_, keyval) => keyval === Gdk.KEY_Escape && (setLockPanel(false), true)}
          />
          <VncPanel lockScreen />
        </box>
      </box>
    )
  }

  return (
    <menubutton
      $={clickableBorder}
      cursor={pointer}
      visible={visible}
      cssClasses={classes}
    >
      {content}
      <popover
        hasArrow={false}
        $={(self) => {
          trackFullRedraw(self)
          dimAround(self)
          closeOnFocusLoss(self)
          closeOnMarginClick(self)
          slideOnClose(self)
          self.connect("show", () => {
            self.get_parent()?.add_css_class("open")
          })
          self.connect("closed", () => {
            const button = self.get_parent()
            button?.remove_css_class("open")
            if (button) clearHover(button)
          })
        }}
      >
        <VncPanel />
      </popover>
    </menubutton>
  )
}
