// Libraries
import { createComputed, createState, For } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import Pango from "gi://Pango"

// Project
import { palette } from "@lib/palette"
import { colored, pointer } from "@lib/utils"
import {
  backend,
  copyText,
  countries,
  device,
  exitNode,
  loadExitNodes,
  pingCountry,
  pings,
  running,
  toggleRunning,
  useExitNode,
} from "./service/tailscale"
import type { City, Country } from "./service/tailscale"
import Hint from "@shared/component/hint/hint"

// Styles
import style from "./style/tailscale-panel.scss"

app.apply_css(style)

const ICON_COPY = "\u{f0c5}"
const ICON_OFF = "⊘"
const ICON_CHECK = "✓"
const OFF = "off"
const PING_FAST_MS = 60
const PING_MID_MS = 150
const COPIED_MS = 1500
// Fixed list height and label widths, so the panel keeps one size whatever is selected or filtered
const LIST_PX = 232
const LABEL_CHARS = 18

const { text: TEXT, subtext0: SUBTEXT, overlay1: DIM, mantle: MANTLE, yellow: YELLOW, green: GREEN, red: RED } = palette
const { lavender: LAVENDER, peach: PEACH } = palette

// Ping colour: green under 60 ms, gold under 150, peach above
export const pingClass = (ms: number | null | undefined) =>
  ms == null ? "unknown" : ms < PING_FAST_MS ? "fast" : ms < PING_MID_MS ? "mid" : "slow"
const pingColor = (ms: number | null | undefined) =>
  ms == null ? DIM : ms < PING_FAST_MS ? GREEN : ms < PING_MID_MS ? YELLOW : PEACH

const STATES: Record<string, [string, string]> = {
  Running: ["connected", GREEN],
  Stopped: ["off", DIM],
  Starting: ["connecting", YELLOW],
  NeedsLogin: ["logged out", RED],
}

// Markup for `text` in `color` with the first match of `query` underlined
const marked = (text: string, query: string, color: string, bold = false) => {
  const at = query ? text.toLowerCase().indexOf(query) : -1
  if (at < 0) return colored(text, color, bold)
  const esc = (s: string) => GLib.markup_escape_text(s, -1)
  const end = at + query.length
  const span = `<span foreground="${color}">${esc(text.slice(0, at))}<u>${esc(text.slice(at, end))}</u>${esc(text.slice(end))}</span>`
  return bold ? `<b>${span}</b>` : span
}

type Row = { name: string; cities: City[] }

// Countries matching by name keep every city; otherwise only the cities that match
const filterCountries = (list: Country[], query: string): Row[] => {
  if (!query) return list
  return list.flatMap((c) => {
    if (c.name.toLowerCase().includes(query)) return [c]
    const cities = c.cities.filter((city) => city.city.toLowerCase().includes(query))
    return cities.length ? [{ name: c.name, cities }] : []
  })
}

// A just-opened list's scroll range settles over a few frames, so centring repeats this many frames
const CENTER_FRAMES = 15
const MOVE_FRAMES = 2

// Scrolls the list's selected row into view: centred (opening), or just enough to show it (moving)
const revealSelected = (scroller: Gtk.ScrolledWindow, center = false) => {
  let frames = 0
  scroller.add_tick_callback(() => {
    frames++
    if (!center && frames < MOVE_FRAMES) return GLib.SOURCE_CONTINUE
    // The scroller wraps the rows in a Viewport, whose origin moves with the scroll; positions come from the rows box inside it
    const child = scroller.get_child()
    const list = child instanceof Gtk.Viewport ? child.get_child() : child
    let row: Gtk.Widget | null = null
    const walk = (w: Gtk.Widget) => {
      for (let c = w.get_first_child(); c && !row; c = c.get_next_sibling()) {
        if (c.has_css_class("selected")) row = c
        else walk(c)
      }
    }
    if (list) walk(list)
    const target = row as Gtk.Widget | null
    // Not laid out yet: centring keeps trying until its frames run out
    const retry = center && frames < CENTER_FRAMES ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
    if (!target || !list) return retry
    const [ok, point] = target.compute_point(list, new Graphene.Point({ x: 0, y: 0 }))
    if (!ok) return retry
    const adj = scroller.get_vadjustment()
    const page = adj.get_page_size()
    const top = point.y
    const bottom = top + target.get_height()
    if (center) {
      adj.set_value(Math.max(0, Math.min(top - (page - target.get_height()) / 2, adj.get_upper() - page)))
      return retry
    }
    if (top < adj.get_value()) adj.set_value(top)
    else if (bottom > adj.get_value() + page) adj.set_value(bottom - page)
    return GLib.SOURCE_REMOVE
  })
}

function Toggle() {
  const state = backend((b) => STATES[b] ?? [b.toLowerCase(), DIM])
  return (
    <box spacing={10}>
      <label useMarkup label={state(([label, color]) => colored(label, color))} />
      <button
        cursor={pointer}
        cssClasses={running((r) => (r ? ["switch", "on"] : ["switch"]))}
        onClicked={toggleRunning}
        name="switch"
      >
        {/* hexpand false stops the knob's expand spreading up and stretching the switch */}
        <box cssClasses={["track"]} valign={Gtk.Align.CENTER} hexpand={false}>
          <box cssClasses={["knob"]} hexpand halign={running((r) => (r ? Gtk.Align.END : Gtk.Align.START))} />
        </box>
      </button>
    </box>
  )
}

function DeviceCard() {
  const [copied, setCopied] = createState(false)
  return (
    <box cssClasses={running((r) => (r ? ["device", "on"] : ["device"]))} spacing={12}>
      <box cssClasses={["dot"]} valign={Gtk.Align.CENTER} />
      <box orientation={Gtk.Orientation.VERTICAL} hexpand valign={Gtk.Align.CENTER} spacing={2}>
        <label
          xalign={0}
          useMarkup
          label={device((d) => `${colored(d.name, TEXT, true)} ${colored("·", DIM)} <i>${colored("this device", DIM)}</i>`)}
        />
        <label cssClasses={["meta"]} xalign={0} useMarkup label={device((d) => colored(d.ip || "no address", DIM))} />
      </box>
      <button
        cursor={pointer}
        cssClasses={["copy"]}
        name="copy"
        valign={Gtk.Align.CENTER}
        sensitive={device((d) => d.ip !== "")}
        onClicked={() => {
          copyText(device.peek().ip)
          setCopied(true)
          GLib.timeout_add(GLib.PRIORITY_DEFAULT, COPIED_MS, () => (setCopied(false), GLib.SOURCE_REMOVE))
        }}
      >
        <label useMarkup label={copied((c) => colored(c ? `${ICON_CHECK} Copied` : `${ICON_COPY} Copy IP`, SUBTEXT))} />
      </button>
    </box>
  )
}

export function TailscalePanel() {
  const [filter, setFilter] = createState("")
  const [countryKey, setCountryKey] = createState(OFF)
  const [cityIndex, setCityIndex] = createState(0)
  const [countriesFocused, setCountriesFocused] = createState(false)
  const [citiesFocused, setCitiesFocused] = createState(false)

  const query = filter((f) => f.trim().toLowerCase())
  const rows = createComputed(() => filterCountries(countries(), query()))
  // The Off row is only there without a filter
  const keys = createComputed(() => [...(query() ? [] : [OFF]), ...rows().map((r) => r.name)])
  // The selection falls to the first match when a filter hides it
  const selected = createComputed(() => (keys().includes(countryKey()) ? countryKey() : (keys()[0] ?? OFF)))
  const cities = createComputed(() => rows().find((r) => r.name === selected())?.cities ?? [])
  const cityCursor = createComputed(() => Math.max(0, Math.min(cityIndex(), cities().length - 1)))
  const hidden = createComputed(() => countries().length - rows().length)

  let countryScroller: Gtk.ScrolledWindow
  let cityScroller: Gtk.ScrolledWindow
  let countryList: Gtk.Widget
  let cityList: Gtk.Widget

  // The current exit node's city, else the top one
  const selectCountry = (key: string) => {
    setCountryKey(key)
    const list = rows().find((r) => r.name === key)?.cities ?? []
    const current = exitNode.peek()
    setCityIndex(Math.max(0, list.findIndex((c) => c.key === current?.key)))
  }

  selected.subscribe(() => {
    if (selected.peek() !== OFF) pingCountry(selected.peek())
    revealSelected(countryScroller)
    revealSelected(cityScroller)
  })
  cityCursor.subscribe(() => revealSelected(cityScroller))

  const moveCountry = (step: number) => {
    const list = keys.peek()
    const next = list[list.indexOf(selected.peek()) + step]
    if (next) selectCountry(next)
  }

  const moveCity = (step: number) => {
    const next = cityCursor.peek() + step
    if (next >= 0 && next < cities.peek().length) setCityIndex(next)
  }

  const useSelected = () => {
    if (selected.peek() === OFF) return useExitNode(null)
    cityList.grab_focus()
  }

  // tab / shift+tab: switch, Copy IP, countries, cities, round again
  const cycleFocus = (panel: Gtk.Widget, step: number) => {
    const order = [findNamed(panel, "switch"), findNamed(panel, "copy"), countryList, cityList].filter(
      (w): w is Gtk.Widget => !!w && w.get_mapped() && w.get_sensitive() && (w !== cityList || cities.peek().length > 0),
    )
    let focus = (panel.get_root() as Gtk.Root | null)?.get_focus() ?? null
    while (focus && !order.includes(focus)) focus = focus.get_parent()
    const index = focus ? order.indexOf(focus) : -1
    order[(index + step + order.length) % order.length]?.grab_focus()
  }

  return (
    <box
      cssClasses={["tailscale-panel"]}
      orientation={Gtk.Orientation.VERTICAL}
      $={(self) =>
        // Fresh list, the exit node's country picked and the country list focused each time it opens
        self.connect("map", () => {
          setFilter("")
          const current = exitNode.peek()
          selectCountry(current?.country ?? OFF)
          countryList.grab_focus()
          // Same view on every open: both selections centred, even when the selection didn't change
          const centre = () => (revealSelected(countryScroller, true), revealSelected(cityScroller, true))
          centre()
          loadExitNodes().then(() => {
            const node = exitNode.peek()
            if (node && countryKey.peek() === OFF) selectCountry(node.country)
            else if (selected.peek() !== OFF) pingCountry(selected.peek())
            centre()
          })
        })
      }
    >
      <Gtk.EventControllerKey
        propagationPhase={Gtk.PropagationPhase.CAPTURE}
        onKeyPressed={(ctl, keyval, _code, state) => {
          const panel = ctl.get_widget()!
          if (keyval === Gdk.KEY_Tab) return cycleFocus(panel, 1), true
          if (keyval === Gdk.KEY_ISO_Left_Tab) return cycleFocus(panel, -1), true
          if (keyval === Gdk.KEY_Escape && filter.peek()) return setFilter(""), true
          if (keyval === Gdk.KEY_BackSpace && filter.peek()) return setFilter((f) => f.slice(0, -1)), true
          if (state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK)) return false
          // Typing anywhere filters; a space only once there's something to filter
          const ch = String.fromCodePoint(Gdk.keyval_to_unicode(keyval) || 0)
          if (!/^[\p{L}\p{N} ,.'-]$/u.test(ch) || (ch === " " && !filter.peek())) return false
          setFilter((f) => f + ch)
          countryList.grab_focus()
          return true
        }}
      />

      <box cssClasses={["header"]} spacing={8}>
        <label hexpand xalign={0} useMarkup label={colored("Tailscale", YELLOW, true)} />
        <Toggle />
      </box>

      <DeviceCard />

      <label cssClasses={["section"]} xalign={0} useMarkup label={colored("Exit node", YELLOW, true)} />
      <label
        cssClasses={["empty"]}
        visible={running((r) => !r)}
        xalign={0}
        useMarkup
        label={colored("Turn Tailscale on to pick an exit node.", DIM)}
      />
      <box cssClasses={["picker"]} visible={running} homogeneous>
        <box cssClasses={["column", "countries"]} orientation={Gtk.Orientation.VERTICAL}>
          <label cssClasses={["column-title"]} xalign={0.5} useMarkup label={colored("Country", YELLOW, true)} />
          <Gtk.ScrolledWindow
            cssClasses={["list"]}
            hscrollbarPolicy={Gtk.PolicyType.NEVER}
            overlayScrolling={false}
            propagateNaturalHeight
            minContentHeight={LIST_PX}
            maxContentHeight={LIST_PX}
            $={(self) => (countryScroller = self)}
          >
            <box
              cssClasses={countriesFocused((f) => (f ? ["rows", "focused"] : ["rows"]))}
              orientation={Gtk.Orientation.VERTICAL}
              focusable
              $={(self) => (countryList = self)}
            >
              <Gtk.EventControllerFocus onEnter={() => setCountriesFocused(true)} onLeave={() => setCountriesFocused(false)} />
              <Gtk.EventControllerKey
                onKeyPressed={(_ctl, keyval) => {
                  if (keyval === Gdk.KEY_Down) return moveCountry(1), true
                  if (keyval === Gdk.KEY_Up) return moveCountry(-1), true
                  if (keyval === Gdk.KEY_Right && selected.peek() !== OFF) return cityList.grab_focus(), true
                  if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) return useSelected(), true
                  return false
                }}
              />
              <For each={keys}>
                {(key) => {
                  const isSelected = selected((s) => s === key)
                  const count = rows((r) => r.find((c) => c.name === key)?.cities.length ?? 0)
                  const off = key === OFF
                  return (
                    <button
                      cursor={pointer}
                      focusable={false}
                      cssClasses={isSelected((s) => (s ? ["row", "selected"] : ["row"]))}
                      onClicked={() => {
                        selectCountry(key)
                        countryList.grab_focus()
                        if (off) useExitNode(null)
                      }}
                    >
                      <box spacing={8}>
                        <label
                          hexpand
                          xalign={0}
                          maxWidthChars={LABEL_CHARS}
                          ellipsize={Pango.EllipsizeMode.END}
                          useMarkup
                          label={createComputed(() => {
                            const color = isSelected() ? MANTLE : off ? SUBTEXT : TEXT
                            return off ? colored(`${ICON_OFF} Off`, color) : marked(key, query(), color)
                          })}
                        />
                        <label
                          useMarkup
                          label={createComputed(() => {
                            const color = isSelected() ? MANTLE : DIM
                            if (!off) return colored(`${count()}`, color)
                            return exitNode() ? colored("direct", color) : colored(ICON_CHECK, isSelected() ? MANTLE : LAVENDER)
                          })}
                        />
                      </box>
                    </button>
                  )
                }}
              </For>
              <label
                cssClasses={["more"]}
                xalign={0}
                visible={createComputed(() => !!query() && hidden() > 0)}
                useMarkup
                label={hidden((h) => colored(`${h} more hidden`, DIM))}
              />
            </box>
          </Gtk.ScrolledWindow>
        </box>

        <box cssClasses={["column", "cities"]} orientation={Gtk.Orientation.VERTICAL}>
          <label cssClasses={["column-title"]} xalign={0.5} useMarkup label={colored("City", YELLOW, true)} />
          <label
            cssClasses={["empty"]}
            visible={selected((s) => s === OFF)}
            xalign={0}
            wrap
            maxWidthChars={LABEL_CHARS}
            useMarkup
            label={colored("No exit node.\nTraffic goes out directly from this device.", DIM)}
          />
          <Gtk.ScrolledWindow
            cssClasses={["list"]}
            visible={selected((s) => s !== OFF)}
            hscrollbarPolicy={Gtk.PolicyType.NEVER}
            overlayScrolling={false}
            propagateNaturalHeight
            minContentHeight={LIST_PX}
            maxContentHeight={LIST_PX}
            $={(self) => (cityScroller = self)}
          >
            <box
              cssClasses={citiesFocused((f) => (f ? ["rows", "focused"] : ["rows"]))}
              orientation={Gtk.Orientation.VERTICAL}
              focusable
              $={(self) => (cityList = self)}
            >
              <Gtk.EventControllerFocus onEnter={() => setCitiesFocused(true)} onLeave={() => setCitiesFocused(false)} />
              <Gtk.EventControllerKey
                onKeyPressed={(_ctl, keyval) => {
                  if (keyval === Gdk.KEY_Down) return moveCity(1), true
                  if (keyval === Gdk.KEY_Up) return moveCity(-1), true
                  if (keyval === Gdk.KEY_Left) return countryList.grab_focus(), true
                  if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) {
                    const city = cities.peek()[cityCursor.peek()]
                    if (city) useExitNode(city)
                    return true
                  }
                  return false
                }}
              />
              <For each={cities}>
                {(city, index) => {
                  const isSelected = createComputed(() => cityCursor() === index())
                  const inUse = exitNode((n) => n?.key === city.key)
                  return (
                    <button
                      cursor={pointer}
                      focusable={false}
                      cssClasses={isSelected((s) => (s ? ["row", "selected"] : ["row"]))}
                      onClicked={() => {
                        setCityIndex(index.peek())
                        cityList.grab_focus()
                        useExitNode(city)
                      }}
                    >
                      <box spacing={8}>
                        <label
                          hexpand
                          xalign={0}
                          maxWidthChars={LABEL_CHARS}
                          ellipsize={Pango.EllipsizeMode.END}
                          useMarkup
                          label={createComputed(() => marked(city.city, query(), isSelected() ? MANTLE : TEXT))}
                        />
                        <label
                          useMarkup
                          label={createComputed(() => {
                            const ms = pings().get(city.key)
                            const text = ms === undefined ? "…" : ms === null ? "—" : `${ms} ms`
                            const mark = inUse() ? ` ${ICON_CHECK}` : ""
                            return colored(text + mark, isSelected() ? MANTLE : pingColor(ms))
                          })}
                        />
                      </box>
                    </button>
                  )
                }}
              </For>
            </box>
          </Gtk.ScrolledWindow>
        </box>
      </box>

      <box cssClasses={["footer"]} spacing={14} visible={filter((f) => f === "")}>
        <Hint keys={["tab"]} label="next" />
        <Hint keys={["arrows"]} label="move" />
        <Hint keys={["⏎"]} label="use" />
        <label hexpand xalign={1} useMarkup label={colored("type to filter", DIM)} />
      </box>
      <box cssClasses={["footer", "search"]} spacing={14} visible={filter((f) => f !== "")}>
        <label
          hexpand
          xalign={0}
          cssClasses={["query"]}
          useMarkup
          label={filter((f) => `${colored("›", LAVENDER, true)} ${colored(f, TEXT)}${colored("▏", LAVENDER)}`)}
        />
        <label
          useMarkup
          label={rows((r) => colored(`${r.length} ${r.length === 1 ? "country" : "countries"}`, DIM))}
        />
        <Hint keys={["esc"]} label="clear" />
      </box>
    </box>
  )
}

// A descendant by widget name (the switch and Copy IP buttons)
const findNamed = (from: Gtk.Widget, name: string): Gtk.Widget | null => {
  let root: Gtk.Widget | null = from
  while (root && !root.has_css_class("tailscale-panel")) root = root.get_parent()
  const walk = (w: Gtk.Widget): Gtk.Widget | null => {
    for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
      if (c.get_name() === name) return c
      const found = walk(c)
      if (found) return found
    }
    return null
  }
  return root ? walk(root) : null
}
