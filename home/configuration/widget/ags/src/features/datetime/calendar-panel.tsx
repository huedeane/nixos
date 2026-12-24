// Libraries
import { createComputed, For } from "ags"
import type { Accessor } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import Pango from "gi://Pango"
import app from "ags/gtk4/app"

// Project
import { colored, pointer } from "@lib/utils"
import { palette } from "@lib/palette"
import { closePopups } from "@shared/service/popover"
import {
  accentOf, calendars, chip, current, days, entriesOn, error, groups, hidden, jumps, month, monthCount, move, moveFocus,
  next, nextView, now, openInBrowser, select, selected, start, status, step, synced, today, toggleHidden, view,
  week, weekDays, weekEntriesOn, weekGroups, zone,
} from "./service/calendar-panel"
import type { Entry, Group, View, Zone } from "./service/calendar-panel"

// Styles
import style from "./style/calendar-panel.scss"

app.apply_css(style)

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]
const WEEKS = 6
const MAX_DOTS = 3
const SCROLL_MS = 250
const SWITCH = ["space", "month / week"]
// "1-4", or nothing without calendars
const toggleHint = (count: number) => (count ? [[count > 1 ? `1-${Math.min(count, 9)}` : "1", "toggle calendar"]] : [])
const hints = (count: number): Record<View, string[][]> => ({
  month: [["arrows", "move"], ["tab", "next"], ["⏎", "open"], SWITCH, ...toggleHint(count), ["< >", "month"], ["esc", "close"]],
  week: [["← →", "day"], ["↑ ↓", "event"], ["⏎", "open"], SWITCH, ...toggleHint(count), ["< >", "week"], ["esc", "close"]],
})

const { text: TEXT, subtext0: SUBTEXT, overlay1: DIM, surface2: FAINT, mantle: MANTLE, yellow: YELLOW } = palette
const VERTICAL = Gtk.Orientation.VERTICAL

const format = (ms: number, pattern: string) => GLib.DateTime.new_from_unix_local(ms / 1000).format(pattern) ?? ""
const plural = (count: number) => `${count} event${count === 1 ? "" : "s"}`

const Dots = ({ entries }: { entries: Accessor<Entry[]> }) => (
  <box cssClasses={["dots"]} halign={Gtk.Align.CENTER} spacing={3}>
    <For each={entries}>{(entry) => <box cssClasses={["dot", entry.accent]} />}</For>
  </box>
)

// today is filled, the selected day outlined, and the ring is where the keyboard is
const dayClasses = (ms: number, isToday: boolean) => [
  "day",
  ...(isToday ? ["today"] : []),
  ...(ms !== selected() ? [] : zone() === "days" ? ["ring"] : ["selected"]),
]

function Cell({ index }: { index: number }) {
  const day = days((d) => d[index])
  const isToday = createComputed(() => day().ms === today() && day().inMonth)
  const dots = createComputed(() => entriesOn(day().ms).slice(0, MAX_DOTS))

  return (
    <button
      cursor={pointer}
      focusable={false}
      hexpand
      cssClasses={createComputed(() => [
        ...dayClasses(day().ms, isToday()),
        ...(day().inMonth ? [] : ["outside"]),
      ])}
      onClicked={() => select(day.get().ms)}
    >
      <box orientation={VERTICAL} valign={Gtk.Align.CENTER} spacing={6}>
        <label
          useMarkup
          label={createComputed(() => {
            const { date, inMonth, weekend } = day()
            return colored(`${date}`, isToday() ? MANTLE : !inMonth ? FAINT : weekend ? DIM : TEXT, isToday())
          })}
        />
        <Dots entries={dots} />
      </box>
    </button>
  )
}

// "November 2026" and the week number, above both views
function Title() {
  return (
    <box cssClasses={["title"]}>
      <label
        cssClasses={["name"]}
        hexpand
        xalign={0}
        useMarkup
        label={month((m) => `${colored(format(m, "%B"), TEXT, true)} ${colored(`${new Date(m).getFullYear()}`, DIM)}`)}
      />
      <label valign={Gtk.Align.END} useMarkup label={week((w) => colored(`week ${w}`, DIM))} />
    </box>
  )
}

// The calendars, each one switched on or off by its number, Enter or a click
function Toggles() {
  return (
    <box spacing={8} hexpand>
      <For each={calendars}>
        {(calendar, index) => {
          const off = hidden((h) => h.has(calendar.href))
          return (
            <button
              cursor={pointer}
              focusable={false}
              valign={Gtk.Align.CENTER}
              cssClasses={createComputed(() => [
                "toggle",
                ...(off() ? ["off"] : []),
                ...(zone() === "calendars" && chip() === index() ? ["ring"] : []),
              ])}
              onClicked={() => toggleHidden(index.get())}
            >
              <box spacing={6}>
                <label useMarkup label={createComputed(() => colored(`${index() + 1}`, off() ? DIM : palette.lavender, !off()))} />
                <box cssClasses={createComputed(() => ["dot", accentOf(calendar)])} valign={Gtk.Align.CENTER} />
                <label
                  useMarkup
                  label={off((o) => (o ? `<s>${colored(calendar.name, DIM)}</s>` : colored(calendar.name, TEXT)))}
                  maxWidthChars={14}
                  ellipsize={Pango.EllipsizeMode.END}
                />
              </box>
            </button>
          )
        }}
      </For>
    </box>
  )
}

function Month() {
  return (
    <box cssClasses={["month"]} orientation={VERTICAL}>
      <Title />
      <box cssClasses={["weekdays"]} homogeneous spacing={4}>
        {WEEKDAYS.map((name, i) => (
          <label useMarkup label={colored(name, i % 6 === 0 ? DIM : SUBTEXT)} />
        ))}
      </box>
      <box orientation={VERTICAL} spacing={4}>
        {Array.from({ length: WEEKS }, (_, w) => (
          <box homogeneous spacing={4}>
            {WEEKDAYS.map((_, d) => (
              <Cell index={w * 7 + d} />
            ))}
          </box>
        ))}
      </box>
      <box vexpand />
      <box cssClasses={["footer"]} spacing={14}>
        <Toggles />
      </box>
    </box>
  )
}

const open = (action: () => void) => {
  closePopups()
  action()
}

// detailed: the week view's taller rows, with the end time and a second line
function EventRow({ entry, day, past, detailed }: { entry: Entry; day: number; past: boolean; detailed: boolean }) {
  const { event, time, range, accent } = entry
  // Only while it's coming up today
  const isNext = createComputed(() => next() === event && day === today())
  const isCurrent = current((c) => c !== null && c.event === event && c.day === day)

  return (
    <box cssClasses={detailed ? ["row", "detailed"] : ["row"]}>
      <box cssClasses={["rail"]} orientation={VERTICAL}>
        <box cssClasses={["line"]} vexpand halign={Gtk.Align.CENTER} />
        <box cssClasses={["dot", accent]} halign={Gtk.Align.CENTER} />
        <box cssClasses={["line"]} vexpand halign={Gtk.Align.CENTER} />
      </box>
      <box
        cssClasses={createComputed(() => [
          "card",
          ...(isNext() ? ["next"] : []),
          ...(isCurrent() ? ["current", "ring"] : []),
        ])}
        hexpand
        cursor={pointer}
        tooltipText={[event.title, event.location].filter(Boolean).join("\n")}
      >
        <Gtk.GestureClick onReleased={() => open(() => openInBrowser(day))} />
        <label cssClasses={["time"]} xalign={0} useMarkup label={colored(detailed ? range : time, past ? DIM : SUBTEXT)} />
        <box orientation={VERTICAL} hexpand valign={Gtk.Align.CENTER} spacing={2}>
          <label
            xalign={0}
            useMarkup
            ellipsize={Pango.EllipsizeMode.END}
            label={isNext((n) => colored(event.title, n ? YELLOW : past ? DIM : TEXT, true))}
          />
          {detailed && (
            <label
              cssClasses={["detail"]}
              xalign={0}
              useMarkup
              ellipsize={Pango.EllipsizeMode.END}
              label={colored([event.calendar.name, event.location, event.reminder].filter(Boolean).join(" ┊ "), DIM)}
            />
          )}
        </box>
        <label
          cssClasses={["badge", accent]}
          valign={Gtk.Align.CENTER}
          label={event.calendar.name}
          maxWidthChars={12}
          ellipsize={Pango.EllipsizeMode.END}
        />
      </box>
    </box>
  )
}

function Nothing() {
  return (
    <box cssClasses={["row"]}>
      <box cssClasses={["rail"]} orientation={VERTICAL}>
        <box cssClasses={["line"]} vexpand halign={Gtk.Align.CENTER} />
      </box>
      <box cssClasses={["card", "nothing"]}>
        <label cssClasses={["time"]} />
        <label useMarkup label={`<i>${colored("Nothing scheduled", DIM)}</i>`} />
      </box>
    </box>
  )
}

type Register = (ms: number, widget: Gtk.Widget) => void

function DayGroup({ group, register, detailed = false }: { group: Group; register: Register; detailed?: boolean }) {
  const { ms, label, past, entries } = group
  const color = group.today ? YELLOW : past ? DIM : TEXT
  return (
    <box $={(self) => register(ms, self)} cssClasses={["group"]} orientation={VERTICAL}>
      <box cssClasses={["group-label"]} spacing={8}>
        <label
          useMarkup
          label={selected((s) => colored(label, s === ms ? YELLOW : color, !past || s === ms))}
        />
        <box cssClasses={detailed ? [] : ["dash"]} hexpand valign={Gtk.Align.CENTER} />
        <label
          useMarkup
          label={colored(entries.length ? plural(entries.length) : "free", DIM)}
        />
      </box>
      {entries.length === 0 && <Nothing />}
      {entries.map((entry) => (
        <EventRow entry={entry} day={ms} past={past} detailed={detailed} />
      ))}
    </box>
  )
}

const findCurrent = (w: Gtk.Widget): Gtk.Widget | null => {
  if (w.has_css_class("current")) return w
  for (let c = w.get_first_child(); c; c = c.get_next_sibling()) {
    const found = findCurrent(c)
    if (found) return found
  }
  return null
}

// Keeps the event the keyboard is on in view
const followCurrent = (scrolled: Gtk.ScrolledWindow, rows: () => Gtk.Widget) => {
  const reveal = () => {
    const card = current.get() && rows().get_mapped() ? findCurrent(rows()) : null
    const [ok, point] = card?.compute_point(rows(), new Graphene.Point({ x: 0, y: 0 })) ?? [false, null]
    if (!card || !ok || !point) return
    const { vadjustment } = scrolled
    // With room for the day's heading above it
    const [top, bottom] = [point.y - 34, point.y + card.get_height() + 6]
    if (top < vadjustment.value) vadjustment.value = top
    else if (bottom > vadjustment.value + vadjustment.pageSize) vadjustment.value = bottom - vadjustment.pageSize
  }
  // Once the row has been marked as the current one
  current.subscribe(() => GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (reveal(), GLib.SOURCE_REMOVE)))
}

// A list that scrolls to the selected day when asked to, and follows the event the keyboard is on
const scrollingList = () => {
  const groupOf = new Map<number, Gtk.Widget>()
  let scrolled: Gtk.ScrolledWindow
  let rows: Gtk.Widget
  let timer = 0

  const glide = (adjustment: Gtk.Adjustment, target: number) => {
    const from = adjustment.value
    const to = Math.max(0, Math.min(target, adjustment.upper - adjustment.pageSize))
    const began = GLib.get_monotonic_time()
    scrolled.add_tick_callback(() => {
      const t = Math.min(1, (GLib.get_monotonic_time() - began) / 1000 / SCROLL_MS)
      adjustment.value = from + (to - from) * (1 - (1 - t) ** 3)
      return t < 1 ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
    })
  }

  // To the selected day, or the next one with events; waits for a new month's rows to be laid out
  const scrollToSelected = () => {
    if (timer) GLib.source_remove(timer)
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 50, () => {
      timer = 0
      const shown = [...groupOf].filter(([ms, group]) => ms >= selected.get() && group.get_mapped())
      const group = shown.sort(([a], [b]) => a - b)[0]?.[1]
      const [ok, point] = group?.compute_point(rows, new Graphene.Point({ x: 0, y: 0 })) ?? [false, null]
      if (ok && point) glide(scrolled.vadjustment, point.y)
      return GLib.SOURCE_REMOVE
    })
  }

  return {
    register: (ms: number, widget: Gtk.Widget) => void groupOf.set(ms, widget),
    setRows: (self: Gtk.Widget) => void (rows = self),
    setScrolled: (self: Gtk.ScrolledWindow) => {
      scrolled = self
      jumps.subscribe(scrollToSelected)
      followCurrent(self, () => rows)
    },
  }
}

// Why a list is empty, or `otherwise` if it really is
const emptyReason = (otherwise: string) => {
  if (status() === "disconnected") return "Nextcloud isn't connected yet"
  if (status() === "loading") return "Loading…"
  if (status() === "error") return error()
  return otherwise
}

const syncedAgo = () => {
  const minutes = Math.floor((now() - synced()) / 60_000)
  return minutes < 1 ? "synced just now" : `synced ${minutes}m ago`
}

function Events() {
  const list = scrollingList()
  const message = createComputed(() => {
    return groups().length ? "" : emptyReason("Nothing this month")
  })

  return (
    <box cssClasses={["events"]} orientation={VERTICAL}>
      <box cssClasses={["title"]}>
        <label hexpand xalign={0} useMarkup label={colored("Events", YELLOW)} />
        <label
          useMarkup
          label={createComputed(() => {
            if (status() === "error" && synced()) return colored(`offline ┊ ${syncedAgo()}`, palette.red)
            return colored(status() === "ok" ? `${monthCount()} this month` : "", DIM)
          })}
        />
      </box>
      <Gtk.ScrolledWindow
        $={list.setScrolled}
        cssClasses={["list"]}
        vexpand
        focusable={false}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        vscrollbarPolicy={Gtk.PolicyType.ALWAYS}
        overlayScrolling={false}
      >
        <box $={list.setRows} cssClasses={["rows"]} orientation={VERTICAL} valign={Gtk.Align.START}>
          <label
            cssClasses={["empty"]}
            visible={message((m) => m !== "")}
            useMarkup
            label={message((m) => colored(m, DIM))}
          />
          <For each={groups}>
            {(group) => <DayGroup group={group} register={list.register} />}
          </For>
        </box>
      </Gtk.ScrolledWindow>
    </box>
  )
}

// The selected day's week as a row of days, over that week's events
function StripDay({ index }: { index: number }) {
  const ms = weekDays((d) => d[index])
  const isToday = createComputed(() => ms() === today())
  const dots = createComputed(() => weekEntriesOn(ms()).slice(0, MAX_DOTS))

  return (
    <button
      cursor={pointer}
      focusable={false}
      cssClasses={createComputed(() => dayClasses(ms(), isToday()))}
      onClicked={() => select(ms.get())}
    >
      <box orientation={VERTICAL} valign={Gtk.Align.CENTER} spacing={4}>
        <label cssClasses={["weekday"]} useMarkup label={isToday((t) => colored(WEEKDAYS[index], t ? MANTLE : DIM))} />
        <label
          useMarkup
          label={createComputed(() =>
            colored(`${new Date(ms()).getDate()}`, isToday() ? MANTLE : index % 6 === 0 ? DIM : TEXT, isToday()),
          )}
        />
        <Dots entries={dots} />
      </box>
    </button>
  )
}

function Agenda() {
  const list = scrollingList()
  const message = createComputed(() => (weekGroups().length ? "" : emptyReason("Nothing this week")))
  const count = weekGroups((groups) => new Set(groups.flatMap((g) => g.entries.map((e) => e.event))).size)

  return (
    <box cssClasses={["agenda"]} orientation={VERTICAL}>
      <Title />
      <box cssClasses={["strip"]} homogeneous spacing={6}>
        {WEEKDAYS.map((_, i) => (
          <StripDay index={i} />
        ))}
      </box>
      <Gtk.ScrolledWindow
        $={list.setScrolled}
        cssClasses={["list"]}
        focusable={false}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        overlayScrolling={false}
        propagateNaturalHeight
        maxContentHeight={320}
      >
        <box $={list.setRows} cssClasses={["rows"]} orientation={VERTICAL} valign={Gtk.Align.START}>
          <label
            cssClasses={["empty"]}
            visible={message((m) => m !== "")}
            useMarkup
            label={message((m) => colored(m, DIM))}
          />
          <For each={weekGroups}>{(group) => <DayGroup group={group} register={list.register} detailed />}</For>
        </box>
      </Gtk.ScrolledWindow>
      <box cssClasses={["footer"]} spacing={14}>
        <Toggles />
        <label
          useMarkup
          label={createComputed(() => {
            if (status() === "error" && synced()) return colored(`offline ┊ ${syncedAgo()}`, palette.red)
            return synced() ? colored(`${plural(count())} this week`, DIM) : ""
          })}
        />
      </box>
    </box>
  )
}

const VIEW_NAMES: Record<View, string> = { month: "Month", week: "Week" }

// Enter, on whatever has the focus ring
const activate = () => {
  const event = current.get()
  const openDay = () => open(() => openInBrowser(selected.get()))
  const actions: Record<Zone, () => void> = {
    previous: () => step(-1),
    view: nextView,
    next: () => step(1),
    days: openDay,
    events: () => event && open(() => openInBrowser(event.day)),
    calendars: () => toggleHidden(chip.get()),
    none: openDay,
  }
  actions[zone.get()]()
}

const KEYS: Record<number, () => void> = {
  [Gdk.KEY_Left]: () => move(-1, 0),
  [Gdk.KEY_Right]: () => move(1, 0),
  [Gdk.KEY_Up]: () => move(0, -1),
  [Gdk.KEY_Down]: () => move(0, 1),
  [Gdk.KEY_h]: () => move(-1, 0),
  [Gdk.KEY_l]: () => move(1, 0),
  [Gdk.KEY_k]: () => move(0, -1),
  [Gdk.KEY_j]: () => move(0, 1),
  [Gdk.KEY_Tab]: () => moveFocus(1),
  [Gdk.KEY_ISO_Left_Tab]: () => moveFocus(-1),
  [Gdk.KEY_Return]: () => activate(),
  [Gdk.KEY_KP_Enter]: () => activate(),
  [Gdk.KEY_Escape]: closePopups,
  [Gdk.KEY_space]: nextView,
  [Gdk.KEY_less]: () => step(-1),
  [Gdk.KEY_greater]: () => step(1),
  [Gdk.KEY_bracketleft]: () => step(-1),
  [Gdk.KEY_bracketright]: () => step(1),
}
for (let i = 0; i < 9; i++) KEYS[Gdk.KEY_1 + i] = KEYS[Gdk.KEY_KP_1 + i] = () => toggleHidden(i)

const BLOCKING = Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK

export default function CalendarPanel() {
  start()
  const nav = (name: Zone, ...more: string[]) => zone((z) => ["nav", ...more, ...(z === name ? ["ring"] : [])])

  // The panel itself holds the focus, and nothing in it can take it, so every key arrives here
  return (
    <box
      $={(self) => self.connect("map", () => self.grab_focus())}
      cssClasses={["calendar-panel"]}
      orientation={VERTICAL}
      focusable
    >
      <Gtk.EventControllerKey
        onKeyPressed={(_, keyval, _code, state) => {
          const action = state & BLOCKING ? undefined : KEYS[keyval]
          action?.()
          return action !== undefined
        }}
      />
      <box cssClasses={["header"]} spacing={8}>
        <label hexpand xalign={0} useMarkup label={colored("Calendar", YELLOW, true)} />
        <button cursor={pointer} focusable={false} cssClasses={nav("previous")} onClicked={() => step(-1)}>
          <label useMarkup label={colored("‹", TEXT)} />
        </button>
        <button cursor={pointer} focusable={false} cssClasses={nav("view", "active")} onClicked={nextView}>
          <label useMarkup label={view((v) => colored(VIEW_NAMES[v], MANTLE, true))} widthChars={5} />
        </button>
        <button cursor={pointer} focusable={false} cssClasses={nav("next")} onClicked={() => step(1)}>
          <label useMarkup label={colored("›", TEXT)} />
        </button>
      </box>
      <box cssClasses={["body"]} visible={view((v) => v === "month")}>
        <Month />
        <box cssClasses={["divider"]} />
        <Events />
      </box>
      <box cssClasses={["body"]} visible={view((v) => v !== "month")}>
        <Agenda />
      </box>
      <label
        cssClasses={["hints"]}
        xalign={0}
        useMarkup
        label={createComputed(() =>
          hints(calendars().length)[view()]
            .map(([key, does]) => `${colored(key, palette.lavender, true)} ${colored(does, DIM)}`)
            .join(colored(" · ", FAINT)),
        )}
      />
    </box>
  )
}
