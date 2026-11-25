// Libraries
import { createState } from "ags"
import GLib from "gi://GLib"

// Only fade once per Hyprland session, not on every ags restart
const flag = `${GLib.get_user_runtime_dir()}/ags-startup-fade-${GLib.getenv("HYPRLAND_INSTANCE_SIGNATURE") ?? ""}`
export const shouldFade = !GLib.file_test(flag, GLib.FileTest.EXISTS)
if (shouldFade) GLib.file_set_contents(flag, "")

// True once the startup fade has finished (straight away when there is none); the bar falls in then
export const [revealed, setRevealed] = createState(!shouldFade)
