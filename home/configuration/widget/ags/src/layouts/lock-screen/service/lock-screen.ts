// Libraries
import { execAsync } from "ags/process"
import AstalAuth from "gi://AstalAuth"
import AstalMpris from "gi://AstalMpris"
import GLib from "gi://GLib"

// Same picture as the desktop, from hyprpaper's config; the repo's copy if that can't be read
export const wallpaper = () => {
  try {
    const [, bytes] = GLib.file_get_contents(`${GLib.get_user_config_dir()}/hypr/hyprpaper.conf`)
    const path = new TextDecoder().decode(bytes).match(/^\s*path\s*=\s*(\S+)/m)?.[1]
    if (path) return path
  } catch {}
  return `${SRC}/../../../../../resources/wallpaper.png`
}

export const userName = () => GLib.get_user_name()

// Checks the password with PAM's astal-auth service (security.pam.services in the host configs);
// rejects on a wrong one
export const authenticate = (password: string) =>
  new Promise<void>((resolve, reject) =>
    AstalAuth.Pam.authenticate(password, (_, res) => {
      try {
        AstalAuth.Pam.authenticate_finish(res)
        resolve()
      } catch (e) {
        reject(e)
      }
    }),
  )

// Exits Hyprland before rebooting, outside ags's scope; a plain `systemctl reboot` stops ags
// first, flashing Hyprland's "lockscreen app died" screen until the compositor went down
export const shutdown = (action: "reboot" | "poweroff") =>
  execAsync([
    "systemd-run", "--user", "--collect", "--quiet", "sh", "-c",
    `hyprctl dispatch 'hl.dsp.exit()'; systemctl ${action}`,
  ]).catch(console.error)

// Pauses every player that's playing
export const pausePlayers = () => {
  for (const player of AstalMpris.get_default().players)
    if (player.playbackStatus === AstalMpris.PlaybackStatus.PLAYING) player.pause()
}
