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

// Steps the default microphone's volume, kept within 0-100%
function changeMicVolume(delta: number) {
  const mic = audio.defaultMicrophone
  if (mic) mic.volume = Math.min(1, Math.max(0, mic.volume + delta))
}

export { allMuted, volume, muteAllInputs, changeMicVolume }
