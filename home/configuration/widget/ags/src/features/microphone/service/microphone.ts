// Libraries
import { createState, createBinding } from "ags"
import AstalWp from "gi://AstalWp"

const audio = AstalWp.get_default()!.audio

const [allMuted, setAllMuted] = createState(false)
const volume = createBinding(audio, "defaultMicrophone", "volume")

// Mutes or unmutes every microphone and recording stream at once
function muteAllInputs(state: boolean) {
  for (const m of audio.get_microphones() ?? []) m.set_mute(state)
  for (const r of audio.get_recorders() ?? []) r.set_mute(state)
  setAllMuted(state)
}

export { allMuted, volume, muteAllInputs }
