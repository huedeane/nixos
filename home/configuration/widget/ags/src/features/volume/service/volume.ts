// Libraries
import { createBinding } from "ags"
import AstalWp from "gi://AstalWp"

// Project
import { toStep } from "@lib/step"

// The default speaker's volume (0-1) and mute, a mute toggle, and a step change kept within 0-100%
export const speakerState = () => {
  const speaker = AstalWp.get_default()!.defaultSpeaker
  return {
    volume: createBinding(speaker, "volume"),
    muted: createBinding(speaker, "mute"),
    toggleMute: () => (speaker.mute = !speaker.mute),
    changeVolume: (delta: number) => (speaker.volume = toStep(speaker.volume + delta)),
  }
}
