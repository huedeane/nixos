// Libraries
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import type cairo from "cairo"

const SIZE_PX = 16
const RADIUS = 5
const HEAD = 2.5
// The circle's gap, clockwise from 3 o'clock
const FROM = Math.PI / 5
const TO = (11 * Math.PI) / 6
const TURN_S = 1

const drawRefresh = (cr: cairo.Context, angle: number) => {
  cr.rotate(angle)
  cr.setLineWidth(1.5)
  cr.arc(0, 0, RADIUS, FROM, TO)
  cr.stroke()
  // Arrow head on the end, pointing along the circle
  cr.rotate(TO)
  cr.moveTo(RADIUS - HEAD, -0.5)
  cr.lineTo(RADIUS + HEAD, -0.5)
  cr.lineTo(RADIUS, HEAD + 0.5)
  cr.closePath()
  cr.fill()
}

// Drawn, as a turning font glyph would wobble around its own centre
export default function RefreshIcon({ busy }: { busy: Accessor<boolean> }) {
  return (
    <Gtk.DrawingArea
      contentWidth={SIZE_PX}
      contentHeight={SIZE_PX}
      halign={Gtk.Align.CENTER}
      valign={Gtk.Align.CENTER}
      $={(self) => {
        let angle = 0
        let turning = false
        self.set_draw_func((area, cr, width, height) => {
          const { red, green, blue, alpha } = area.get_color()
          cr.setSourceRGBA(red, green, blue, alpha)
          cr.translate(width / 2, height / 2)
          drawRefresh(cr as unknown as cairo.Context, angle)
        })
        const turn = () => {
          if (turning || !busy.peek()) return
          turning = true
          let start = 0
          self.add_tick_callback((_, clock) => {
            start ||= clock.get_frame_time()
            const turns = (clock.get_frame_time() - start) / 1e6 / TURN_S
            // Ends on a whole turn, so it never jumps back
            const last = !busy.peek() && turns >= 1 && turns % 1 < 0.05
            angle = last ? 0 : (turns % 1) * 2 * Math.PI
            self.queue_draw()
            if (!last) return GLib.SOURCE_CONTINUE
            turning = false
            return GLib.SOURCE_REMOVE
          })
        }
        busy.subscribe(turn)
        turn()
      }}
    />
  )
}
