// Libraries
import { createBinding } from "ags"
import type { Accessor } from "ags"
import AstalWp from "gi://AstalWp"

// Project
import { toStep } from "@lib/step"

export type Kind = "output" | "input"

const audio = AstalWp.get_default()!.audio

// The default speaker and microphone; Astal keeps each object and points it at whichever device is the default
const defaults = { output: audio.defaultSpeaker, input: audio.defaultMicrophone }

const devicesOf = (kind: Kind) => (kind === "output" ? audio.get_speakers() : audio.get_microphones()) ?? []

export const level = (kind: Kind) => ({
  volume: createBinding(defaults[kind], "volume"),
  muted: createBinding(defaults[kind], "mute"),
})

// Muting the input mutes every microphone, not only the default one
export const setMuted = (kind: Kind, muted: boolean) => {
  defaults[kind].set_mute(muted)
  if (kind === "input") devicesOf(kind).forEach((device) => device.set_mute(muted))
}

export const toggleMuted = (kind: Kind) => setMuted(kind, !defaults[kind].get_mute())

// Changing the volume of something muted unmutes it
export const setVolume = (kind: Kind, volume: number) => {
  if (defaults[kind].get_mute()) setMuted(kind, false)
  defaults[kind].set_volume(toStep(volume))
}

export const changeVolume = (kind: Kind, delta: number) => setVolume(kind, defaults[kind].get_volume() + delta)

export const devices: Record<Kind, Accessor<AstalWp.Endpoint[]>> = {
  output: createBinding(audio, "speakers").as((list) => list ?? []),
  input: createBinding(audio, "microphones").as((list) => list ?? []),
}

export const useDevice = (device: AstalWp.Endpoint) => device.set_is_default(true)

export type Port = "Bluetooth" | "USB" | "HDMI" | "Built-in"

// How a device is attached, from its PipeWire node name (alsa_output.usb-…, bluez_output.…)
export const portOf = (device: AstalWp.Endpoint): Port => {
  const name = (device.get_pw_property("node.name") ?? "").toLowerCase()
  if (name.startsWith("bluez")) return "Bluetooth"
  if (name.includes("hdmi") || name.includes("displayport")) return "HDMI"
  if (name.includes("usb-")) return "USB"
  return "Built-in"
}
