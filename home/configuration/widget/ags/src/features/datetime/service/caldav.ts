// Libraries
import { execAsync } from "ags/process"
import { readFile } from "ags/file"
import GLib from "gi://GLib"

// Written by sops.nix: the server's address, and the login as a curl config so it never shows in the process list
const SECRETS = `${GLib.getenv("CALENDAR_SECRETS") ?? "/run/user/1000/secrets"}`
const URL_FILE = `${SECRETS}/nextcloud_url`
const LOGIN_FILE = `${SECRETS}/nextcloud_login`
const TIMEOUT_S = 20

export type Calendar = { href: string; name: string; color: string }
export type Event = { title: string; start: number; end: number; allDay: boolean; location: string; reminder: string; calendar: Calendar }

export const isConfigured = () =>
  [URL_FILE, LOGIN_FILE].every((path) => GLib.file_test(path, GLib.FileTest.EXISTS))

const serverUrl = () => readFile(URL_FILE).trim().replace(/\/+$/, "")

// Nextcloud's own page for a day, given as YYYY-MM-DD
export const dayUrl = (date: string) => `${serverUrl()}/index.php/apps/calendar/timeGridDay/${date}`

const dav = (method: string, url: string, depth: number, body: string) =>
  execAsync([
    "curl", "-sS", "--fail", "--max-time", `${TIMEOUT_S}`, "-K", LOGIN_FILE, "-X", method,
    "-H", `Depth: ${depth}`,
    "-H", "Content-Type: application/xml; charset=utf-8",
    // Also lists calendars subscribed to by link
    "-H", "X-NC-CalDAV-Webcal-Caching: On",
    "--data-binary", body, url,
  ])

const unescapeXml = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, raw: string) => raw.replace(/&/g, "&amp;"))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")

// The contents of every <name> element, whatever its namespace prefix
const elements = (xml: string, name: string) =>
  [...xml.matchAll(new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "g"))].map((m) => m[1])

const text = (xml: string, name: string) => unescapeXml(elements(xml, name)[0] ?? "").trim()

// Hrefs are absolute paths on the server
const absolute = (href: string) => serverUrl().replace(/^(https?:\/\/[^/]+).*$/, "$1") + href

export const fetchCalendars = async (): Promise<Calendar[]> => {
  // The login name can be an email address, so ask the server which user it is
  const root = await dav(
    "PROPFIND", `${serverUrl()}/remote.php/dav/`, 0,
    '<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>',
  )
  const principal = text(elements(root, "current-user-principal")[0] ?? "", "href")
  if (!principal) throw new Error("no user in the server's answer")

  const home = await dav(
    "PROPFIND", absolute(principal.replace("/principals/users/", "/calendars/")), 1,
    `<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/" xmlns:o="http://owncloud.org/ns">
      <d:prop><d:resourcetype/><d:displayname/><a:calendar-color/><o:calendar-enabled/><c:supported-calendar-component-set/></d:prop>
    </d:propfind>`,
  )
  return elements(home, "response")
    .filter((r) => /<(?:[\w-]+:)?calendar\s*\/>/.test(elements(r, "resourcetype")[0] ?? ""))
    .filter((r) => text(r, "calendar-enabled") !== "0")
    .filter((r) => /name=["']VEVENT["']/.test(r) || !/supported-calendar-component-set>/.test(r))
    .map((r) => ({ href: text(r, "href"), name: text(r, "displayname") || "calendar", color: text(r, "calendar-color") }))
}

const icalStamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, "")

// Every event touching [from, to); the server expands repeating ones into single events
export const fetchEvents = async (calendar: Calendar, from: number, to: number): Promise<Event[]> => {
  const range = `start="${icalStamp(from)}" end="${icalStamp(to)}"`
  const xml = await dav(
    "REPORT", absolute(calendar.href), 1,
    `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
      <d:prop><c:calendar-data><c:expand ${range}/></c:calendar-data></d:prop>
      <c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range ${range}/></c:comp-filter></c:comp-filter></c:filter>
    </c:calendar-query>`,
  )
  return elements(xml, "calendar-data")
    .flatMap((data) => parseEvents(unescapeXml(data), calendar))
    .filter((e) => e.start < to && (e.end > from || e.start >= from))
}

const unescapeIcal = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([\\;,])/g, "$1").trim()

type Property = { params: string; value: string }

const parseDate = ({ params, value }: Property) => {
  const [, y, mo, d, h, mi, s, utc] = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/)?.map((v) => v) ?? []
  if (!y) return null
  if (h === undefined) return { ms: new Date(+y, +mo - 1, +d).getTime(), allDay: true }
  if (utc) return { ms: Date.UTC(+y, +mo - 1, +d, +h, +mi, +s), allDay: false }
  const name = params.match(/TZID="?([^";]+)/)?.[1]
  const zone = name ? GLib.TimeZone.new_identifier(name) : null
  const inZone = zone && GLib.DateTime.new(zone, +y, +mo, +d, +h, +mi, +s)
  return { ms: inZone ? inZone.to_unix() * 1000 : new Date(+y, +mo - 1, +d, +h, +mi, +s).getTime(), allDay: false }
}

const parseDuration = (value: string) => {
  const [, w, d, h, m, s] = value.match(/^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) ?? []
  return ((((+(w ?? 0) * 7 + +(d ?? 0)) * 24 + +(h ?? 0)) * 60 + +(m ?? 0)) * 60 + +(s ?? 0)) * 1000
}

const nextDay = (ms: number) => {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()
}

// "reminder 1h before" from an event's first alarm
const parseReminder = (alarms: string) => {
  const minutes = parseDuration(alarms.match(/^TRIGGER[^:\r\n]*:-(P\w+)/m)?.[1] ?? "") / 60_000
  if (!minutes) return ""
  const [size, unit] = [[1440, "d"], [60, "h"]].find(([n]) => minutes % (n as number) === 0) ?? [1, "m"]
  return `reminder ${minutes / (size as number)}${unit} before`
}

export const parseEvents = (ics: string, calendar: Calendar): Event[] => {
  const unfolded = ics.replace(/\r?\n[ \t]/g, "")
  return [...unfolded.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)].flatMap(([, whole]) => {
    const alarms = whole.match(/BEGIN:VALARM[\s\S]*?END:VALARM/g)?.join("\n") ?? ""
    const body = whole.replace(/BEGIN:VALARM[\s\S]*?END:VALARM\r?\n?/g, "")
    const props = new Map<string, Property>()
    for (const line of body.split(/\r?\n/)) {
      const m = line.match(/^([\w-]+)((?:;[\w-]+=(?:"[^"]*"|[^:;"]*)+)*):(.*)$/)
      if (m) props.set(m[1].toUpperCase(), { params: m[2], value: m[3] })
    }
    const start = props.has("DTSTART") ? parseDate(props.get("DTSTART")!) : null
    if (!start || props.get("STATUS")?.value === "CANCELLED") return []
    const end = props.has("DTEND") ? parseDate(props.get("DTEND")!)?.ms : undefined
    const duration = props.has("DURATION") ? start.ms + parseDuration(props.get("DURATION")!.value) : undefined
    return [{
      title: unescapeIcal(props.get("SUMMARY")?.value ?? "") || "Untitled",
      location: unescapeIcal(props.get("LOCATION")?.value ?? ""),
      reminder: parseReminder(alarms),
      start: start.ms,
      end: Math.max(end ?? duration ?? 0, start.allDay ? nextDay(start.ms) : start.ms),
      allDay: start.allDay,
      calendar,
    }]
  })
}
