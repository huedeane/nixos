// Libraries
import { createComputed, onCleanup } from "ags"
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { alignToScreenRight, clearHover, pointer } from "@lib/utils"
import { dimAround } from "@shared/component/popup-dim/popup-dim"
import {
  clickableBorder, closeOnFocusLoss, closeOnMarginClick, dismiss, slideOnClose, trackFullRedraw,
} from "@shared/service/popover"
import { exitNode, pinging, pings, running } from "./service/tailscale"
import { pingClass, TailscalePanel } from "./tailscale-panel"
import DotDivider from "@shared/component/dot-divider/dot-divider"

// Styles
import style from "./style/tailscale.scss"

app.apply_css(style)

// One popover per bar; `ags request tailscale` toggles the focused monitor's
const panels: { popover: Gtk.Popover; focused: Accessor<boolean> }[] = []

export const toggleTailscale = () => {
  const panel = panels.find((p) => p.focused.peek()) ?? panels[0]
  if (!panel) return "no tailscale panel"
  if (panel.popover.visible) dismiss(panel.popover)
  else panel.popover.popup()
  return "ok"
}

// Tailscale's logo: a 3×3 grid of dots, the middle row and the bottom middle lit, the rest faint
const LOGO_LIT = [false, false, false, true, true, true, false, true, false]
const LOGO_FAINT = 0.35
const LOGO_PX = 18
const DOT_RATIO = 0.36

// Drawn in the CSS colour (off, on, open), so it redraws whenever the pill's classes or hover change
function Logo({ pill }: { pill: () => Gtk.Widget | null }) {
  return (
    <Gtk.DrawingArea
      cssClasses={["icon"]}
      contentWidth={LOGO_PX}
      contentHeight={LOGO_PX}
      valign={Gtk.Align.CENTER}
      $={(self) => {
        self.set_draw_func((area, cr, width, height) => {
          const color = area.get_color()
          const step = Math.min(width, height) / 3
          const left = (width - step * 3) / 2
          const top = (height - step * 3) / 2
          LOGO_LIT.forEach((lit, i) => {
            cr.setSourceRGBA(color.red, color.green, color.blue, color.alpha * (lit ? 1 : LOGO_FAINT))
            cr.arc(left + step * ((i % 3) + 0.5), top + step * (Math.floor(i / 3) + 0.5), step * DOT_RATIO, 0, 2 * Math.PI)
            cr.fill()
          })
        })
        self.connect("map", () => {
          const button = pill()
          button?.connect("notify::css-classes", () => self.queue_draw())
          button?.connect("state-flags-changed", () => self.queue_draw())
        })
      }}
    />
  )
}

// Dim grey while off, green while on; with an exit node it grows to show where traffic leaves from
export default function Tailscale() {
  const isFocused = MonitorFocusContext.use()
  let pill: Gtk.Widget | null = null
  const ms = createComputed(() => {
    const node = exitNode()
    return node ? pings().get(node.key) : undefined
  })
  const measuring = createComputed(() => pinging().has(exitNode()?.key ?? ""))

  return (
    <menubutton
      $={(self) => {
        pill = self
        clickableBorder(self)
      }}
      cursor={pointer}
      cssClasses={createComputed(() => [
        "tailscale",
        "component",
        running() ? "on" : "off",
        ...(isFocused() ? ["focused"] : []),
      ])}
    >
      <box spacing={10}>
        <Logo pill={() => pill} />
        <box spacing={10} visible={exitNode((n) => n !== null)}>
          <DotDivider />
          <label cssClasses={["text"]} label={exitNode((n) => n?.city.split(",")[0] ?? "")} />
          <DotDivider />
          <label
            cssClasses={createComputed(() => ["text", "ping", pingClass(ms()), ...(measuring() ? ["pending"] : [])])}
            label={ms((m) => (m == null ? "…" : `${m}ms`))}
          />
        </box>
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
          alignToScreenRight(self)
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
        <TailscalePanel />
      </popover>
    </menubutton>
  )
}
