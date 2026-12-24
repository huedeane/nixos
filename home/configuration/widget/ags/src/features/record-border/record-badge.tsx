// Libraries
import { createComputed, createState, onCleanup } from "ags"
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { clearHover, pointer } from "@lib/utils"
import { clickableBorder, closeOnFocusLoss, closeOnMarginClick, dismiss, slideOnClose, trackFullRedraw } from "@shared/service/popover"
import { elapsed, paused, region } from "./service/record-border"
import DotDivider from "@shared/component/dot-divider/dot-divider"
import RecordPanel from "./record-panel"

// Styles
import style from "./style/record-badge.scss"

app.apply_css(style)

// Red with a blinking dot while screen-gif.sh is recording, orange while paused, gone otherwise; click for the panel
export default function RecordBadge() {
  const isFocused = MonitorFocusContext.use()
  const [shown, setShown] = createState(region.peek() !== null)
  let popover: Gtk.Popover

  // The panel closes before its button goes, or it would never report being closed
  onCleanup(
    region.subscribe(() => {
      const recording = region.peek() !== null
      if (!recording && popover.visible) popover.popdown()
      setShown(recording)
    }),
  )

  const closeThen = (action: () => void) => (dismiss(popover), action())

  return (
    <menubutton
      $={clickableBorder}
      visible={shown}
      cursor={pointer}
      cssClasses={createComputed(() => ["record-badge", "component", ...(isFocused() ? ["focused"] : []), ...(paused() ? ["paused"] : [])])}
    >
      <box spacing={10}>
        <box cssClasses={["record-dot"]} valign={Gtk.Align.CENTER} visible={paused((p) => !p)} />
        <label cssClasses={["pause-icon"]} label={"\u{f04c}"} visible={paused} />
        <label cssClasses={["text"]} label={paused((p) => (p ? "Paused" : "Recording"))} />
        <DotDivider />
        <label cssClasses={["text", "time"]} label={elapsed} />
      </box>
      <popover
        hasArrow={false}
        $={(self) => {
          popover = self
          trackFullRedraw(self)
          closeOnFocusLoss(self)
          closeOnMarginClick(self)
          slideOnClose(self)
          self.connect("closed", () => {
            const button = self.get_parent()
            if (button) clearHover(button)
          })
        }}
      >
        <RecordPanel closeThen={closeThen} />
      </popover>
    </menubutton>
  )
}
