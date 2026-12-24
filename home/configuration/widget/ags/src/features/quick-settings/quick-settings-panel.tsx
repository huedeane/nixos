// Libraries
import { createComputed, createState } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import GLib from "gi://GLib"

// Project
import { hints } from "@lib/hints"
import type { Keys } from "@lib/hints"
import { STEP } from "@lib/step"
import { pointer } from "@lib/utils"
import { keepOpenOnEsc } from "@shared/service/popover"
import { changeVolume, level, toggleMuted } from "./service/audio"
import type { Kind } from "./service/audio"
import { bluetoothOn, refreshDevices, searching, setSearch, toggleBluetooth, addresses } from "./service/bluetooth"
import { askingFor, looking, refreshNetworks, scan, setAskingFor, setFailed, ssids, toggleWifi, wifiOn } from "./service/wifi"
import { brightness, refreshMonitors, setBrightness } from "./service/brightness"
import { battery, powerMode, refreshSystem } from "./service/system"
import { capture, TARGETS } from "./service/capture"
import { refreshWired, wired } from "./service/wired"
import { batteryIcon, ICON } from "./icons"
import type { Nav, Page } from "./parts"
import BluetoothPage from "./bluetooth-page"
import CapturePage from "./capture-page"
import HomePage from "./home-page"
import PowerModePage from "./power-mode-page"
import PowerPage from "./power-page"
import RefreshIcon from "./refresh-icon"
import WifiPage from "./wifi-page"

// Styles
import style from "./style/quick-settings-panel.scss"

app.apply_css(style)

const TITLES: Record<Page, string> = {
  home: "",
  wifi: "Network",
  bluetooth: "Bluetooth",
  "power-mode": "Power Mode",
  power: "Power",
  shot: "Screenshot",
  record: "Record",
}

// The home page's stops by row, for the arrows; tab goes through them in the same order
const GRID = [
  ["output-mute", "output", "output-devices"],
  ["input-mute", "input", "input-devices"],
  ["brightness"],
  ["wifi", "bluetooth"],
  ["power-mode", "night-light"],
  ["keep-awake", "dnd"],
  ["shot", "record", "settings", "lock", "power"],
]
const SLIDERS = ["output", "input", "brightness"]
// Output or Input, whichever row the stop is in
const kindOf = (name: string) => name.match(/^(output|input)(-|$)/)?.[1] as Kind | undefined
const DETAILS = ["wifi", "bluetooth", "power-mode"]

const REFRESH_S = 2
const LOW_BATTERY = 0.15

const CLOSE: Keys[number] = ["esc", "close"]
const BACK: Keys[number] = ["esc", "back"]
const NEXT: Keys[number] = ["tab", "next"]
const PAGE_HINTS: Record<Exclude<Page, "home">, Keys> = {
  wifi: [["↑ ↓", "move"], ["⏎", "connect"], ["r", "refresh"], ["space", "Wi-Fi on/off"], BACK],
  bluetooth: [["↑ ↓", "move"], ["⏎", "connect"], ["r", "refresh"], ["space", "on/off"], BACK],
  "power-mode": [NEXT, ["↑ ↓", "move"], ["⏎", "pick"], BACK],
  power: [NEXT, ["↑ ↓", "move"], ["⏎", "select"], BACK],
  shot: [NEXT, ["↑ ↓", "move"], ["⏎", "capture"], ["1 2 3", "pick"], BACK],
  record: [NEXT, ["↑ ↓", "move"], ["⏎", "start"], ["1 2 3", "pick"], BACK],
}
const WIFI_OFF_HINTS: Keys = [NEXT, ["⏎", "turn on"], ["space", "on/off"], BACK]
const WIRED_HINTS: Keys = [["↑ ↓", "move"], ["⏎", "use"], ["space", "Wi-Fi on/off"], BACK]
const PASSWORD_HINTS: Keys = [["⏎", "connect"], ["esc", "cancel"]]

// "3h 10m", "40m"
const duration = (seconds: number) => {
  const minutes = Math.round(seconds / 60)
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`
}

function BatteryStatus() {
  const low = createComputed(() => !battery.charging() && battery.percentage() <= LOW_BATTERY)
  const time = createComputed(() => {
    if (battery.charging()) return battery.toFull() > 0 ? `charging, full in ${duration(battery.toFull())}` : "charging"
    if (battery.toEmpty() <= 0) return ""
    return low() ? `${duration(battery.toEmpty())} left` : duration(battery.toEmpty())
  })
  return (
    <box visible={battery.present} spacing={8} cssClasses={low((l) => (l ? ["battery-status", "low"] : ["battery-status"]))}>
      <label cssClasses={["icon"]} label={createComputed(() => (battery.charging() ? ICON.bolt : batteryIcon(battery.percentage(), false)))} />
      <label label={battery.percentage((p) => `${Math.round(p * 100)}%`)} />
      <box cssClasses={["separator"]} visible={time((t) => t !== "")} />
      <label label={time} visible={time((t) => t !== "")} />
    </box>
  )
}

// Every mapped descendant that `matches`, in the order they're shown
const collect = (from: Gtk.Widget, matches: (w: Gtk.Widget) => boolean): Gtk.Widget[] => {
  const found: Gtk.Widget[] = []
  for (let c = from.get_first_child(); c; c = c.get_next_sibling()) {
    if (!c.get_mapped()) continue
    if (matches(c)) found.push(c)
    else found.push(...collect(c, matches))
  }
  return found
}

const isStop = (w: Gtk.Widget) => w.has_css_class("stop") && w.get_sensitive()

export function QuickSettingsPanel({ closeThen }: { closeThen: (action: () => void) => void }) {
  const [page, setPage] = createState<Page>("home")
  const [openList, setOpenList] = createState<Kind | null>(null)
  // Name of the focused stop or device row; "" while nothing in the panel has focus
  const [focused, setFocused] = createState("")
  let panel: Gtk.Box
  let refreshTimer = 0

  const focusName = (name: string) => collect(panel, (w) => w.get_name() === name)[0]?.grab_focus() ?? false
  // After a page or list has just been shown, its widgets can take focus only on the next loop
  const later = (action: () => void) =>
    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (panel.get_mapped() && action(), GLib.SOURCE_REMOVE))

  // Name of the row each list was left on with tab
  const listPlace = new Map<Gtk.Widget, string>()

  const leavePage = () => {
    listPlace.clear()
    setSearch(false)
    setAskingFor("")
    setFailed("")
  }
  const nav: Nav = {
    open: (next) => {
      leavePage()
      setOpenList(null)
      if (next === "wifi") refreshNetworks(true), scan()
      if (next === "bluetooth") refreshDevices(true)
      setPage(next)
      const first = next === "power-mode" ? `mode-${powerMode.peek()}` : next === "power" ? "lock-now" : next === "shot" || next === "record" ? `${next}-area` : "switch"
      later(() => focusName(first))
    },
    back: () => {
      const from = page.peek()
      leavePage()
      setPage("home")
      later(() => focusName(from))
    },
    closeThen,
  }

  const deviceRows = (kind: Kind) => collect(panel, (w) => w.get_name() === `device-${kind}`)
  const foldList = () => {
    const kind = openList.peek()
    setOpenList(null)
    if (kind) focusName(`${kind}-devices`)
  }
  // Opens one list at a time, with focus on the device in use
  const toggleList = (kind: Kind) => {
    if (openList.peek() === kind) return foldList()
    setOpenList(kind)
    later(() => {
      const rows = deviceRows(kind)
      ;(rows.find((row) => row.has_css_class("filled")) ?? rows[0])?.grab_focus()
    })
  }

  // The stop, device row or password entry that has focus
  const focusedWidget = () => {
    let widget = panel.get_root()?.get_focus() ?? null
    if (!widget?.is_ancestor(panel)) return null
    while (widget && widget !== panel) {
      if (widget.has_css_class("stop") || widget.has_css_class("device") || widget instanceof Gtk.Entry) return widget
      widget = widget.get_parent()
    }
    return null
  }

  const step = (by: number, wrap: boolean, from = focusedWidget()) => {
    const stops = collect(panel, isStop)
    const at = from ? stops.indexOf(from) : -1
    if (at < 0) return stops.at(by > 0 ? 0 : -1)?.grab_focus()
    const next = at + by
    stops[wrap ? (next + stops.length) % stops.length : Math.max(0, Math.min(next, stops.length - 1))]?.grab_focus()
  }

  // The list a row is in (networks, devices, choices), if any
  const listOf = (widget: Gtk.Widget) => {
    for (let w = widget.get_parent(); w && w !== panel; w = w.get_parent())
      if (w.has_css_class("list") || w.has_css_class("rows")) return w
    return null
  }

  // On the other pages a list is one stop for tab, and the arrows move inside it
  const tabPage = (by: number) => {
    const from = focusedWidget()
    const left = from && listOf(from)
    if (left) listPlace.set(left, from.get_name())
    const groups: { list: Gtk.Widget | null; stops: Gtk.Widget[] }[] = []
    for (const stop of collect(panel, isStop)) {
      const list = listOf(stop)
      const last = groups.at(-1)
      if (list && last?.list === list) last.stops.push(stop)
      else groups.push({ list, stops: [stop] })
    }
    const at = groups.findIndex(({ stops }) => stops.some((stop) => stop === from))
    const next = groups.at(at < 0 ? (by > 0 ? 0 : -1) : (at + by) % groups.length)
    if (!next) return
    // Back to the row it was left on, else the one in use
    const place = next.list && listPlace.get(next.list)
    const row = next.stops.find((s) => s.get_name() === place) ?? next.stops.find((s) => s.has_css_class("filled")) ?? next.stops[0]
    row.grab_focus()
  }

  const tab = (by: number) => {
    if (page.peek() !== "home") return tabPage(by)
    const kind = openList.peek()
    const inList = kind !== null && focusedWidget()?.has_css_class("device")
    if (kind && inList) {
      foldList()
      if (by > 0) step(1, true)
      return
    }
    // From the ▾ of an open list, tab goes into the list
    if (kind && by > 0 && focused.peek() === `${kind}-devices`) return deviceRows(kind)[0]?.grab_focus()
    step(by, true)
  }

  // The home page's rows, without what this machine doesn't have
  const grid = () => {
    const shown = new Set(collect(panel, isStop).map((w) => w.get_name()))
    return GRID.map((row) => row.filter((name) => shown.has(name))).filter((row) => row.length > 0)
  }

  const moveVertical = (by: number) => {
    const widget = focusedWidget()
    if (widget?.has_css_class("device")) {
      const rows = deviceRows(openList.peek()!)
      return rows[rows.indexOf(widget) + by]?.grab_focus()
    }
    const rows = grid()
    const at = rows.findIndex((row) => row.includes(focused.peek()))
    if (at < 0) return step(by, false)
    const row = rows[at]
    const next = rows[at + by]
    if (!next) return
    const column = row.indexOf(focused.peek())
    const slider = next.find((name) => SLIDERS.includes(name))
    // Icon to icon and ▾ to ▾, everything else to the slider
    if (slider) return focusName(kindOf(row[0]) && kindOf(slider) ? next[column] : slider)
    // Rows have different lengths, so keep roughly the same place across; a slider counts as the left
    const place = SLIDERS.includes(row[column]) || row.length === 1 ? 0 : column / (row.length - 1)
    focusName(next[Math.round(place * (next.length - 1))])
  }

  const moveHorizontal = (by: number) => {
    const name = focused.peek()
    if (name === "output" || name === "input") return changeVolume(name, by * STEP)
    if (name === "brightness") return setBrightness(brightness.peek() + by * STEP)
    // From the ▾ into its device list, opening it if needed
    const kind = kindOf(name)
    if (by > 0 && kind && name.endsWith("-devices")) return openList.peek() === kind ? deviceRows(kind)[0]?.grab_focus() : toggleList(kind)
    if (by > 0 && DETAILS.includes(name)) return nav.open(name as Page)
    const row = grid().find((r) => r.includes(name))
    const next = row?.[row.indexOf(name) + by]
    if (next) focusName(next)
  }

  // GTK's own Enter waits 250 ms before it clicks
  const press = () => {
    const widget = focusedWidget()
    const name = focused.peek()
    if (name === "output" || name === "input") toggleList(name)
    else if (widget instanceof Gtk.Button) widget.emit("clicked")
  }

  const onHomeKey = (keyval: number) => {
    if (keyval === Gdk.KEY_Left) return moveHorizontal(-1), true
    if (keyval === Gdk.KEY_Right) return moveHorizontal(1), true
    if (keyval === Gdk.KEY_Down) return moveVertical(1), true
    if (keyval === Gdk.KEY_Up) return moveVertical(-1), true
    if (keyval === Gdk.KEY_space) return press(), true
    const kind = kindOf(focused.peek())
    if (kind && (keyval === Gdk.KEY_m || keyval === Gdk.KEY_M)) return toggleMuted(kind), true
    if (keyval !== Gdk.KEY_Escape || !openList.peek()) return false
    keepOpenOnEsc()
    foldList()
    return true
  }

  // Looks for networks or devices again
  const refreshPage = () => {
    if (page.peek() === "wifi") scan()
    else if (page.peek() === "bluetooth" && bluetoothOn.peek()) setSearch(true)
  }

  const onPageKey = (keyval: number) => {
    const at = page.peek()
    const target = TARGETS[Number(String.fromCodePoint(Gdk.keyval_to_unicode(keyval))) - 1]
    if (target && (at === "shot" || at === "record")) return nav.closeThen(() => capture[at](target)), true
    if (keyval === Gdk.KEY_Escape) return keepOpenOnEsc(), nav.back(), true
    if (keyval === Gdk.KEY_r || keyval === Gdk.KEY_R) return refreshPage(), true
    // ← → only go between Back and the settings button next to it
    if (keyval === Gdk.KEY_Left) return focused.peek() === "settings" && focusName("back"), true
    if (keyval === Gdk.KEY_Right) return focused.peek() === "back" && step(1, false), true
    if (keyval === Gdk.KEY_Down) return step(1, false), true
    if (keyval === Gdk.KEY_Up) return step(-1, false), true
    if (keyval !== Gdk.KEY_space) return false
    if (page.peek() === "wifi") toggleWifi()
    else if (page.peek() === "bluetooth") toggleBluetooth()
    else press()
    return true
  }

  const onKey = (keyval: number, shift: boolean) => {
    // Typing a password: only Esc is ours
    if (focusedWidget() instanceof Gtk.Entry) {
      if (keyval !== Gdk.KEY_Escape) return false
      const ssid = askingFor.peek()
      keepOpenOnEsc()
      setAskingFor("")
      focusName(`network-${ssid}`)
      return true
    }
    if (keyval === Gdk.KEY_Tab) return tab(shift ? -1 : 1), true
    if (keyval === Gdk.KEY_ISO_Left_Tab) return tab(-1), true
    if (keyval === Gdk.KEY_Return || keyval === Gdk.KEY_KP_Enter) return press(), true
    return page.peek() === "home" ? onHomeKey(keyval) : onPageKey(keyval)
  }

  const muted = { output: level("output").muted, input: level("input").muted }
  const footer = createComputed((): Keys => {
    const at = page()
    const name = focused()
    if (at === "wifi" && askingFor()) return PASSWORD_HINTS
    if (at === "wifi" && !wifiOn()) return wired() ? WIRED_HINTS : WIFI_OFF_HINTS
    if (at !== "home") return PAGE_HINTS[at]
    if (name.startsWith("device-")) return [["↑ ↓", "move"], ["⏎", "use"], ["esc", "fold"]]
    const kind = kindOf(name)
    const mute = kind && muted[kind]() ? "unmute" : "mute"
    if (name.endsWith("-mute")) return [["⏎", mute], ["tab", "slider"], CLOSE]
    if (name.endsWith("-devices")) return [["→", "expand"], ["m", mute], ["tab", "next"], CLOSE]
    if (name === "wifi") return [["tab", "next"], ["⏎", "toggle Wi-Fi"], ["→", "expand"], CLOSE]
    if (name === "brightness") return [["← →", "brightness"], ["tab", "next"], CLOSE]
    if (kind) return [["← →", muted[kind]() ? "volume (unmutes)" : "volume"], ["m", mute], ["tab", "next"], CLOSE]
    return [["tab", "next"], ["arrows", "move"], ["⏎", "toggle"], ["→", "expand"], CLOSE]
  })

  // A list that gains or loses rows re-adds them all, which drops focus: put it back where it was
  const keepFocus = () => {
    const name = focused.peek()
    if (name && page.peek() !== "home") later(() => focusedWidget() || focusName(name) || focusName("switch"))
  }
  ssids.subscribe(keepFocus)
  addresses.subscribe(keepFocus)

  const refresh = () => {
    refreshSystem()
    refreshWired()
    if (page.peek() === "wifi") refreshNetworks()
    if (page.peek() === "bluetooth") refreshDevices()
  }

  return (
    <box
      cssClasses={["quick-settings-panel"]}
      orientation={Gtk.Orientation.VERTICAL}
      focusable
      $={(self) => {
        panel = self
        let watched = false
        self.connect("map", () => {
          setPage("home")
          setOpenList(null)
          // Focus on the panel itself, so the first tab lands on the first icon
          self.grab_focus()
          ;(self.get_root() as Gtk.Window | null)?.set_focus_visible(false)
          refresh()
          refreshMonitors()
          refreshDevices(true)
          refreshTimer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_S, () => (refresh(), GLib.SOURCE_CONTINUE))
          const root = self.get_root() as Gtk.Window | null
          if (watched || !root) return
          watched = true
          root.connect("notify::focus-widget", () => setFocused(focusedWidget()?.get_name() ?? ""))
        })
        self.connect("unmap", () => {
          if (refreshTimer) GLib.source_remove(refreshTimer)
          refreshTimer = 0
          setFocused("")
          leavePage()
        })
      }}
    >
      <Gtk.EventControllerKey
        propagationPhase={Gtk.PropagationPhase.CAPTURE}
        onKeyPressed={(_ctl, keyval, _code, state) => {
          if (state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK)) return false
          // Handling the keys here skips GTK's own switch to showing focus rings
          ;(panel.get_root() as Gtk.Window | null)?.set_focus_visible(true)
          return onKey(keyval, (state & Gdk.ModifierType.SHIFT_MASK) !== 0)
        }}
      />

      <box cssClasses={["header"]} spacing={8}>
        <label
          cssClasses={["title"]}
          hexpand
          xalign={0}
          label={page((p) => (p === "home" ? "Quick Settings" : `Quick Settings › ${TITLES[p]}`))}
        />
        <box visible={page((p) => p === "home")}>
          <BatteryStatus />
        </box>
        <button
          name="refresh"
          visible={createComputed(() => (page() === "wifi" && wifiOn()) || (page() === "bluetooth" && bluetoothOn()))}
          valign={Gtk.Align.CENTER}
          cursor={pointer}
          cssClasses={["stop", "refresh"]}
          onClicked={refreshPage}
        >
          <RefreshIcon busy={createComputed(() => (page() === "wifi" ? looking() : page() === "bluetooth" && searching()))} />
        </button>
      </box>

      <box visible={page((p) => p === "home")} orientation={Gtk.Orientation.VERTICAL}>
        <HomePage nav={nav} openList={openList} toggleList={toggleList} foldList={foldList} />
      </box>
      <box visible={page((p) => p === "wifi")} orientation={Gtk.Orientation.VERTICAL}>
        <WifiPage nav={nav} />
      </box>
      <box visible={page((p) => p === "bluetooth")} orientation={Gtk.Orientation.VERTICAL}>
        <BluetoothPage nav={nav} />
      </box>
      <box visible={page((p) => p === "power-mode")} orientation={Gtk.Orientation.VERTICAL}>
        <PowerModePage nav={nav} />
      </box>
      <box visible={page((p) => p === "power")} orientation={Gtk.Orientation.VERTICAL}>
        <PowerPage nav={nav} focused={focused} />
      </box>
      <box visible={page((p) => p === "shot")} orientation={Gtk.Orientation.VERTICAL}>
        <CapturePage nav={nav} kind="shot" />
      </box>
      <box visible={page((p) => p === "record")} orientation={Gtk.Orientation.VERTICAL}>
        <CapturePage nav={nav} kind="record" />
      </box>

      <label cssClasses={["footer"]} xalign={0} useMarkup label={footer(hints)} />
    </box>
  )
}
