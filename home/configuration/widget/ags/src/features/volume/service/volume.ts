// Libraries
import { createBinding } from "ags"
import AstalWp from "gi://AstalWp"

// The default speaker's volume (0-1) and mute, and a mute toggle
export const speakerState = () => {
  const speaker = AstalWp.get_default()!.defaultSpeaker
  return {
    volume: createBinding(speaker, "volume"),
    muted: createBinding(speaker, "mute"),
    toggleMute: () => (speaker.mute = !speaker.mute),
  }
}
