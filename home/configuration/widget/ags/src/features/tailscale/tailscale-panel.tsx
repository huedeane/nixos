// Libraries
import { createComputed, createState, For, With } from "ags"
import type { Accessor } from "ags"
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
  countries,
  devices,
  exitNode,
  loadExitNodes,
  pingCountry,
  pings,
  running,
  toggleExitNode,
  toggleRunning,
  useExitNode,
} from "./service/tailscale"
import type { City, Country, Device } from "./service/tailscale"
import { copyText } from "@shared/service/clipboard"
import Hint from "@shared/component/hint/hint"

// Styles
import style from "./style/tailscale-panel.scss"

app.apply_css(style)

const ICON_COPY = "\u{f0c5}"
const ICON_CHECK = "✓"
const PING_FAST_MS = 60
const PING_MID_MS = 150
const COPIED_MS = 1500
// Fixed list height and label widths, so the panel keeps one size whatever is selected or filtered
const LIST_PX = 232
const LABEL_CHARS = 18

const { text: TEXT, overlay1: DIM, overlay0: FAINT, yellow: YELLOW, green: GREEN, red: RED, lavender: LAVENDER } = palette

// The pill's ping colour: green under 60 ms, gold under 150, peach above
export const pingClass = (ms: number | null | undefined) =>
  ms == null ? "unknown" : ms < PING_FAST_MS ? "fast" : ms < PING_MID_MS ? "mid" : "slow"

const STATES: Record<string, [string, string]> = {
  Running: ["Connected", GREEN],
  Stopped: ["Off", DIM],
  Starting: ["Connecting", YELLOW],
  NeedsLogin: ["Logged out", RED],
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

// The whole list takes focus, not a row, and GTK would scroll to its top each time
const ownScrolling = (scroller: Gtk.ScrolledWindow) => {
  const viewport = scroller.get_child()
  if (viewport instanceof Gtk.Viewport) viewport.set_scroll_to_focus(false)
  else console.error("tailscale: list has no viewport, focus will scroll it to the top")
}

// A just-opened list's scroll range settles over a few frames, so centring repeats this many frames
const CENTER_FRAMES = 15
const MOVE_FRAMES = 2

// Scrolls the row the arrows are on into view: centred (opening), or just enough to show it (moving)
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
        if (c.has_css_class("cursor")) row = c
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

function Track({ on }: { on: Accessor<boolean> }) {
  return (
    // hexpand false stops the knob's expand spreading up and stretching the switch
    <box cssClasses={on((o) => (o ? ["track", "on"] : ["track"]))} valign={Gtk.Align.CENTER} hexpand={false}>
      <box cssClasses={["knob"]} hexpand halign={on((o) => (o ? Gtk.Align.END : Gtk.Align.START))} />
    </box>
  )
}

// Colours are set in the markup, as the open pill's label colour would win over the stylesheet
// Everything tab lands on has the "stop" class, and a name for the footer's hints
function Toggle() {
  const state = backend((b) => STATES[b] ?? [b, DIM])
  return (
    <box spacing={10}>
      <label useMarkup label={state(([label, color]) => colored(label, color))} />
      <button cursor={pointer} cssClasses={["stop", "switch"]} onClicked={toggleRunning} name="switch">
        <Track on={running} />
      </button>
    </box>
  )
}

function DeviceRow({ device }: { device: Device }) {
  const [copied, setCopied] = createState(false)
  return (
    <box cssClasses={device.online ? ["device", "on"] : ["device"]} spacing={12}>
      <box cssClasses={["dot"]} valign={Gtk.Align.CENTER} />
      <label hexpand xalign={0} ellipsize={Pango.EllipsizeMode.END} useMarkup label={colored(device.name, device.online ? TEXT : DIM, true)} />
      <label cssClasses={["ip"]} useMarkup label={colored(device.ip || "no address", device.online ? DIM : FAINT)} />
      <button
        cursor={pointer}
        cssClasses={["stop", "copy"]}
        name="copy"
        valign={Gtk.Align.CENTER}
        sensitive={device.ip !== ""}
        onClicked={() => {
          copyText(device.ip)
          setCopied(true)
          GLib.timeout_add(GLib.PRIORITY_DEFAULT, COPIED_MS, () => (setCopied(false), GLib.SOURCE_REMOVE))
        }}
      >
        <label useMarkup label={copied((c) => colored(c ? `${ICON_CHECK} Copied` : `${ICON_COPY} Copy IP`, device.online ? TEXT : FAINT))} />
      </button>
    </box>
  )
}

function ExitNodeSwitch() {
  const on = exitNode((n) => n !== null)
  return (
    <button name="exit-node" visible={running} cursor={pointer} cssClasses={["stop", "exit-node"]} onClicked={() => toggleExitNode()}>
      <box spacing={10}>
        <label hexpand xalign={0} useMarkup label={colored("Use Exit Node", TEXT, true)} />
        <label useMarkup label={on((o) => (o ? colored("On", GREEN) : colored("Off", DIM)))} />
        <Track on={on} />
      </box>
    </button>
  )
}

export function TailscalePanel() {
  const [filter, setFilter] = createState("")
  // The country whose cities are shown, and the one the arrows are on
  const [countryKey, setCountryKey] = createState("")
  const [cursorKey, setCursorKey] = createState("")
  const [cityIndex, setCityIndex] = createState(0)
  // Name of the stop that has focus
  const [focused, setFocused] = createState("")
  const [countriesFocused, setCountriesFocused] = createState(false)
  const [citiesFocused, setCitiesFocused] = createState(false)

  const query = filter((f) => f.trim().toLowerCase())
  const rows = createComputed(() => filterCountries(countries(), query()))
  const keys = createComputed(() => rows().map((r) => r.name))
  // The lists are only there while an exit node is on
  const picking = createComputed(() => running() && exitNode() !== null)
  // The selection falls to the first match when a filter hides it
  const selected = createComputed(() => (keys().includes(countryKey()) ? countryKey() : (keys()[0] ?? "")))
  const countryCursor = createComputed(() => (keys().includes(cursorKey()) ? cursorKey() : selected()))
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
    setCursorKey(key)
    const list = rows.peek().find((r) => r.name === key)?.cities ?? []
    const current = exitNode.peek()
    setCityIndex(Math.max(0, list.findIndex((c) => c.key === current?.key)))
  }

  selected.subscribe(() => {
    if (!picking.peek()) return
    pingCountry(selected.peek())
    revealSelected(cityScroller)
  })
  countryCursor.subscribe(() => revealSelected(countryScroller))
  cityCursor.subscribe(() => revealSelected(cityScroller))

  const moveCountry = (step: number) => {
    const list = keys.peek()
    const next = list[list.indexOf(countryCursor.peek()) + step]
    if (next) setCursorKey(next)
  }

  const moveCity = (step: number) => {
    const next = cityCursor.peek() + step
    if (next >= 0 && next < cities.peek().length) setCityIndex(next)
  }

  // Both lists on the exit node in use, scrolled to the middle
  const showExitNode = () => {
    const node = exitNode.peek()
    if (!node || !picking.peek()) return
    selectCountry(node.country)
    pingCountry(node.country)
    revealSelected(countryScroller, true)
    revealSelected(cityScroller, true)
  }
  picking.subscribe(() => (picking.peek() ? showExitNode() : setFilter("")))

  // The stop that has focus
  const focusedStop = (panel: Gtk.Widget) => {
    let widget = (panel.get_root() as Gtk.Root | null)?.get_focus() ?? null
    if (!widget?.is_ancestor(panel)) return null
    while (widget && widget !== panel && !widget.has_css_class("stop")) widget = widget.get_parent()
    return widget === panel ? null : widget
  }

  // tab goes round every stop, the arrows end at the first and last
  const moveFocus = (panel: Gtk.Widget, step: number, wrap = false) => {
    const stops = findStops(panel).filter((w) => w !== cityList || cities.peek().length > 0)
    const from = focusedStop(panel)
    const at = from ? stops.indexOf(from) : -1
    if (at < 0) return stops.at(step > 0 ? 0 : -1)?.grab_focus()
    stops[wrap ? (at + step + stops.length) % stops.length : at + step]?.grab_focus()
  }

  const inLists = createComputed(() => countriesFocused() || citiesFocused())
  // What enter does on the focused stop
  const action = createComputed(() => {
    if (focused() === "copy") return "copy"
    const on = focused() === "exit-node" ? exitNode() !== null : running()
    return on ? "turn off" : "turn on"
  })

  return (
    <box
      cssClasses={["tailscale-panel"]}
      orientation={Gtk.Orientation.VERTICAL}
      $={(self) => {
        let watched = false
        // Opens on the exit node in use, or on what turns it (or Tailscale) on
        self.connect("map", () => {
          setFilter("")
          showExitNode()
          if (picking.peek()) countryList.grab_focus()
          else findStops(self).find((w) => w.get_name() === (running.peek() ? "exit-node" : "switch"))?.grab_focus()
          const place = () => `${countryCursor.peek()} ${cityCursor.peek()}`
          const opened = place()
          // Unless the selection has been moved meanwhile
          loadExitNodes().then(() => place() === opened && showExitNode())
          const root = self.get_root() as Gtk.Window | null
          setFocused(focusedStop(self)?.get_name() ?? "")
          if (watched || !root) return
          watched = true
          root.connect("notify::focus-widget", () => setFocused(focusedStop(self)?.get_name() ?? ""))
        })
      }}
    >
      <Gtk.EventControllerKey
        propagationPhase={Gtk.PropagationPhase.CAPTURE}
        onKeyPressed={(ctl, keyval, _code, state) => {
          const panel = ctl.get_widget()!
          if (keyval === Gdk.KEY_Tab) return moveFocus(panel, 1, true), true
          if (keyval === Gdk.KEY_ISO_Left_Tab) return moveFocus(panel, -1, true), true
          // The lists handle their own arrows
          const inList = countriesFocused.peek() || citiesFocused.peek()
          if (keyval === Gdk.KEY_Down && !inList) return moveFocus(panel, 1), true
          if (keyval === Gdk.KEY_Up && !inList) return moveFocus(panel, -1), true
          if (keyval === Gdk.KEY_Escape && filter.peek()) return setFilter(""), true
          if (keyval === Gdk.KEY_BackSpace && filter.peek()) return setFilter((f) => f.slice(0, -1)), true
          if (state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK)) return false
          // Typing anywhere filters; a space only once there's something to filter
          const ch = String.fromCodePoint(Gdk.keyval_to_unicode(keyval) || 0)
          if (!/^[\p{L}\p{N} ,.'-]$/u.test(ch) || (ch === " " && !filter.peek())) return false
          if (!picking.peek()) return false
          setFilter((f) => f + ch)
          countryList.grab_focus()
          return true
        }}
      />

      <box cssClasses={["header"]} spacing={8}>
        <label hexpand xalign={0} useMarkup label={colored("Tailscale", YELLOW, true)} />
        <Toggle />
      </box>

      <label cssClasses={["section"]} xalign={0} useMarkup label={colored("Devices", YELLOW, true)} />
      <box orientation={Gtk.Orientation.VERTICAL}>
        <For each={devices} id={(d) => `${d.name} ${d.ip} ${d.online}`}>{(device) => <DeviceRow device={device} />}</For>
      </box>

      <label cssClasses={["section"]} xalign={0} useMarkup label={colored("Exit Node", YELLOW, true)} />
      <ExitNodeSwitch />
      <label
        cssClasses={["empty"]}
        visible={running((r) => !r)}
        xalign={0}
        useMarkup
        label={colored("Turn Tailscale on to pick an exit node.", DIM)}
      />
      <box cssClasses={["picker"]} visible={picking} homogeneous>
        <box cssClasses={["column", "countries"]} orientation={Gtk.Orientation.VERTICAL}>
          <label cssClasses={["column-title"]} xalign={0.5} useMarkup label={colored("Country", YELLOW, true)} />
          <Gtk.ScrolledWindow
            cssClasses={["list"]}
            hscrollbarPolicy={Gtk.PolicyType.NEVER}
            overlayScrolling={false}
            propagateNaturalHeight
            minContentHeight={LIST_PX}
            maxContentHeight={LIST_PX}
            $={(self) => (ownScrolling(self), (countryScroller = self))}
          >
            <box
              name="countries"
              cssClasses={countriesFocused((f) => (f ? ["stop", "rows", "focused"] : ["stop", "rows"]))}
              orientation={Gtk.Orientation.VERTICAL}
              focusable
              $={(self) => (countryList = self)}
            >
              <Gtk.EventControllerFocus onEnter={() => (setCountriesFocused(true), revealSelected(countryScroller))} onLeave={() => (setCountriesFocused(false), setCursorKey(selected.peek()))} />
              <Gtk.EventControllerKey
                onKeyPressed={(_ctl, keyval) => {
                  if (keyval === Gdk.KEY_Down) return moveCountry(1), true
                  if (keyval === Gdk.KEY_Up) return moveCountry(-1), true
                  if (keyval === Gdk.KEY_Right ) return cityList.grab_focus(), true
                  if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter)
                    return selectCountry(countryCursor.peek()), cityList.grab_focus(), true
                  return false
                }}
              />
              <For each={keys}>
                {(key) => {
                  const isSelected = selected((s) => s === key)
                  const isCursor = countryCursor((c) => c === key)
                  const count = rows((r) => r.find((c) => c.name === key)?.cities.length ?? 0)
                  const inUse = exitNode((n) => n?.country === key)
                  return (
                    <button
                      cursor={pointer}
                      focusable={false}
                      cssClasses={createComputed(() => ["row", ...(isSelected() ? ["selected"] : []), ...(isCursor() ? ["cursor"] : [])])}
                      onClicked={() => {
                        selectCountry(key)
                        countryList.grab_focus()
                      }}
                    >
                      <box spacing={8}>
                        <label
                          hexpand
                          xalign={0}
                          maxWidthChars={LABEL_CHARS}
                          ellipsize={Pango.EllipsizeMode.END}
                          useMarkup
                          label={createComputed(() => marked(key, query(), TEXT, isSelected()))}
                        />
                        <label
                          useMarkup
                          label={createComputed(() => colored(`${count()}${inUse() ? ` ${ICON_CHECK}` : ""}`, DIM))}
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
          <Gtk.ScrolledWindow
            cssClasses={["list"]}
            hscrollbarPolicy={Gtk.PolicyType.NEVER}
            overlayScrolling={false}
            propagateNaturalHeight
            minContentHeight={LIST_PX}
            maxContentHeight={LIST_PX}
            $={(self) => (ownScrolling(self), (cityScroller = self))}
          >
            <box
              name="cities"
              cssClasses={citiesFocused((f) => (f ? ["stop", "rows", "focused"] : ["stop", "rows"]))}
              orientation={Gtk.Orientation.VERTICAL}
              focusable
              $={(self) => (cityList = self)}
            >
              <Gtk.EventControllerFocus onEnter={() => (setCitiesFocused(true), revealSelected(cityScroller))} onLeave={() => setCitiesFocused(false)} />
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
                  const isCursor = createComputed(() => cityCursor() === index())
                  const inUse = exitNode((n) => n?.key === city.key)
                  return (
                    <button
                      cursor={pointer}
                      focusable={false}
                      cssClasses={createComputed(() => ["row", ...(inUse() ? ["selected"] : []), ...(isCursor() ? ["cursor"] : [])])}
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
                          label={createComputed(() => marked(city.city, query(), TEXT, inUse()))}
                        />
                        <label
                          useMarkup
                          label={createComputed(() => {
                            const ms = pings().get(city.key)
                            const text = ms === undefined ? "…" : ms === null ? "—" : `${ms} ms`
                            const mark = inUse() ? ` ${ICON_CHECK}` : ""
                            return colored(text + mark, DIM)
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
        <box spacing={14} visible={inLists}>
          <Hint keys={["tab"]} label="next" />
          <Hint keys={["arrows"]} label="move" />
          <Hint keys={["⏎"]} label="use" />
        </box>
        <box spacing={14} visible={inLists((l) => !l)}>
          <box>
            <With value={action}>{(label) => <Hint keys={["⏎"]} label={label} />}</With>
          </box>
          <Hint keys={["tab"]} label="next" />
          <Hint keys={["esc"]} label="close" />
        </box>
        <label hexpand xalign={1} visible={picking} useMarkup label={colored("type to filter", DIM)} />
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

// Everything in the panel tab can land on right now, in the order it's shown
const findStops = (from: Gtk.Widget): Gtk.Widget[] => {
  const found: Gtk.Widget[] = []
  for (let c = from.get_first_child(); c; c = c.get_next_sibling()) {
    if (!c.get_mapped() || !c.get_sensitive()) continue
    if (c.has_css_class("stop")) found.push(c)
    else found.push(...findStops(c))
  }
  return found
}
