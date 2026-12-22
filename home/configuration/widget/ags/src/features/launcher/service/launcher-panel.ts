// Libraries
import { execAsync } from "ags/process"
import AstalApps from "gi://AstalApps"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import type GioUnix from "gi://GioUnix"

const RECENT_FILE = `${GLib.get_user_cache_dir()}/ags/launcher-recent.json`
const SEARCH_URL = "https://duckduckgo.com/?q="
// -S both: app output piped to ags would break when ags restarts (Electron shows an EPIPE error)
const UWSM_APP = ["uwsm", "app", "-S", "both", "--"]

export type App = AstalApps.Application

// The installed apps sorted by name, fuzzy search over them, and a rescan
export const appCatalog = () => {
  const apps = new AstalApps.Apps()
  return {
    list: () => apps.get_list().sort((a, b) => a.name.localeCompare(b.name)),
    search: (query: string) => apps.fuzzy_query(query),
    reload: () => apps.reload(),
  }
}

// The desktop entry's GenericName, or its description
export const subtitleOf = (a: App) => {
  let generic = ""
  try {
    generic = a.get_key("GenericName") ?? ""
  } catch {}
  return generic || a.description || ""
}

// Desktop IDs of the most recently launched apps, newest first
export const loadRecent = (): string[] => {
  try {
    const [, bytes] = GLib.file_get_contents(RECENT_FILE)
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return []
  }
}

export const saveRecent = (entries: string[]) => {
  GLib.mkdir_with_parents(GLib.path_get_dirname(RECENT_FILE), 0o755)
  GLib.file_set_contents(RECENT_FILE, JSON.stringify(entries))
}

export const launchApp = (a: App) => {
  // uwsm warns about desktop IDs with spaces (Steam shortcuts), even given the file path, so
  // those go through gio, which uwsm only sees as a plain command
  // AstalApps types `app` as never; it's the GioUnix.DesktopAppInfo the entry was read from
  const file = a.entry.includes(" ") ? (a.app as unknown as GioUnix.DesktopAppInfo).get_filename() : null
  execAsync([...UWSM_APP, ...(file ? ["gio", "launch", file] : [a.entry])]).catch(console.error)
}

const hostOf = (term: string) => {
  if (/\s/.test(term) || !/[.:]/.test(term)) return null
  try {
    return GLib.Uri.parse(term.includes("://") ? term : `http://${term}`, GLib.UriFlags.NONE).get_host()
  } catch {
    return null
  }
}

// Opens `term` in Firefox if it's an address that resolves, otherwise searches the web for it
export const searchWeb = (term: string) => {
  const open = (url: string) => execAsync([...UWSM_APP, "firefox", "--new-tab", url]).catch(console.error)
  const search = () => open(SEARCH_URL + GLib.uri_escape_string(term, null, true))
  const host = hostOf(term)
  if (!host) return search()
  Gio.Resolver.get_default().lookup_by_name_async(host, null, (resolver, res) => {
    try {
      resolver!.lookup_by_name_finish(res)
      open(term)
    } catch {
      search()
    }
  })
}

export const runInTerminal = (cmd: string) =>
  execAsync([...UWSM_APP, "kitty", "--hold", "sh", "-c", cmd]).catch(console.error)

// nix-search-tv (ns) in a kitty, with `term` already typed in
export const searchNixpkgs = (term: string) =>
  execAsync([
    ...UWSM_APP, "kitty", "sh", "-c",
    'FZF_DEFAULT_OPTS="$FZF_DEFAULT_OPTS --query=$1" exec ns', "sh", term,
  ]).catch(console.error)
