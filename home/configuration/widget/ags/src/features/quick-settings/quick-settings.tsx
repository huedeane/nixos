// Libraries
import { onCleanup } from "ags"
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { STEP } from "@lib/step"
import { alignToScreenRight, clearHover, pointer, sleep } from "@lib/utils"
import { dimAround } from "@shared/component/popup-dim/popup-dim"
import {
  clickableBorder, closeOnFocusLoss, closeOnMarginClick, dismiss, slideOnClose, trackFullRedraw,
} from "@shared/service/popover"
import { changeVolume } from "./service/audio"
import { QuickSettingsPanel } from "./quick-settings-panel"

// Styles
import style from "./style/quick-settings.scss"

app.apply_css(style)

// One popover per bar; `ags request quick-settings` toggles the focused monitor's
const panels: { popover: Gtk.Popover; focused: Accessor<boolean> }[] = []

export const toggleQuickSettings = () => {
  const panel = panels.find((p) => p.focused.peek()) ?? panels[0]
  if (!panel) return "no quick settings panel"
  if (panel.popover.visible) dismiss(panel.popover)
  else panel.popover.popup()
  return "ok"
}

const ICON_NIXOS = "\uf313"
// Long enough for the panel and the dim behind it to leave the screen before a screenshot
const CLEAR_MS = 150

export default function QuickSettings() {
  const isFocused = MonitorFocusContext.use()
  let popover: Gtk.Popover
  let afterClose: (() => void) | null = null

  const closeThen = (action: () => void) => {
    afterClose = action
    dismiss(popover)
  }

  return (
    <menubutton
      $={clickableBorder}
      cursor={pointer}
      cssClasses={isFocused((f) => ["quick-settings", "component", ...(f ? ["focused"] : [])])}
    >
      {/* Scrolling over it steps the volume by 2% (up raises it) */}
      <Gtk.EventControllerScroll
        flags={Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE}
        onScroll={(_, __, dy) => {
          if (popover.visible) return false
          changeVolume("output", dy < 0 ? STEP : -STEP)
          return true
        }}
      />
      <label label={ICON_NIXOS} />
      <popover
        hasArrow={false}
        $={(self) => {
          popover = self
          const entry = { popover: self, focused: isFocused }
          panels.push(entry)
          onCleanup(() => panels.splice(panels.indexOf(entry), 1))
          trackFullRedraw(self)
          dimAround(self)
          closeOnFocusLoss(self)
          closeOnMarginClick(self)
          slideOnClose(self)
          alignToScreenRight(self)
          self.connect("show", () => {
            afterClose = null
            self.get_parent()?.add_css_class("open")
          })
          self.connect("closed", () => {
            const button = self.get_parent()
            button?.remove_css_class("open")
            if (button) clearHover(button)
            const action = afterClose
            afterClose = null
            if (action) sleep(CLEAR_MS).then(action)
          })
        }}
      >
        <QuickSettingsPanel closeThen={closeThen} />
      </popover>
    </menubutton>
  )
}
