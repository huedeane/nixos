// Libraries
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { clearHover, pointer } from "@lib/utils"
import { dimAround } from "@shared/component/popup-dim/popup-dim"
import { clickableBorder, closeOnFocusLoss, closeOnMarginClick, trackFullRedraw } from "@shared/service/popover"
import { viewers } from "./service/vnc"
import { VncPanel } from "./vnc-panel"

// Styles
import style from "./style/vnc.scss"

app.apply_css(style)

const ICON_VNC = "\u{f0379}"
const DIVIDER_DOTS = 3

function Divider() {
  return (
    <box cssClasses={["divider"]} orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} spacing={4}>
      {Array.from({ length: DIVIDER_DOTS }, () => (
        <box cssClasses={["dot"]} />
      ))}
    </box>
  )
}

// Red with a pulsing dot while someone is connected, gone when nobody is
export default function Vnc() {
  const isFocused = MonitorFocusContext.use()
  const count = viewers((v) => v.length)

  return (
    <menubutton
      $={clickableBorder}
      cursor={pointer}
      visible={count((c) => c > 0)}
      cssClasses={isFocused((f) => (f ? ["vnc", "component", "focused"] : ["vnc", "component"]))}
    >
      <box spacing={10}>
        <box cssClasses={["pulse"]} valign={Gtk.Align.CENTER} />
        <label cssClasses={["icon"]} label={ICON_VNC} />
        <box visible={count((c) => c === 1)} spacing={10}>
          <label cssClasses={["text"]} label="VNC" />
          <Divider />
        </box>
        <label
          cssClasses={["who", "text"]}
          label={viewers((v) => (v.length === 1 ? v[0].name : `${v.length} viewers`))}
        />
      </box>
      <popover
        hasArrow={false}
        $={(self) => {
          trackFullRedraw(self)
          dimAround(self)
          closeOnFocusLoss(self)
          closeOnMarginClick(self)
          self.connect("show", () => {
            self.add_css_class("slide-in")
            self.get_parent()?.add_css_class("open")
          })
          self.connect("closed", () => {
            self.remove_css_class("slide-in")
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
