// Libraries
import { createBinding, createState } from "ags"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import AstalMpris from "gi://AstalMpris"

// Project
import { colored } from "@lib/utils"
import { palette } from "@lib/palette"

const AstalCava: any = await import("gi://AstalCava")
  .then((m) => m.default)
  .catch(() => null)

const DIM = palette.overlay1
const TEXT = palette.text
const YELLOW = palette.yellow

const mpris = AstalMpris.get_default()

const isMpd = (p: AstalMpris.Player) =>
  p.busName.startsWith("org.mpris.MediaPlayer2.mpd")

// MPD's MPRIS player, or null while MPD isn't running
export const mpdPlayer = () => createBinding(mpris, "players")((ps) => ps.find(isMpd) ?? null)

// A player's track and playback state, and its controls
export const playerState = (player: AstalMpris.Player) => {
  const status = createBinding(player, "playbackStatus")
  return {
    title: createBinding(player, "title"),
    album: createBinding(player, "album"),
    position: createBinding(player, "position"),
    length: createBinding(player, "length"),
    status,
    playing: status((s) => s === AstalMpris.PlaybackStatus.PLAYING),
    previous: () => player.previous(),
    playPause: () => player.play_pause(),
    next: () => player.next(),
  }
}

// Whether rmpc's queue is empty (false when rmpc can't be asked)
export const isQueueEmpty = () =>
  execAsync(["rmpc", "status"])
    .then((out) => JSON.parse(out).song == null)
    .catch(() => false)

// Visualizers that want levels right now; cava only captures audio while there is one
const cavaUsers = new Set<symbol>()

// Cava's audio levels, `bars` of them (0-1 each); null when AstalCava isn't installed
export const cavaLevels = (bars: number) => {
  const cava = AstalCava?.get_default() ?? null
  if (!cava) return null
  cava.bars = bars
  const user = Symbol()
  const setActive = (on: boolean) => {
    if (on) cavaUsers.add(user)
    else cavaUsers.delete(user)
    const active = cavaUsers.size > 0
    if (cava.active !== active) cava.active = active
  }
  setActive(false)
  return {
    setActive,
    values: (): number[] => cava.values,
    onChange: (callback: () => void) => {
      const id = cava.connect("notify::values", callback)
      return () => cava.disconnect(id)
    },
  }
}

// Songs rated below this are skipped automatically; the cap stops a queue of
// only skippable songs from looping forever
const SKIP_BELOW = 3
const MAX_SKIPS = 25

// Right-click the music widget to turn skipping off/on. The flag file is shared with
// rmpc's song-change.sh so low-rated songs count as played while skipping is off
const SKIP_OFF_FILE = `${GLib.get_user_state_dir()}/ags/skip-low-rated-off`
const [skipping, setSkipping] = createState(!GLib.file_test(SKIP_OFF_FILE, GLib.FileTest.EXISTS))

export { skipping }

export const toggleSkipping = () => {
  const on = !skipping.get()
  if (on) GLib.unlink(SKIP_OFF_FILE)
  else {
    GLib.mkdir_with_parents(GLib.path_get_dirname(SKIP_OFF_FILE), 0o755)
    GLib.file_set_contents(SKIP_OFF_FILE, "")
  }
  setSkipping(on)
  execAsync([
    "notify-send",
    "-a",
    "rmpc",
    "-h",
    "string:x-dunst-stack-tag:rmpc-skip",
    "-u",
    "low",
    "Auto-skip",
    on ? `Skipping songs rated below ${SKIP_BELOW}★` : "Playing every song",
  ]).catch(console.error)
}

const currentRating = () =>
  execAsync(["rmpc", "song"])
    .then((out) => JSON.parse(out).file as string)
    .then((file) => execAsync(["rmpc", "sticker", "get", file, "rating"]))
    .then((out) => JSON.parse(out).value as string)
    .catch(() => null)

function notifySongChanges() {
  let last: string | null = null
  let skips = 0
  const watched = new Map<AstalMpris.Player, number[]>()

  const notify = (p: AstalMpris.Player, skipped: boolean) => {
    const extra = p.album || p.artist
    const label = skipped ? "Skipped" : "Now Playing"
    const body = [
      colored(label, skipped ? DIM : YELLOW),
      colored("⋮", DIM),
      skipped ? colored(p.title, DIM) : `<b>${colored(p.title, TEXT)}</b>`,
      ...(extra ? [colored("-", DIM), colored(extra, DIM)] : []),
    ].join(" ")
    execAsync([
      "notify-send",
      "-a",
      "rmpc",
      "-h",
      "string:x-dunst-stack-tag:rmpc",
      ...(skipped ? ["-u", "low"] : []),
      label,
      body,
    ]).catch(console.error)
  }

  const check = (p: AstalMpris.Player) => {
    const key = `${p.title}\n${p.artist}\n${p.album}`
    if (last === null) return void (last = key)
    if (!p.title || key === last) return
    if (p.playbackStatus !== AstalMpris.PlaybackStatus.PLAYING) return
    last = key
    currentRating().then((rating) => {
      if (key !== last) return
      const skip = skipping.get() && rating !== null && Number(rating) < SKIP_BELOW && skips < MAX_SKIPS
      skips = skip ? skips + 1 : 0
      notify(p, skip)
      if (skip) execAsync(["rmpc", "next"]).catch(console.error)
    })
  }

  const watch = () => {
    for (const [p, ids] of watched) ids.forEach((id) => p.disconnect(id))
    watched.clear()
    for (const p of mpris.players.filter(isMpd)) {
      watched.set(p, [
        p.connect("notify::title", () => check(p)),
        p.connect("notify::playback-status", () => check(p)),
      ])
      check(p)
    }
  }
  mpris.connect("notify::players", watch)
  watch()
}
notifySongChanges()

// Opens rmpc in a floating kitty, or closes it if it's already open
export const toggleRmpc = () =>
  execAsync([
    "hyprctl",
    "dispatch",
    `function()
      local rmpc = hl.get_windows({ class = "tui-rmpc" })[1]
      if rmpc then
        hl.dispatch(hl.dsp.window.close({ window = "address:" .. tostring(rmpc.address) }))
      else
        hl.dispatch(hl.dsp.exec_cmd("kitty --class tui-rmpc -o confirm_os_window_close=0 rmpc"))
      end
    end`,
  ]).catch(console.error)
