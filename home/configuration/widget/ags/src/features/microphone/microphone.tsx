// Libraries
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { pointer } from "@lib/utils"
import { allMuted, volume, muteAllInputs } from "./service/microphone"

// Styles
import style from "./style/microphone.scss"

app.apply_css(style)

// lockScreen: no spacing of its own, the lock screen spaces the icon
export default function Microphone({ lockScreen = false }: { lockScreen?: boolean } = {}) {
  const isFocused = MonitorFocusContext.use()

  return (
    <button
      cursor={pointer}
      cssClasses={isFocused((f) =>
        f
          ? ["microphone", "component", "focused"]
          : ["microphone", "component"],
      )}
      onClicked={() => muteAllInputs(!allMuted.peek())}
    >
      {/* No spacing on the lock screen, which spaces the icon itself (lock-screen.scss) */}
      <box spacing={lockScreen ? 0 : 10}>
        <label cssClasses={["icon"]} label={allMuted((m) => (m ? "󰍭" : "󰍬"))} />
        <label
          cssClasses={["percentage", "text"]}
          label={volume((v) => `${Math.round(v * 100)}%`)}
        />
      </box>
    </button>
  )
}
