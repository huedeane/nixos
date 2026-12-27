// Libraries
import { createComputed, createState, For, onCleanup } from "ags"
import type { Accessor } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import app from "ags/gtk4/app"

// Project
import { colored, pointer } from "@lib/utils"
import { palette } from "@lib/palette"
import { focusWindow } from "@shared/service/hyprland"
import { dismiss } from "@shared/service/popover"
import { appCatalog, launchApp, loadRecent, runInTerminal, saveRecent, searchNixpkgs, searchWeb, subtitleOf, windowOf } from "./service/launcher-panel"
import type { App } from "./service/launcher-panel"
import Hint from "@shared/component/hint/hint"

// Styles
import style from "./style/launcher-panel.scss"

app.apply_css(style)

const RECENT_MAX = 5
// Hyprland hands focus back to the last window when the popover closes, so jump after that
const REFOCUS_MS = 50
const TILE_COLORS = 8

const ICON_SEARCH = "\u{f002}"
const ICON_WEB = "\u{f0ac}"
const ICON_TERMINAL = "\u{f120}"
const ICON_NIX = "\u{f313}"

const TEXT = palette.text
const SUBTEXT = palette.subtext0
const DIM = palette.overlay1
const MANTLE = palette.mantle
const SURFACE = palette.surface1
const YELLOW = palette.yellow

// First matching desktop category wins
const CATEGORIES: [string, string][] = [
  ["Game", "Games"],
  ["InstantMessaging", "Chat"],
  ["Chat", "Chat"],
  ["WebBrowser", "Internet"],
  ["Network", "Internet"],
  ["Office", "Office"],
  ["Development", "Dev"],
  ["AudioVideo", "Media"],
  ["Audio", "Media"],
  ["Video", "Media"],
  ["Graphics", "Graphics"],
  ["Settings", "System"],
  ["System", "System"],
  ["Utility", "Utility"],
]

const esc = (text: string) => GLib.markup_escape_text(text, -1)

const categoryOf = (a: App) => CATEGORIES.find(([c]) => a.categories.includes(c))?.[1] ?? ""

const tileClass = (a: App) =>
  `c${[...a.name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % TILE_COLORS}`

// Greedy subsequence match; null when the query isn't fully contained
const highlight = (text: string, query: string, color: string, bold = false, matchColor = YELLOW) => {
  const q = query.toLowerCase()
  let qi = 0
  let out = ""
  for (const ch of text) {
    const hit = qi < q.length && ch.toLowerCase() === q[qi]
    if (hit) qi++
    out += hit ? `<span foreground="${matchColor}" underline="single">${esc(ch)}</span>` : esc(ch)
  }
  if (qi < q.length) return null
  const span = `<span foreground="${color}">${out}</span>`
  return bold ? `<b>${span}</b>` : span
}

function Tile({ app, big = false }: { app: App; big?: boolean }) {
  return (
    <box
      cssClasses={["tile", tileClass(app), ...(big ? ["big"] : [])]}
      hexpand={false}
      valign={Gtk.Align.CENTER}
      halign={Gtk.Align.CENTER}
    >
      <label hexpand halign={Gtk.Align.CENTER} useMarkup label={colored((app.name[0] ?? "?").toUpperCase(), MANTLE, true)} />
    </box>
  )
}

export function LauncherPanel() {
  const apps = appCatalog()
  const [all, setAll] = createState<App[]>(apps.list())
  const [recentIds, setRecentIds] = createState<string[]>(loadRecent())
  const [query, setQuery] = createState("")
  const [selected, setSelected] = createState(0)
  const [navigating, setNavigating] = createState(false)

  let entry: Gtk.Entry | null = null
  let scroller: Gtk.ScrolledWindow | null = null
  let root: Gtk.Widget | null = null

  const searching = query((q) => q.trim() !== "")
  const results = createComputed(() => (searching() ? apps.search(query().trim()) : all()))
  const recent = createComputed(() =>
    searching()
      ? []
      : recentIds()
          .map((id) => all().find((a) => a.entry === id))
          .filter((a): a is App => !!a)
          .slice(0, RECENT_MAX),
  )
  // Recent tiles come first in the selection order, then the list
  const offset = recent((r) => r.length)
  const flat = createComputed(() => [...recent(), ...results()])
  const current = createComputed(() => flat()[selected()] ?? null)
  // Before typing or moving, the search box has focus and nothing is selected; typing moves
  // the focus to the first result (the entry keeps the keyboard, so typing still works)
  const showSelection = navigating
  // While searching, the three "Also try" rows follow the results in the selection
  const alsoStart = createComputed(() => flat().length)
  const total = createComputed(() => flat().length + (searching() ? 3 : 0))

  const close = () => {
    const popover = root?.get_ancestor(Gtk.Popover.$gtype) as Gtk.Popover | null
    if (popover) dismiss(popover)
  }

  const closeAndFocus = (address: string) => {
    const popover = root?.get_ancestor(Gtk.Popover.$gtype) as Gtk.Popover | null
    const focus = () => GLib.timeout_add(GLib.PRIORITY_DEFAULT, REFOCUS_MS, () => (focusWindow(address), GLib.SOURCE_REMOVE))
    if (!popover?.visible) return void focus()
    const id = popover.connect("closed", () => (popover.disconnect(id), focus()))
    dismiss(popover)
  }

  // Goes to the app's window if it has one; `fresh` always starts it
  const launch = async (a: App, fresh = false) => {
    const ids = [a.entry, ...recentIds.get().filter((e) => e !== a.entry)].slice(0, RECENT_MAX)
    setRecentIds(ids)
    saveRecent(ids)
    const address = fresh ? null : await windowOf(a)
    if (address) return closeAndFocus(address)
    launchApp(a)
    close()
  }

  const searchWebAndClose = (term: string) => {
    close()
    searchWeb(term)
  }

  const runInTerminalAndClose = (cmd: string) => {
    runInTerminal(cmd)
    close()
  }

  const searchNixpkgsAndClose = (term: string) => {
    searchNixpkgs(term)
    close()
  }

  const move = (step: number) => {
    const count = total.get()
    if (count > 0) setSelected(Math.min(Math.max(selected.get() + step, 0), count - 1))
  }

  const onKey = (_ctl: Gtk.EventControllerKey, keyval: number, _code: number, state: Gdk.ModifierType) => {
    // Focus order: search box -> recent grid -> list -> "Also try"; Shift+Tab / Up walk back
    const nav = navigating.get()
    const inGrid = nav && selected.get() < offset.get()
    const atTop = inGrid || (offset.get() === 0 && selected.get() === 0)
    const toSearch = () => (setNavigating(false), setSelected(0))
    const backwards = keyval === Gdk.KEY_ISO_Left_Tab || (keyval === Gdk.KEY_Tab && state & Gdk.ModifierType.SHIFT_MASK)
    switch (keyval) {
      case Gdk.KEY_Down:
        setNavigating(true)
        return move(!nav ? 0 : inGrid ? offset.get() - selected.get() : 1), true
      case Gdk.KEY_Up:
        if (!nav) return true
        if (atTop) return toSearch(), true
        return move(selected.get() === offset.get() ? -offset.get() : -1), true
      case Gdk.KEY_Left:
      case Gdk.KEY_Right:
        if (!inGrid) return false
        setSelected(Math.min(Math.max(selected.get() + (keyval === Gdk.KEY_Left ? -1 : 1), 0), offset.get() - 1))
        return true
      case Gdk.KEY_Tab:
      case Gdk.KEY_ISO_Left_Tab: {
        // First index of each section that is showing, in focus order
        const starts = [0, offset.get(), alsoStart.get()].filter((s, i, all) => s < total.get() && all.indexOf(s) === i)
        const zone = nav ? starts.filter((s) => s <= selected.get()).length - 1 : -1
        const next = zone + (backwards ? -1 : 1)
        if (next < 0) toSearch()
        else if (next < starts.length) {
          setNavigating(true)
          setSelected(starts[next])
        }
        return true
      }
      case Gdk.KEY_Return:
      case Gdk.KEY_KP_Enter:
        if (state & Gdk.ModifierType.CONTROL_MASK) {
          if (searching.get()) runInTerminalAndClose(query.get().trim())
        } else if (showSelection.get()) {
          const a = current.get()
          const also = selected.get() - alsoStart.get()
          if (a) launch(a, !!(state & Gdk.ModifierType.SHIFT_MASK))
          else if (also === 0) searchWebAndClose(query.get().trim())
          else if (also === 1) runInTerminalAndClose(query.get().trim())
          else if (also === 2) searchNixpkgsAndClose(query.get().trim())
        }
        return true
      case Gdk.KEY_Escape:
        if (!query.get()) return false
        entry?.set_text("")
        return true
    }
    return false
  }

  const scrollTo = (widget: Gtk.Widget) => {
    const content = (scroller?.get_child() as Gtk.Viewport | null)?.get_child()
    if (!scroller || !content) return
    const [ok, bounds] = widget.compute_bounds(content)
    if (ok) scroller.vadjustment.clamp_page(bounds.origin.y, bounds.origin.y + bounds.size.height)
  }

  function Row({ app, index }: { app: App; index: Accessor<number> }) {
    const isSel = createComputed(() => showSelection() && selected() === offset() + index())
    const markup = createComputed(() => {
      const sel = isSel()
      const q = searching() ? query().trim() : ""
      const nameColor = sel ? MANTLE : TEXT
      const subColor = sel ? SURFACE : DIM
      const matchColor = sel ? MANTLE : YELLOW
      const name = q ? highlight(app.name, q, nameColor, true, matchColor) : null
      const sub = subtitleOf(app)
      const subMarkup = (q && !name && highlight(sub, q, subColor, false, matchColor)) || colored(sub, subColor)
      return `${name ?? colored(app.name, nameColor, true)}  ${subMarkup}`
    })
    const category = categoryOf(app)

    return (
      <button
        cursor={pointer}
        focusable={false}
        cssClasses={isSel((s) => (s ? ["row", "selected"] : ["row"]))}
        onClicked={() => launch(app)}
        $={(self) => {
          const unsub = isSel.subscribe(() => {
            if (isSel.get()) GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (scrollTo(self), GLib.SOURCE_REMOVE))
          })
          onCleanup(unsub)
        }}
      >
        <box cssClasses={["inner"]} spacing={10}>
          <Tile app={app} />
          <label hexpand xalign={0} useMarkup label={markup} ellipsize={Pango.EllipsizeMode.END} />
          <box visible={createComputed(() => !isSel())}>
            <box cssClasses={["badge"]} visible={searching((s) => !s && category !== "")}>
              <label useMarkup label={colored(category, SUBTEXT)} />
            </box>
            <label visible={searching} useMarkup label={colored(category, DIM)} />
          </box>
          <label
            cssClasses={["open-hint"]}
            visible={createComputed(() => isSel())}
            useMarkup
            label={colored("⏎ open", SURFACE)}
          />
        </box>
      </button>
    )
  }

  function Card({ app, index }: { app: App; index: Accessor<number> }) {
    const isSel = createComputed(() => showSelection() && selected() === index())
    return (
      <button
        cursor={pointer}
        focusable={false}
        hexpand
        cssClasses={isSel((s) => (s ? ["card", "selected"] : ["card"]))}
        onClicked={() => launch(app)}
      >
        <box cssClasses={["inner"]} orientation={Gtk.Orientation.VERTICAL} spacing={8}>
          <Tile app={app} big />
          <label
            useMarkup
            label={colored(app.name, TEXT)}
            ellipsize={Pango.EllipsizeMode.END}
            maxWidthChars={10}
          />
        </box>
      </button>
    )
  }

  function Also({
    icon,
    index,
    label,
    onClicked,
  }: {
    icon: string
    index: number
    label: (q: string, sel: boolean) => string
    onClicked: () => void
  }) {
    const isSel = createComputed(() => showSelection() && selected() === alsoStart() + index)
    return (
      <button
        cursor={pointer}
        focusable={false}
        cssClasses={isSel((s) => (s ? ["also-row", "selected"] : ["also-row"]))}
        onClicked={onClicked}
      >
        <box cssClasses={["inner"]} spacing={10}>
          <box cssClasses={["glyph"]} hexpand={false} valign={Gtk.Align.CENTER}>
            <label hexpand halign={Gtk.Align.CENTER} useMarkup label={isSel((s) => colored(icon, s ? MANTLE : SUBTEXT))} />
          </box>
          <label xalign={0} useMarkup label={createComputed(() => label(query().trim(), isSel()))} />
        </box>
      </button>
    )
  }

  return (
    <box
      cssClasses={["launcher-panel"]}
      orientation={Gtk.Orientation.VERTICAL}
      $={(self) => {
        root = self
        self.connect("map", () => {
          apps.reload()
          setAll(apps.list())
          setRecentIds(loadRecent())
          entry?.set_text("")
          setSelected(0)
          setNavigating(false)
          entry?.grab_focus()
        })
      }}
    >
      <box cssClasses={["header"]}>
        <label hexpand xalign={0} useMarkup label={colored("App Launcher", YELLOW, true)} />
      </box>

      <box cssClasses={navigating((n) => (n ? ["search", "navigating"] : ["search"]))} spacing={10}>
        <label useMarkup label={colored(ICON_SEARCH, SUBTEXT)} />
        <entry
          hexpand
          placeholderText="Search apps…"
          $={(self) => {
            entry = self
            self.connect("changed", () => {
              setQuery(self.text)
              setNavigating(self.text.trim() !== "")
              setSelected(0)
            })
          }}
        >
          <Gtk.EventControllerKey propagationPhase={Gtk.PropagationPhase.CAPTURE} onKeyPressed={onKey} />
          <Gtk.GestureClick propagationPhase={Gtk.PropagationPhase.CAPTURE} onPressed={() => setNavigating(false)} />
        </entry>
        <label
          useMarkup
          label={createComputed(() =>
            colored(searching() ? `${results().length} / ${all().length}` : `${all().length} apps`, DIM),
          )}
        />
      </box>

      <box orientation={Gtk.Orientation.VERTICAL} visible={offset((n) => n > 0)}>
        <label cssClasses={["section-label"]} xalign={0} useMarkup label={colored("Recent", YELLOW)} />
        {/* Always RECENT_MAX equal slots across the full width; empty ones pad short lists */}
        <box cssClasses={["grid"]} spacing={8} homogeneous>
          <For each={recent}>{(a, index) => <Card app={a} index={index} />}</For>
          <For each={recent((r) => Array.from({ length: RECENT_MAX - r.length }, (_, i) => i))}>
            {() => <box hexpand />}
          </For>
        </box>
      </box>

      <label
        cssClasses={["section-label"]}
        xalign={0}
        useMarkup
        label={searching((s) => colored(s ? "Search results" : "All apps", YELLOW))}
      />

      <Gtk.ScrolledWindow
        cssClasses={["list"]}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        overlayScrolling={false}
        propagateNaturalHeight
        maxContentHeight={360}
        $={(self) => (scroller = self)}
      >
        <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
          <label
            cssClasses={["empty"]}
            visible={results((r) => r.length === 0)}
            useMarkup
            label={colored("No apps match", DIM)}
          />
          <For each={results}>{(a, index) => <Row app={a} index={index} />}</For>
        </box>
      </Gtk.ScrolledWindow>

      <box cssClasses={["also"]} orientation={Gtk.Orientation.VERTICAL} spacing={4} visible={searching}>
        <label cssClasses={["section-label"]} xalign={0} useMarkup label={colored("Also try", YELLOW)} />
        <Also
          icon={ICON_WEB}
          index={0}
          label={(q, sel) => `${colored("Search the web for ", sel ? MANTLE : SUBTEXT)}${colored(q, sel ? MANTLE : TEXT, true)}`}
          onClicked={() => searchWebAndClose(query.get().trim())}
        />
        <Also
          icon={ICON_TERMINAL}
          index={1}
          label={(q, sel) =>
            `${colored("Run ", sel ? MANTLE : SUBTEXT)}${colored(q, sel ? MANTLE : TEXT, true)}${colored(" in a terminal", sel ? MANTLE : SUBTEXT)}`
          }
          onClicked={() => runInTerminalAndClose(query.get().trim())}
        />
        <Also
          icon={ICON_NIX}
          index={2}
          label={(q, sel) => `${colored("Search nixpkgs for ", sel ? MANTLE : SUBTEXT)}${colored(q, sel ? MANTLE : TEXT, true)}`}
          onClicked={() => searchNixpkgsAndClose(query.get().trim())}
        />
      </box>

      <box cssClasses={["footer"]} spacing={14}>
        <box spacing={14} visible={searching((s) => !s)}>
          <Hint keys={["arrows"]} label="move" />
          <Hint keys={["⏎"]} label="open" />
          <Hint keys={["shift", "⏎"]} label="open new" />
          <Hint keys={["tab"]} label="grid" />
          <Hint keys={["esc"]} label="close" />
        </box>
        <box spacing={14} visible={searching}>
          <Hint keys={["⏎"]} label="open" />
          <Hint keys={["shift", "⏎"]} label="open new" />
          <Hint keys={["ctrl", "⏎"]} label="run in terminal" />
          <Hint keys={["esc"]} label="clear" />
        </box>
        <box hexpand />
        <label
          visible={showSelection}
          useMarkup
          label={current((a) =>
            a ? `${colored("exec", DIM)} ${colored("│", SURFACE)} ${colored(GLib.path_get_basename(a.executable.split(" ")[0] ?? ""), YELLOW)}` : "",
          )}
        />
      </box>
    </box>
  )
}
