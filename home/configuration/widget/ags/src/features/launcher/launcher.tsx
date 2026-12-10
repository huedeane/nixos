// Libraries
import { onCleanup } from "ags"
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { centerOnScreen, clearHover, pointer } from "@lib/utils"
import { clickableBorder, closeOnFocusLoss, closeOnMarginClick, trackFullRedraw } from "@shared/service/popover"
import { LauncherPanel } from "./launcher-panel"
import { dimAround } from "@shared/component/popup-dim/popup-dim"

// Styles
import style from "./style/launcher.scss"

app.apply_css(style)

const ICON_APPS = "\u{f003b}"

// One launcher popover per bar; `ags request launcher` toggles the one on the focused monitor
const launchers: { popover: Gtk.Popover; focused: Accessor<boolean> }[] = []

export const toggleLauncher = () => {
  const launcher = launchers.find((l) => l.focused.get()) ?? launchers[0]
  if (!launcher) return "no launcher"
  if (launcher.popover.visible) launcher.popover.popdown()
  else launcher.popover.popup()
  return "ok"
}

export default function Launcher() {
  const isFocused = MonitorFocusContext.use()

  return (
    <menubutton
      $={clickableBorder}
      cursor={pointer}
      cssClasses={isFocused((f) => ["launcher", "component", ...(f ? ["focused"] : [])])}
    >
      <label label={ICON_APPS} />
      <popover
        hasArrow={false}
        $={(self) => {
          const entry = { popover: self, focused: isFocused }
          launchers.push(entry)
          onCleanup(() => launchers.splice(launchers.indexOf(entry), 1))
          trackFullRedraw(self)
          dimAround(self)
          closeOnFocusLoss(self)
          closeOnMarginClick(self)
          self.connect("show", () => {
            centerOnScreen(self)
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
        <LauncherPanel />
      </popover>
    </menubutton>
  )
}
