// Libraries
import GLib from "gi://GLib"

const read = (path: string) => {
  try {
    return new TextDecoder().decode(GLib.file_get_contents(path)[1])
  } catch {
    return ""
  }
}

export const hostName = () => GLib.get_host_name()

// "NixOS 26.11", from os-release's NAME and VERSION_ID
export const osVersion = () => {
  const field = (key: string) => read("/etc/os-release").match(new RegExp(`^${key}="?([^"\\n]*)`, "m"))?.[1] ?? ""
  return [field("NAME"), field("VERSION_ID")].filter(Boolean).join(" ")
}

// "up 3d 4h", "up 4h 12m" or "up 12m"
export const uptime = () => {
  const minutes = Math.floor(Number(read("/proc/uptime").split(" ")[0]) / 60)
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60]
  return `up ${d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`}`
}
