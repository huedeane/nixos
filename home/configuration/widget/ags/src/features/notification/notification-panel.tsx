// Libraries
import { createComputed, createState, For } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import Gio from "gi://Gio"
import Pango from "gi://Pango"
import app from "ags/gtk4/app"

// Project
import { colored, pointer } from "@lib/utils"
import type { Category, Item, Source } from "./service/notifications"
import { iconExists } from "./service/notification-panel"
import { palette } from "@lib/palette"
import Hint from "@shared/component/hint/hint"

// Styles
import style from "./style/notification-panel.scss"

app.apply_css(style)

const HISTORY_MAX = 20
const CHAT_LINES = 3
const JUST_NOW_US = 10 * 60 * 1_000_000

const ICON_BELL = "\u{f0f3}"
const ICON_MUSIC = "\u{f001}"
const ICON_CLIPBOARD = "\u{f0ea}"
const ICON_WARNING = "\u{f071}"
const ICON_CHECK = "\u{f00c}"
const ICON_KDECONNECT = "\u{f10b}"
const ICON_CLOSE = "×"

const TEXT = palette.text
const SUBTEXT = palette.subtext0
const DIM = palette.overlay1
const MANTLE = palette.mantle
const LAVENDER = palette.lavender
const YELLOW = palette.yellow
const GREEN = palette.green
const RED = palette.red

const FILTERS: { key: Category | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "media", label: "Media" },
  { key: "chat", label: "Chat" },
  { key: "kdeconnect", label: "KDE Connect" },
  { key: "system", label: "System" },
]

const ago = (timestamp: number, now: number) => {
  const s = Math.max(0, (now - timestamp) / 1_000_000)
  if (s < 60) return "now"
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  return `${Math.floor(s / 86400)}d`
}

function ItemIcon({ item }: { item: Item }) {
  if (item.urgency === "CRITICAL")
    return (
      <box cssClasses={["icon", "warning"]} hexpand={false} valign={Gtk.Align.CENTER}>
        <label hexpand halign={Gtk.Align.CENTER} useMarkup label={colored(ICON_WARNING, RED)} />
      </box>
    )

  // GIF recordings can be tens of MB, so they get the file-type label instead of a preview
  if (item.icon && !item.icon.endsWith(".gif") && iconExists(item.icon))
    return (
      <box cssClasses={["icon", "image"]} hexpand={false} valign={Gtk.Align.CENTER}>
        <Gtk.Picture
          file={Gio.File.new_for_path(item.icon)}
          contentFit={Gtk.ContentFit.COVER}
          widthRequest={46}
          heightRequest={32}
        />
      </box>
    )

  if (item.icon)
    return (
      <box cssClasses={["icon", "file"]} hexpand={false} valign={Gtk.Align.CENTER}>
        <label hexpand halign={Gtk.Align.CENTER} useMarkup label={colored(item.icon.split(".").pop() ?? "", DIM)} />
      </box>
    )

  if (item.category === "chat")
    return (
      <box cssClasses={["avatar"]} hexpand={false} valign={Gtk.Align.CENTER}>
        <label
          hexpand
          halign={Gtk.Align.CENTER}
          useMarkup
          label={colored((item.summary[0] ?? "?").toUpperCase(), MANTLE, true)}
        />
      </box>
    )

  const [glyph, color] =
    item.success
      ? [ICON_CHECK, GREEN]
      : item.category === "media"
      ? [ICON_MUSIC, GREEN]
      : item.category === "kdeconnect"
      ? [ICON_KDECONNECT, LAVENDER]
      : item.app === "clipboard"
        ? [ICON_CLIPBOARD, SUBTEXT]
        : [ICON_BELL, SUBTEXT]

  return (
    <box cssClasses={["icon", item.category]} hexpand={false} valign={Gtk.Align.CENTER}>
      <label hexpand halign={Gtk.Align.CENTER} useMarkup label={colored(glyph, color)} />
    </box>
  )
}

const findIn = (widget: Gtk.Widget, cls: string) => {
  let panel: Gtk.Widget | null = widget
  while (panel && !panel.has_css_class("notification-panel")) panel = panel.get_parent()
  const found: Gtk.Widget[] = []
  const walk = (w: Gtk.Widget) => {
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
      if (c.has_css_class(cls) && c.get_mapped()) found.push(c)
      walk(c)
    }
  }
  if (panel) walk(panel)
  return found
}

const moveFocus = (card: Gtk.Widget, step: number) => {
  const cards = findIn(card, "card")
  const index = cards.indexOf(card) + step
  if (index < 0) findIn(card, "chip").at(-1)?.grab_focus()
  else cards[index]?.grab_focus()
}

const focusFirstCard = (from: Gtk.Widget) => {
  const first = findIn(from, "card")[0]
  if (!first) return false
  first.grab_focus()
  return true
}

function Row({ item, src }: { item: Item; src: Source }) {
  const urgency = item.urgency.toLowerCase()
  const count = item.ids.length
  const [hovered, setHovered] = createState(false)
  const [focused, setFocused] = createState(false)
  const active = createComputed(() => hovered() || focused())

  const summaryColor =
    item.urgency === "CRITICAL" ? RED : item.success ? GREEN : item.urgency === "LOW" ? DIM : item.category === "media" ? YELLOW : TEXT
  const bodyColor = item.urgency === "CRITICAL" ? TEXT : item.urgency === "LOW" && !item.success ? DIM : SUBTEXT

  return (
    <box cssClasses={["row", urgency, item.category, ...(item.success ? ["success"] : [])]}>
      <box cssClasses={["rail"]} orientation={Gtk.Orientation.VERTICAL}>
        <box cssClasses={["line"]} vexpand halign={Gtk.Align.CENTER} />
        <box cssClasses={["dot"]} halign={Gtk.Align.CENTER} />
        <box cssClasses={["line"]} vexpand halign={Gtk.Align.CENTER} />
      </box>
      <box cssClasses={["card"]} hexpand spacing={14} focusable>
        <Gtk.EventControllerMotion onEnter={() => setHovered(true)} onLeave={() => setHovered(false)} />
        <Gtk.EventControllerFocus onEnter={() => setFocused(true)} onLeave={() => setFocused(false)} />
        <Gtk.EventControllerKey
          onKeyPressed={(ctl, keyval) => {
            const card = ctl.get_widget()!
            if (keyval === Gdk.KEY_Down) return moveFocus(card, 1), true
            if (keyval === Gdk.KEY_Up) return moveFocus(card, -1), true
            const dismissKeys = [Gdk.KEY_Delete, Gdk.KEY_BackSpace, Gdk.KEY_Return, Gdk.KEY_KP_Enter]
            if (dismissKeys.includes(keyval)) {
              moveFocus(card, 1)
              src.remove(item)
              return true
            }
            return false
          }}
        />
        <ItemIcon item={item} />
        <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER} spacing={2}>
          <box spacing={8}>
            <label
              useMarkup
              label={colored(
                item.category === "kdeconnect" ? `${item.summary || "KDE Connect"} (kde-connect)` : item.summary || item.app,
                summaryColor,
                true,
              )}
              xalign={0}
              ellipsize={Pango.EllipsizeMode.END}
            />
            <label cssClasses={["stack"]} visible={count > 1} useMarkup label={colored(`×${count}`, SUBTEXT)} />
            <box hexpand />
            <label
              cssClasses={["meta"]}
              useMarkup
              label={src.now((n) => colored(`${item.app} · ${ago(item.timestamp, n)}`, DIM))}
            />
          </box>
          <box spacing={12}>
            <box hexpand orientation={Gtk.Orientation.VERTICAL} visible={item.body !== ""}>
              {item.messages
                .filter((m) => m !== "")
                .slice(0, CHAT_LINES)
                .map((message) => (
                  <label
                    useMarkup
                    label={`<span foreground="${bodyColor}">${message}</span>`}
                    xalign={0}
                    maxWidthChars={72}
                    ellipsize={Pango.EllipsizeMode.END}
                  />
                ))}
            </box>
            <button
              cursor={pointer}
              focusable={false}
              cssClasses={["dismiss"]}
              // Always laid out (just invisible) so hovering doesn't change the card height
              opacity={active((a) => (a ? 1 : 0))}
              canTarget={active}
              valign={Gtk.Align.END}
              onClicked={() => src.remove(item)}
            >
              <box cssClasses={["inner"]}>
                <label useMarkup label={colored(`${ICON_CLOSE} dismiss`, MANTLE, true)} />
              </box>
            </button>
          </box>
        </box>
      </box>
    </box>
  )
}

export function NotificationPanel({ src }: { src: Source }) {
  const [filter, setFilter] = createState<Category | "all">("all")

  const shown = createComputed(() =>
    src.items().filter((i) => filter() === "all" || i.category === filter()),
  )

  const groups = createComputed(() => {
    const now = src.now()
    const recent = shown().filter((i) => now - i.timestamp < JUST_NOW_US)
    const earlier = shown().filter((i) => now - i.timestamp >= JUST_NOW_US)
    return [
      { label: "Just now", items: recent },
      { label: "Earlier", items: earlier },
    ].filter((g) => g.items.length > 0)
  })

  const countOf = (key: Category | "all") =>
    src.items((items) => items.filter((i) => key === "all" || i.category === key).length)

  return (
    <box cssClasses={["notification-panel"]} orientation={Gtk.Orientation.VERTICAL}>
      <box cssClasses={["header"]} spacing={8}>
        <label hexpand xalign={0} useMarkup label={colored("Notification History", YELLOW, true)} />
        <button
          cursor={pointer}
          cssClasses={src.dnd((d) => (d ? ["dnd", "on"] : ["dnd"]))}
          onClicked={src.toggleDnd}
        >
          <box cssClasses={["inner"]} spacing={6}>
            <box cssClasses={["track"]} valign={Gtk.Align.CENTER} hexpand={false}>
              <box cssClasses={["knob"]} hexpand halign={src.dnd((d) => (d ? Gtk.Align.END : Gtk.Align.START))} />
            </box>
            <label useMarkup label={src.dnd((d) => colored("DND", d ? LAVENDER : SUBTEXT))} />
          </box>
        </button>
        <button cursor={pointer} cssClasses={["clear"]} onClicked={src.clear}>
          <box cssClasses={["inner"]}>
            <label useMarkup label={colored("Clear All", MANTLE, true)} />
          </box>
        </button>
      </box>

      <box cssClasses={["filters"]} spacing={6}>
        {FILTERS.map((f) => (
          <button
            cursor={pointer}
            cssClasses={filter((cur) => (cur === f.key ? ["chip", "active"] : ["chip"]))}
            onClicked={() => setFilter(f.key)}
          >
            <Gtk.EventControllerKey
              onKeyPressed={(ctl, keyval) => {
                const last = f.key === FILTERS.at(-1)!.key
                if (keyval === Gdk.KEY_Down || (keyval === Gdk.KEY_Tab && last))
                  return focusFirstCard(ctl.get_widget()!)
                return false
              }}
            />
            <box cssClasses={["inner"]}>
              <label
                useMarkup
                label={createComputed(() => {
                  const text = `${f.label} - ${countOf(f.key)()}`
                  return filter() === f.key ? colored(text, MANTLE, true) : colored(text, SUBTEXT)
                })}
              />
            </box>
          </button>
        ))}
      </box>

      <Gtk.ScrolledWindow
        cssClasses={["list"]}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        overlayScrolling={false}
        propagateNaturalHeight
        maxContentHeight={420}
      >
        <box cssClasses={["rows"]} orientation={Gtk.Orientation.VERTICAL}>
          <label
            cssClasses={["empty"]}
            visible={shown((s) => s.length === 0)}
            useMarkup
            label={colored("No notifications", DIM)}
          />
          <For each={groups}>
            {(group) => (
              <box cssClasses={["group"]} orientation={Gtk.Orientation.VERTICAL}>
                <label cssClasses={["group-label"]} useMarkup label={colored(group.label, YELLOW)} xalign={0} />
                {group.items.map((item) => (
                  <Row item={item} src={src} />
                ))}
              </box>
            )}
          </For>
        </box>
      </Gtk.ScrolledWindow>

      <box cssClasses={["footer"]} spacing={14}>
        <Hint keys={["arrows"]} label="move" />
        <Hint keys={["⏎", "del"]} label="dismiss" />
        <Hint keys={["tab"]} label="filters / list" />
        <Hint keys={["esc"]} label="close" />
        <label
          hexpand
          xalign={1}
          useMarkup
          label={src.total((t) => colored(`history: ${t} / ${HISTORY_MAX}`, DIM))}
        />
      </box>
    </box>
  )
}
