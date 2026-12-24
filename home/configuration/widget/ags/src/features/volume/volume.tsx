// Libraries
import { createComputed } from "ags"
import { Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { STEP } from "@lib/step"
import { MonitorFocusContext } from "@lib/context"
import { speakerState } from "./service/volume"
import { pointer } from "@lib/utils"

// Styles
import style from "./style/volume.scss"

app.apply_css(style)

// lockScreen: no spacing of its own, the lock screen spaces the icon
export default function Volume({ lockScreen = false }: { lockScreen?: boolean } = {}) {
  const { volume, muted, toggleMute, changeVolume } = speakerState()
  // Material Design speakers, the same icon set as the mic's, so the two read the same size
  const volumeLabel = createComputed([muted, volume], (m, v) => {
    if (m || v === 0) return "\u{f075f}"
    const p = Math.round(v * 100)
    if (p <= 20) return "\u{f057f}"
    if (p <= 50) return "\u{f0580}"
    return "\u{f057e}"
  })
  const isFocused = MonitorFocusContext.use()

  return (
    <button
      cursor={pointer}
      cssClasses={isFocused((f) =>
        f ? ["volume", "component", "focused"] : ["volume", "component"],
      )}
      onClicked={toggleMute}
    >
      {/* Scrolling over it steps the volume by 2% (up raises it) */}
      <Gtk.EventControllerScroll
        flags={Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE}
        onScroll={(_, __, dy) => {
          changeVolume(dy < 0 ? STEP : -STEP)
          return true
        }}
      />
      {/* No spacing on the lock screen, which spaces the icon itself (lock-screen.scss) */}
      <box spacing={lockScreen ? 0 : 15}>
        <label cssClasses={["icon"]} label={volumeLabel} />
        <label cssClasses={["text"]} label={volume((v) => `${Math.round(v * 100)}%`)} />
      </box>
    </button>
  )
}
