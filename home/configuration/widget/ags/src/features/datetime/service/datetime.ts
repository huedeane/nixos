// Libraries
import { createPoll } from "ags/time"
import GLib from "gi://GLib"

// The local time in strftime-style `format`, read in-process instead of spawning `date`
const now = (format: string) => GLib.DateTime.new_now_local().format(format) ?? ""

// "03:04:05 PM", every second
export const clockTime = () => createPoll(now("%I:%M:%S %p"), 1000, () => now("%I:%M:%S %p"))
// "November 30 2026", every minute
export const clockDate = () => createPoll(now("%B %d %Y"), 60_000, () => now("%B %d %Y"))
