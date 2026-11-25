// Libraries
import { createBinding } from "ags"
import { Gdk } from "ags/gtk4"
import { execAsync } from "ags/process"
import Hyprland from "gi://AstalHyprland"

const hypr = Hyprland.get_default()

// The workspaces on one monitor, by id; its connector is read each time, as GDK may name it late
export const monitorWorkspaces = (gdkmonitor: Gdk.Monitor) =>
  createBinding(hypr, "workspaces")((all) =>
    all.filter((ws) => ws.monitor?.name === gdkmonitor.connector).sort((a, b) => a.id - b.id),
  )

export const focusedWorkspace = () => createBinding(hypr, "focusedWorkspace")

// Clicking here shouldn't drag the cursor to the newly focused window, so warping is
// switched off just for these dispatches
const withoutWarp = (lua: string) =>
  execAsync([
    "hyprctl",
    "dispatch",
    `function()
      hl.config({ cursor = { no_warps = true } })
      ${lua}
      hl.config({ cursor = { no_warps = false } })
    end`,
  ]).catch(console.error)

export const focusWorkspace = (workspaceID: number) =>
  withoutWarp(`hl.plugin.split_monitor_workspaces.workspace(${workspaceID})`)

// direction: "-" for the column to the left, "+" for the one to the right
export const focusColumn = (direction: string) =>
  withoutWarp(`hl.dispatch(hl.dsp.layout("move ${direction}col"))`)
