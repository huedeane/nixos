// Libraries
import { createState } from "ags"
import type { Accessor } from "ags"
import { execAsync } from "ags/process"
import { interval } from "ags/time"
import GLib from "gi://GLib"
import Pango from "gi://Pango"

const POLL_MS = 2000
const CLOCK_MS = 30_000

const MEDIA_APPS = ["rmpc", "mpd", "mpv", "spotify"]
const CHAT_APPS = ["vesktop", "discord", "webcord", "telegramdesktop", "signal", "slack"]
// Notifications mirrored from the phone (and files it sends) all come in under KDE Connect
const KDECONNECT_APPS = ["kde connect"]

export type Category = "media" | "chat" | "kdeconnect" | "system"
export type Urgency = "LOW" | "NORMAL" | "CRITICAL"

export type Item = {
  ids: number[]
  app: string
  summary: string
  body: string
  // Chat notifications from the same person are merged; newest message first
  messages: string[]
  icon: string
  urgency: Urgency
  success: boolean
  timestamp: number
  category: Category
}

export type Source = {
  items: Accessor<Item[]>
  total: Accessor<number>
  dnd: Accessor<boolean>
  now: Accessor<number>
  remove: (item: Item) => void
  clear: () => void
  toggleDnd: () => void
}

const categoryOf = (appName: string): Category => {
  const a = appName.toLowerCase()
  if (MEDIA_APPS.includes(a)) return "media"
  if (CHAT_APPS.includes(a)) return "chat"
  if (KDECONNECT_APPS.includes(a)) return "kdeconnect"
  return "system"
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const safeMarkup = (s: string) => {
  try {
    Pango.parse_markup(s, -1, "\0")
    return s
  } catch {
    return GLib.markup_escape_text(s, -1)
  }
}

// Some senders (Slack etc. via KDE Connect) use HTML, which Pango rejects as a whole (so the
// raw tags got shown). Map the common bits onto Pango markup and drop tags it doesn't know.
const PANGO_TAGS = ["b", "i", "u", "s", "tt", "big", "small", "sub", "sup", "span"]
const htmlToPango = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<(\/?)strong\b[^>]*>/gi, "<$1b>")
    .replace(/<(\/?)em\b[^>]*>/gi, "<$1i>")
    .replace(/<(\/?)(?:code|pre)\b[^>]*>/gi, "<$1tt>")
    .replace(/&nbsp;/g, " ")
    .replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, "&amp;")
    .replace(/<\/?([a-z][a-z0-9]*)\b[^>]*>/gi, (tag, name: string) =>
      PANGO_TAGS.includes(name.toLowerCase()) ? tag : "",
    )

const cleanBody = (body: string, summary: string) =>
  safeMarkup(
    htmlToPango(
      body.replace(
        new RegExp(`^<span[^>]*>${escapeRegex(summary)}</span>\\s*<span[^>]*>⋮</span>\\s*`),
        "",
      ),
    ),
  )

export function parseHistory(stdout: string): { items: Item[]; total: number } {
  const entries: Record<string, { data: unknown }>[] = JSON.parse(stdout).data?.[0] ?? []
  const items: Item[] = []
  const stacks = new Map<string, Item>()

  for (const e of entries) {
    const get = (k: string) => (e[k]?.data ?? "") as string
    const summary = get("summary")
    const app = get("appname")
    const chat = categoryOf(app) === "chat"
    const stack = get("stack_tag") || (chat ? `chat:${app}:${summary}` : "")
    const existing = stack ? stacks.get(stack) : undefined
    const id = e.id.data as number
    if (existing) {
      existing.ids.push(id)
      if (chat) existing.messages.push(cleanBody(get("body"), summary))
      continue
    }
    const item: Item = {
      ids: [id],
      app,
      summary,
      body: cleanBody(get("body"), summary),
      messages: [cleanBody(get("body"), summary)],
      icon: get("icon_path"),
      urgency: (get("urgency") || "NORMAL") as Urgency,
      success: get("category") === "x-success",
      timestamp: e.timestamp.data as number,
      category: categoryOf(get("appname")),
    }
    if (stack) stacks.set(stack, item)
    items.push(item)
  }
  return { items, total: entries.length }
}

function dunstSource(): Source {
  const [items, setItems] = createState<Item[]>([])
  const [total, setTotal] = createState(0)
  const [dnd, setDnd] = createState(false)
  const [now, setNow] = createState(GLib.get_monotonic_time())
  let last = ""

  const refresh = () => {
    execAsync(["dunstctl", "history"])
      .then((out) => {
        if (out === last) return
        last = out
        const parsed = parseHistory(out)
        setNow(GLib.get_monotonic_time())
        setItems(parsed.items)
        setTotal(parsed.total)
      })
      .catch(() => {
        last = ""
        setItems([])
        setTotal(0)
      })
    execAsync(["dunstctl", "is-paused"])
      .then((out) => setDnd(out.trim() === "true"))
      .catch(() => setDnd(false))
  }

  interval(POLL_MS, refresh)
  interval(CLOCK_MS, () => setNow(GLib.get_monotonic_time()))

  const run = (cmd: string[]) => execAsync(cmd).then(refresh).catch(console.error)

  return {
    items,
    total,
    dnd,
    now,
    remove: (item) => item.ids.forEach((id) => run(["dunstctl", "history-rm", `${id}`])),
    clear: () => run(["dunstctl", "history-clear"]),
    toggleDnd: () => run(["dunstctl", "set-paused", "toggle"]),
  }
}

let source: Source | null = null
export const getSource = () => (source ??= dunstSource())
