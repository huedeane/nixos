// Libraries
import { createComputed, createState, onCleanup } from "ags"
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { palette } from "@lib/palette"
import { centerOnScreen, clearHover, colored, pointer } from "@lib/utils"
import { dimAround } from "@shared/component/popup-dim/popup-dim"
import {
  clickableBorder, closeOnFocusLoss, closeOnMarginClick, dismiss, slideOnClose, trackFullRedraw,
} from "@shared/service/popover"
import { refresh, reset } from "./service/calendar-panel"
import { clockDate, clockTime } from "./service/datetime"
import CalendarPanel from "./calendar-panel"

// Styles
import style from "./style/datetime.scss"

app.apply_css(style)

const DIVIDER_DOTS = 3

// One calendar popover per bar; `ags request calendar` toggles the focused monitor's
const panels: { popover: Gtk.Popover; focused: Accessor<boolean> }[] = []

export const toggleCalendar = () => {
  const panel = panels.find((p) => p.focused.get()) ?? panels[0]
  if (!panel) return "no calendar panel"
  if (panel.popover.visible) dismiss(panel.popover)
  else panel.popover.popup()
  return "ok"
}

export default function DateTime() {
  const time = clockTime()
  const date = clockDate()
  const isFocused = MonitorFocusContext.use()
  const [open, setOpen] = createState(false)

  return (
    <menubutton
      $={clickableBorder}
      cursor={pointer}
      cssClasses={isFocused((f) =>
        f ? ["datetime", "component", "focused"] : ["datetime", "component"],
      )}
    >
      <box spacing={12}>
        <label cssClasses={["date", "text"]} label={date} />
        <box cssClasses={["divider"]} orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} spacing={4}>
          {Array.from({ length: DIVIDER_DOTS }, () => (
            <box cssClasses={["dot"]} />
          ))}
        </box>
        <label cssClasses={["time", "text"]} useMarkup label={createComputed(() => colored(time(), open() ? palette.mantle : palette.yellow))} />
      </box>
      <popover
        hasArrow={false}
        $={(self) => {
          const entry = { popover: self, focused: isFocused }
          panels.push(entry)
          onCleanup(() => panels.splice(panels.indexOf(entry), 1))
          trackFullRedraw(self)
          dimAround(self)
          closeOnFocusLoss(self)
          closeOnMarginClick(self)
          slideOnClose(self)
          self.connect("show", () => {
            reset()
            refresh()
            centerOnScreen(self)
            setOpen(true)
            self.get_parent()?.add_css_class("open")
          })
          self.connect("closed", () => {
            setOpen(false)
            const button = self.get_parent()
            button?.remove_css_class("open")
            if (button) clearHover(button)
          })
        }}
      >
        <CalendarPanel />
      </popover>
    </menubutton>
  )
}
