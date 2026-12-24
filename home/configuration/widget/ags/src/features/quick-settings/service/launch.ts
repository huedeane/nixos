// Libraries
import { execAsync } from "ags/process"

// Placeholders until there are settings panels
const notImplemented = (title: string) => () =>
  execAsync(["notify-send", "-a", "quick-settings", "-h", "string:x-dunst-stack-tag:quick-settings", title, "Not implemented yet"]).catch(console.error)

export const openNetworkSettings = notImplemented("Network Settings")
export const openBluetoothSettings = notImplemented("Bluetooth Settings")
export const openSettings = notImplemented("Settings")
