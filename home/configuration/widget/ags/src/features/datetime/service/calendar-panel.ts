// Libraries
import { createComputed, createState } from "ags"
import { execAsync } from "ags/process"
import { interval } from "ags/time"
import { readFile, writeFile } from "ags/file"
import GLib from "gi://GLib"

// Project
import { dayUrl, fetchCalendars, fetchEvents, isConfigured } from "./caldav"
import type { Calendar, Event } from "./caldav"

const REFRESH_MS = 10 * 60_000
const CLOCK_MS = 30_000
const CELLS = 42
const HIDDEN_FILE = `${GLib.get_user_state_dir()}/ags/calendar-hidden.json`

// Theme colours a calendar can get, with the hue of their plain versions; each takes the closest one still free to its colour in Nextcloud
const ACCENTS = { red: 0, peach: 28, yellow: 50, green: 125, teal: 180, blue: 215, mauve: 270, pink: 320 }
export type Accent = keyof typeof ACCENTS

export type Day = { ms: number; date: number; weekend: boolean; inMonth: boolean }
// One event on one day of the list, so an event over several days has several
export type Entry = { event: Event; time: string; range: string; accent: Accent }
export type Group = { ms: number; label: string; past: boolean; today: boolean; entries: Entry[] }
export type View = "month" | "week"
export type Status = "disconnected" | "loading" | "ok" | "error"

const dayStart = (ms: number, offset = 0) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset).getTime()
}
const monthStart = (ms: number, offset = 0) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime()
}

const [now, setNow] = createState(Date.now())
const [month, setMonth] = createState(monthStart(Date.now()))
const [selected, setSelected] = createState(dayStart(Date.now()))
const [events, setEvents] = createState<Map<number, Event[]>>(new Map())
const [accents, setAccents] = createState<Map<string, Accent>>(new Map())
const [calendars, setCalendars] = createState<Calendar[]>([])
const [status, setStatus] = createState<Status>("loading")
const [error, setError] = createState("")
const [synced, setSynced] = createState(0)
// Counts the times the list has to scroll to the selected day
const [jumps, setJumps] = createState(0)

// The calendars switched off, kept over restarts
const readHidden = (): Set<string> => {
  if (!GLib.file_test(HIDDEN_FILE, GLib.FileTest.EXISTS)) return new Set()
  try {
    return new Set(JSON.parse(readFile(HIDDEN_FILE)))
  } catch (e) {
    console.error(`calendar: ${e}`)
    return new Set()
  }
}
const [hidden, setHidden] = createState(readHidden())

const [view, setView] = createState<View>("month")
// The top buttons, left to right
const BUTTONS = ["previous", "view", "next"] as const
// Nothing has the focus ring until a key is pressed
export type Zone = (typeof BUTTONS)[number] | "days" | "events" | "calendars" | "none"
const [zone, setZone] = createState<Zone>("none")
// The event the ring is on, as its place in the list
const [cursor, setCursor] = createState(0)
// The calendar toggle the ring is on
const [chip, setChip] = createState(0)

export { calendars, hidden, view, zone, chip, jumps, month, selected, status, error, synced, now }

export const today = createComputed(() => dayStart(now()))
export const isThisMonth = createComputed(() => month() === monthStart(now()))

// Six weeks from the Sunday on or before the 1st
export const days = createComputed((): Day[] => {
  const first = new Date(month())
  const lead = first.getDay()
  return Array.from({ length: CELLS }, (_, i) => {
    const d = new Date(first.getFullYear(), first.getMonth(), 1 - lead + i)
    return {
      ms: d.getTime(),
      date: d.getDate(),
      weekend: d.getDay() % 6 === 0,
      inMonth: d.getMonth() === first.getMonth(),
    }
  })
})

// Week of the selected day, Sunday to Saturday; week 1 is the one with January 1st in it
export const week = createComputed(() => {
  const d = new Date(selected())
  const saturday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6 - d.getDay())
  const dayOfYear = Math.round((saturday.getTime() - new Date(saturday.getFullYear(), 0, 1).getTime()) / 86_400_000)
  return Math.floor(dayOfYear / 7) + 1
})

const hue = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const range = max - Math.min(r, g, b)
  if (!range) return ACCENTS.blue
  const h = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4
  return (h * 60 + 360) % 360
}

const pickAccents = (calendars: Calendar[]) => {
  const picked = new Map<string, Accent>()
  let free = Object.keys(ACCENTS) as Accent[]
  // Nextcloud's own birthday calendar picks last, so it can't take a colour from yours
  const isBirthdays = (c: Calendar) => c.href.includes("/contact_birthdays/")
  for (const c of [...calendars].sort((a, b) => Number(isBirthdays(a)) - Number(isBirthdays(b)))) {
    if (free.length === 0) free = Object.keys(ACCENTS) as Accent[]
    const target = /^#[0-9a-f]{6}/i.test(c.color) ? hue(c.color) : ACCENTS.blue
    const distance = (a: Accent) => Math.min(Math.abs(ACCENTS[a] - target), 360 - Math.abs(ACCENTS[a] - target))
    const accent = free.reduce((best, a) => (distance(a) < distance(best) ? a : best))
    free = free.filter((a) => a !== accent)
    picked.set(c.href, accent)
  }
  return picked
}

const hhmm = (ms: number) => {
  const d = new Date(ms)
  return `${d.getHours()}`.padStart(2, "0") + ":" + `${d.getMinutes()}`.padStart(2, "0")
}

// Midnight-to-midnight days, so an event ending at 00:00 isn't on the next day
const isOn = (e: Event, day: number) => e.start < dayStart(day, 1) && (e.end > day || e.start >= day)

const timeOn = (e: Event, day: number) => {
  if (e.allDay) return "all day"
  if (e.start >= day) return hhmm(e.start)
  return e.end < dayStart(day, 1) ? `→ ${hhmm(e.end)}` : "all day"
}

// "09:30 - 09:45" for the week view
const rangeOn = (e: Event, day: number) => {
  const from = timeOn(e, day)
  if (e.allDay || e.start < day || e.end === e.start) return from
  return e.end <= dayStart(day, 1) ? `${from} - ${hhmm(e.end)}` : `${from} →`
}

// A month's events, without those of calendars switched off
const eventsIn = (ms: number) => (events().get(ms) ?? []).filter((e) => !hidden().has(e.calendar.href))

export const accentOf = (calendar: Calendar) => accents().get(calendar.href) ?? "blue"

const entriesFor = (ms: number): Entry[] =>
  eventsIn(monthStart(ms))
    .filter((e) => isOn(e, ms))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start)
    .map((event) => ({
      event,
      time: timeOn(event, ms),
      range: rangeOn(event, ms),
      accent: accentOf(event.calendar),
    }))

// Every day in the grid, with the ones of the months around it
const byDay = createComputed(() => {
  const map = new Map<number, Entry[]>()
  for (const { ms } of days()) {
    const entries = entriesFor(ms)
    if (entries.length) map.set(ms, entries)
  }
  return map
})

export const entriesOn = (day: number) => byDay().get(day) ?? []
export const weekEntriesOn = entriesFor

export const monthCount = createComputed(() => {
  const inMonth = [...byDay()].filter(([ms]) => monthStart(ms) === month())
  return new Set(inMonth.flatMap(([, entries]) => entries.map((e) => e.event))).size
})

const dayLabel = (ms: number) => {
  const d = new Date(ms)
  return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()]} ${d.getDate()}`
}

const longDayLabel = (ms: number) =>
  `${new Date(ms).toLocaleString("en-US", { weekday: "long" })} ${new Date(ms).getDate()}`

// "Fri Jan 1", for the days after the shown month
const nextMonthLabel = (ms: number) =>
  dayLabel(ms).replace(" ", ` ${new Date(ms).toLocaleString("en-US", { month: "short" })} `)

// This month starts at today (listed even without events) with its past days last, other months run in order
export const groups = createComputed((): Group[] => {
  const listed = new Map([...byDay()].filter(([ms]) => ms >= month()))
  if (isThisMonth() && events().has(month()) && !listed.has(today())) listed.set(today(), [])
  const all = [...listed].sort(([a], [b]) => a - b).map(([ms, entries]) => {
    const past = ms < today()
    const prefix = ms === today() ? "Today · " : past && isThisMonth() ? "Earlier · " : ""
    return { ms, label: prefix + (monthStart(ms) === month() ? dayLabel(ms) : nextMonthLabel(ms)), past, today: ms === today(), entries }
  })
  return isThisMonth() ? [...all.filter((g) => !g.past), ...all.filter((g) => g.past)] : all
})

// The selected day's week, Sunday to Saturday
const weekStart = (ms: number) => dayStart(ms, -new Date(ms).getDay())
export const weekDays = createComputed(() => Array.from({ length: 7 }, (_, i) => dayStart(weekStart(selected()), i)))

export const weekGroups = createComputed((): Group[] =>
  weekDays()
    .map((ms) => {
      const isToday = ms === today()
      return { ms, label: (isToday ? "Today · " : "") + longDayLabel(ms), past: ms < today(), today: isToday, entries: entriesFor(ms) }
    })
    .filter((g) => g.entries.length || (g.today && events().has(monthStart(g.ms)))),
)

// The next timed event, looking into next month too
export const next = createComputed(() => {
  const seen = [0, 1].flatMap((i) => eventsIn(monthStart(now(), i)))
  return seen.filter((e) => !e.allDay && e.start > now()).sort((a, b) => a.start - b.start)[0] ?? null
})

const listed = createComputed(() => {
  return (view() === "week" ? weekGroups() : groups()).flatMap((g) => g.entries.map(({ event }) => ({ event, day: g.ms })))
})
// The event the keyboard is on, if it's in the list
export const current = createComputed(() => (zone() === "events" ? listed()[cursor()] ?? null : null))

const describe = (message: string) => {
  if (/error: 401/.test(message)) return "Nextcloud refused the login"
  if (/error: 404/.test(message)) return "No Nextcloud at that address"
  if (/certificate|SSL/i.test(message)) return "Nextcloud's certificate isn't trusted"
  return "Can't reach Nextcloud"
}


const loadMonth = async (ms: number) => {
  const found = await Promise.all(calendars.get().map((c) => fetchEvents(c, ms, monthStart(ms, 1))))
  // The same events again would only rebuild the list under the mouse
  if (JSON.stringify(found.flat()) === JSON.stringify(events.get().get(ms))) return
  setEvents(new Map(events.get()).set(ms, found.flat()))
}

const attempt = async (load: () => Promise<unknown>) => {
  if (!isConfigured()) return setStatus("disconnected")
  try {
    await load()
    setSynced(Date.now())
    setStatus("ok")
  } catch (e) {
    console.error(`calendar: ${e}`)
    setError(describe(`${e}`))
    setStatus("error")
  }
}

let running = false

export const refresh = async () => {
  if (running) return
  running = true
  await attempt(async () => {
    const found = await fetchCalendars()
    if (JSON.stringify(found) !== JSON.stringify(calendars.get())) {
      setAccents(pickAccents(found))
      setCalendars(found)
    }
    // The shown month first, then the ones around it in the grid, and the two the next event can be in
    const shown = [0, 1, -1].map((i) => monthStart(month.get(), i))
    const months = new Set([...shown, monthStart(Date.now()), monthStart(Date.now(), 1)])
    for (const ms of months) await loadMonth(ms)
  })
  running = false
}

const loadIfNew = (ms: number) => {
  if (!events.get().has(ms) && calendars.get().length) attempt(() => loadMonth(ms))
}

const show = (ms: number) => {
  setMonth(ms)
  setCursor(0)
  for (const i of [0, 1, -1]) loadIfNew(monthStart(ms, i))
}

// Scrolls the list to the selected day
const reveal = () => setJumps((n) => n + 1)

const goToMonth = (offset: number) => {
  const target = monthStart(month.get(), offset)
  show(target)
  setSelected(target === monthStart(Date.now()) ? dayStart(Date.now()) : target)
}

const goToDate = (ms: number) => {
  if (monthStart(ms) !== month.get()) show(monthStart(ms))
  // Its week can reach into the month before or after
  loadIfNew(monthStart(weekStart(ms)))
  loadIfNew(monthStart(dayStart(weekStart(ms), 6)))
  setSelected(ms)
}

const goToToday = () => {
  setNow(Date.now())
  setCursor(0)
  goToDate(dayStart(Date.now()))
  reveal()
}

// Each opening starts at today with nothing focused
export const reset = () => {
  setZone("none")
  goToToday()
}

export const select = (ms: number) => {
  setZone("none")
  goToDate(ms)
  reveal()
}

// ‹ and ›: a month or a week, whichever is shown
export const step = (offset: number) => {
  if (view.get() === "month") goToMonth(offset)
  else goToDate(dayStart(selected.get(), offset * 7))
  setCursor(0)
  reveal()
}

export const nextView = () => {
  setView(view.get() === "month" ? "week" : "month")
  setCursor(0)
  goToDate(selected.get())
  reveal()
}

const moveDay = (offset: number) => {
  setZone("days")
  goToDate(dayStart(selected.get(), offset))
  reveal()
}

// Starts at the selected day's first event, or the first one after it
const focusEvents = () => {
  const list = listed.get()
  if (list.length === 0) return false
  const own = list.findIndex((e) => e.day === selected.get())
  setCursor(Math.max(0, own >= 0 ? own : list.findIndex((e) => e.day > selected.get())))
  setZone("events")
  return true
}

// Shows or hides a calendar's events everywhere, by its place in the row of toggles
export const toggleHidden = (index: number) => {
  const calendar = calendars.get()[index]
  if (!calendar) return
  const off = new Set(hidden.get())
  if (!off.delete(calendar.href)) off.add(calendar.href)
  setHidden(off)
  setCursor(0)
  if (zone.get() === "events" && !focusEvents()) setZone("days")
  writeFile(HIDDEN_FILE, JSON.stringify([...off]))
}

export const move = (dx: number, dy: number) => {
  // Along the buttons at the top, and down from them to the days
  const button = BUTTONS.findIndex((z) => z === zone.get())
  if (button >= 0) {
    if (dy > 0) setZone("days")
    else if (dx) setZone(BUTTONS[Math.max(0, Math.min(2, button + dx))])
    return
  }
  // Along the calendar toggles at the bottom, and up from them
  if (zone.get() === "calendars") {
    if (dx) setChip(Math.max(0, Math.min(calendars.get().length - 1, chip.get() + dx)))
    else if (dy < 0 && (view.get() === "month" || !focusEvents())) setZone("days")
    return
  }
  // The week's rows, from the bottom up: events, days, buttons
  if (view.get() === "week" && dy < 0) {
    if (zone.get() === "days") return setZone("view")
    if (zone.get() === "events" && cursor.get() === 0) return setZone("days")
  }
  if (zone.get() === "events" && dy) return setCursor(Math.max(0, Math.min(listed.get().length - 1, cursor.get() + dy)))
  // Only the month has weeks to move up and down through
  if (view.get() === "week" && dy) return void focusEvents()
  if (zone.get() !== "events" || view.get() === "week") moveDay(dx + dy * 7)
}

const focusCalendars = () => {
  if (calendars.get().length === 0) return false
  setChip(0)
  setZone("calendars")
  return true
}

// Tab (1) and Shift+Tab (-1), passing over an empty stop; the toggles are under the month's days, but under the week's events
export const moveFocus = (offset: number) => {
  const stops: Zone[] = view.get() === "month" ? ["view", "days", "calendars", "events"] : ["view", "days", "events", "calendars"]
  const enter = (stop: Zone) => {
    if (stop === "events") return focusEvents()
    if (stop === "calendars") return focusCalendars()
    setZone(stop)
    return true
  }
  // The three buttons are one stop; the arrows move between them
  const from = zone.get() === "previous" || zone.get() === "next" ? 0 : stops.indexOf(zone.get())
  let at = from < 0 && offset < 0 ? 0 : from
  do at = (at + offset + stops.length) % stops.length
  while (!enter(stops[at]))
}

export const openInBrowser = (day: number) => {
  if (!isConfigured()) return
  const d = new Date(day)
  const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => `${n}`.padStart(2, "0")).join("-")
  execAsync(["uwsm", "app", "-S", "both", "--", "firefox", "--new-tab", dayUrl(date)]).catch(console.error)
}

let started = false

// Called by every bar's panel; the timers only start once
export const start = () => {
  if (started) return
  started = true
  interval(REFRESH_MS, refresh)
  interval(CLOCK_MS, () => setNow(Date.now()))
}
