// Libraries
import { execAsync } from "ags/process"
import GLib from "gi://GLib"

// Project
import { sleep } from "@lib/utils"

const WALLPAPER_TIMEOUT_MS = 5000

export const startWallpaper = () => execAsync("systemctl --user start hyprpaper.service").catch(console.error)

// Resolves once hyprpaper shows a wallpaper, or after WALLPAPER_TIMEOUT_MS
export const waitForWallpaper = async () => {
  const deadline = Date.now() + WALLPAPER_TIMEOUT_MS
  while (Date.now() < deadline) {
    const active = await execAsync("hyprctl hyprpaper listactive").catch(() => "")
    if (active.includes("/")) return
    await sleep(50)
  }
}

// Apps launched from ags inherit its env, which still has the blank startup cursor theme
export const showStartupCursor = () => {
  for (const name of ["XCURSOR_THEME", "HYPRCURSOR_THEME"]) {
    const theme = GLib.getenv(`STARTUP_${name}`)
    if (theme) GLib.setenv(name, theme, true)
  }
  return execAsync(["hyprctl", "eval", "show_startup_cursor()"]).catch(console.error)
}

export const hideCursor = () =>
  execAsync(["hyprctl", "eval", "hl.config({ cursor = { invisible = true } })"]).catch(console.error)

// Exits Hyprland while the overlay is still up; `uwsm stop` would kill ags (and the black) first,
// flashing the wallpaper until the compositor went down. uwsm tears down the rest after the exit
export const endSession = () =>
  execAsync(["hyprctl", "dispatch", "hl.dsp.exit()"]).catch(() => execAsync("uwsm stop").catch(console.error))
