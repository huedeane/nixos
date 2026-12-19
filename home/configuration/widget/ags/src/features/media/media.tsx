// Libraries
import { createComputed, createState, onCleanup, With } from "ags"
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import { createPoll } from "ags/time"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import app from "ags/gtk4/app"
import type AstalMpris from "gi://AstalMpris"

// Project
import { MonitorFocusContext } from "@lib/context"
import { colored, pointer } from "@lib/utils"
import { cavaLevels, isQueueEmpty, mpdPlayer, playerState, skipping, toggleRmpc, toggleSkipping } from "./service/media"
import { palette } from "@lib/palette"

// Styles
import style from "./style/media.scss"

app.apply_css(style)

const ICON_PLAY = "\u{f04b}"
const ICON_PAUSE = "\u{f04c}"
const ICON_PREV = "\u{f04ae}"
const ICON_NEXT = "\u{f04ad}"
const ICON_MUSIC = "\u{f001}"

const HOVER_ICON = palette.mantle
const DIM = palette.overlay1

const MAX_TEXT = 26
const MARQUEE_GAP = "   ·   "
const MARQUEE_STEP_MS = 90
const MARQUEE_PAUSE_MS = 5000
const MARQUEE_PAUSE_STEPS = Math.round(MARQUEE_PAUSE_MS / MARQUEE_STEP_MS)

type Part = { text: string; dim?: boolean }

const marquee = (parts: Part[], tick: number) => {
  const chars = parts.flatMap((p) => [...p.text].map((c) => ({ c, dim: p.dim })))
  let view = chars
  if (chars.length > MAX_TEXT) {
    const loop = [...chars, ...[...MARQUEE_GAP].map((c) => ({ c, dim: true }))]
    const steps = tick % (loop.length + MARQUEE_PAUSE_STEPS)
    const o = Math.max(0, steps - MARQUEE_PAUSE_STEPS)
    view = [...loop, ...loop].slice(o, o + MAX_TEXT)
  }

  let out = ""
  for (let i = 0; i < view.length; ) {
    let j = i
    while (j < view.length && view[j].dim === view[i].dim) j++
    const run = view.slice(i, j).map((v) => v.c).join("")
    out += view[i].dim ? colored(run, DIM) : GLib.markup_escape_text(run, -1)
    i = j
  }
  return out
}

const DIVIDER_DOTS = 3
const DIVIDER_GAP = 4

const ICON_SKIP_OFF = "\u{f517}"

// Sizes at the bar scale ($bar-scale in _variables.scss)
const CAVA_BARS = 5
const CAVA_BAR_WIDTH = 4
const CAVA_GAP = 2
const CAVA_HEIGHT = 18

function Divider() {
  return (
    <box
      cssClasses={["divider"]}
      orientation={Gtk.Orientation.VERTICAL}
      valign={Gtk.Align.CENTER}
      spacing={DIVIDER_GAP}
    >
      {Array.from({ length: DIVIDER_DOTS }, () => (
        <box cssClasses={["dot"]} />
      ))}
    </box>
  )
}

function ControlButton({
  icon,
  onClicked,
}: {
  icon: string | Accessor<string>
  onClicked: () => void
}) {
  const [hovered, setHovered] = createState(false)
  const glyph = typeof icon === "string" ? () => icon : icon
  const label = createComputed(() =>
    hovered()
      ? `<span foreground="${HOVER_ICON}">${glyph()}</span>`
      : glyph(),
  )

  return (
    <button cursor={pointer} valign={Gtk.Align.CENTER} onClicked={onClicked}>
      <Gtk.EventControllerMotion
        onEnter={() => setHovered(true)}
        onLeave={() => setHovered(false)}
      />
      <box cssClasses={["icon-bg"]}>
        <label hexpand useMarkup label={label} />
      </box>
    </button>
  )
}

function CavaBar({
  index,
  values,
}: {
  index: number
  values: () => number[]
}) {
  return (
    <drawingarea
      cssClasses={["bar", `bar-${index}`]}
      widthRequest={CAVA_BAR_WIDTH}
      heightRequest={CAVA_HEIGHT}
      $={(self) =>
        self.set_draw_func((area, cr, w, h) => {
          const c = area.get_color()
          cr.setSourceRGBA(c.red, c.green, c.blue, c.alpha)
          const v = Math.min(Math.max(values()[index] ?? 0, 0), 1)
          const bh = Math.max(w, v * h)
          cr.rectangle(0, h - bh, w, bh)
          cr.fill()
          cr.$dispose()
        })
      }
    />
  )
}

function Cava({ playing }: { playing: Accessor<boolean> }) {
  const cava = cavaLevels(CAVA_BARS)

  const values = (): number[] => (cava && playing.get() ? cava.values() : [])

  return (
    <box
      cssClasses={["cava"]}
      valign={Gtk.Align.CENTER}
      spacing={CAVA_GAP}
      $={(self) => {
        const redraw = () => {
          for (let bar = self.get_first_child(); bar; bar = bar.get_next_sibling())
            bar.queue_draw()
        }
        const update = () => {
          cava?.setActive(playing.get())
          redraw()
        }
        const unsub = playing.subscribe(update)
        const off = cava?.onChange(redraw)
        update()
        onCleanup(() => {
          unsub()
          off?.()
          cava?.setActive(false)
        })
      }}
    >
      {Array.from({ length: CAVA_BARS }, (_, i) => (
        <CavaBar index={i} values={values} />
      ))}
    </box>
  )
}

function Pill({
  player,
  isFocused,
}: {
  player: AstalMpris.Player
  isFocused: Accessor<boolean>
}) {
  const [hovered, setHovered] = createState(false)

  const { title, album, position, length, playing, previous, playPause, next } = playerState(player)
  const tick = createPoll(0, MARQUEE_STEP_MS, (t) => t + 1)
  let start = 0
  let shown = ""
  const frame = createComputed(() => {
    const t = title() || "Unknown"
    const a = album()
    if (t + a !== shown) {
      shown = t + a
      start = tick.get()
    }
    const parts: Part[] = a ? [{ text: t }, { text: ` - ${a}`, dim: true }] : [{ text: t }]
    return marquee(parts, tick() - start)
  })
  // Computeds notify on every tick; a state only does when the text really changes
  const [text, setText] = createState(frame.peek())
  onCleanup(frame.subscribe(() => setText(frame.peek())))
  let flip = false
  const titleClasses = text(() => {
    flip = !flip
    return ["title", flip ? "repaint-a" : "repaint-b"]
  })
  const scrolling = createComputed(() => {
    const a = album()
    return [...(title() || "Unknown"), ...(a ? ` - ${a}` : "")].length > MAX_TEXT
  })
  const progress = createComputed(() => {
    const l = length()
    return l > 0 ? Math.min(position() / l, 1) : 0
  })

  return (
    <overlay
      overflow={Gtk.Overflow.HIDDEN}
      cssClasses={createComputed(() => [
        "media",
        "component",
        ...(isFocused() ? ["focused"] : []),
        playing() ? "playing" : "paused",
      ])}
    >
      <Gtk.EventControllerMotion
        onEnter={() => setHovered(true)}
        onLeave={() => setHovered(false)}
      />
      <Gtk.GestureClick button={3} onPressed={toggleSkipping} />
      <box>
        <label cssClasses={["skip-off"]} visible={skipping((s) => !s)} label={ICON_SKIP_OFF} />
        <revealer
          cssClasses={["music-icon-revealer"]}
          revealChild={hovered((h) => !h)}
          transitionType={Gtk.RevealerTransitionType.SLIDE_RIGHT}
          transitionDuration={200}
        >
          <label cssClasses={["music-icon"]} label={ICON_MUSIC} />
        </revealer>
        <revealer
          revealChild={hovered}
          transitionType={Gtk.RevealerTransitionType.SLIDE_RIGHT}
          transitionDuration={200}
        >
          <box cssClasses={["controls"]} spacing={4}>
            <ControlButton icon={ICON_PREV} onClicked={previous} />
            <ControlButton
              icon={playing((p) => (p ? ICON_PAUSE : ICON_PLAY))}
              onClicked={playPause}
            />
            <ControlButton icon={ICON_NEXT} onClicked={next} />
          </box>
        </revealer>
        <Divider />
        <button cursor={pointer} cssClasses={["info"]} onClicked={toggleRmpc}>
          <label
            cssClasses={titleClasses}
            useMarkup
            label={text}
            xalign={0}
            overflow={Gtk.Overflow.HIDDEN}
            widthChars={scrolling((s) => (s ? MAX_TEXT : -1))}
            maxWidthChars={scrolling((s) => (s ? MAX_TEXT : -1))}
            ellipsize={scrolling((s) =>
              s ? Pango.EllipsizeMode.END : Pango.EllipsizeMode.NONE,
            )}
          />
        </button>
        <Divider />
        <Cava playing={playing} />
      </box>
      <Gtk.ProgressBar
        $type="overlay"
        valign={Gtk.Align.END}
        fraction={progress}
      />
    </overlay>
  )
}

function Player({
  player,
  isFocused,
}: {
  player: AstalMpris.Player
  isFocused: Accessor<boolean>
}) {
  const { title, status } = playerState(player)
  const [emptyQueue, setEmptyQueue] = createState(false)

  const checkQueue = () => isQueueEmpty().then(setEmptyQueue)

  const unsubs = [status.subscribe(checkQueue), title.subscribe(checkQueue)]
  onCleanup(() => unsubs.forEach((u) => u()))
  checkQueue()

  return (
    <box>
      <With value={emptyQueue}>
        {(empty) =>
          empty ? (
            <NoMusic isFocused={isFocused} />
          ) : (
            <Pill player={player} isFocused={isFocused} />
          )
        }
      </With>
    </box>
  )
}

function NoMusic({ isFocused }: { isFocused: Accessor<boolean> }) {
  return (
    <box
      cssClasses={isFocused((f) =>
        f
          ? ["media", "component", "empty", "focused"]
          : ["media", "component", "empty"],
      )}
      spacing={8}
    >
      <Gtk.GestureClick button={3} onPressed={toggleSkipping} />
      <label cssClasses={["skip-off"]} visible={skipping((s) => !s)} label={ICON_SKIP_OFF} />
      <label cssClasses={["music-icon"]} label={ICON_MUSIC} />
      <label label="Nothing playing" />
    </box>
  )
}

export default function Media() {
  const isFocused = MonitorFocusContext.use()
  const active = mpdPlayer()

  return (
    <box>
      <With value={active}>
        {(player) =>
          player ? (
            <Player player={player} isFocused={isFocused} />
          ) : (
            <NoMusic isFocused={isFocused} />
          )
        }
      </With>
    </box>
  )
}
