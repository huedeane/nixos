// Libraries
import { createComputed, For } from "ags"
import { Gdk } from "ags/gtk4"
import app from "ags/gtk4/app"

// Project
import { MonitorFocusContext } from "@lib/context"
import { pointer } from "@lib/utils"
import { focusColumn, focusedWorkspace, focusWorkspace, monitorWorkspaces } from "./service/workspace"

// Styles
import style from "./style/workspace.scss"

app.apply_css(style)

export default function Workspace({ gdkmonitor }: { gdkmonitor: Gdk.Monitor }) {
  const NUM_WORKSPACES = 5
  const focusedWs = focusedWorkspace()
  const isFocused = MonitorFocusContext.use()
  const monitorList = monitorWorkspaces(gdkmonitor)

  return (
    <box
      cssClasses={isFocused((f) =>
        f ? ["workspace", "component", "focused"] : ["workspace", "component"],
      )}
    >
      <button
        cursor={pointer}
        cssClasses={["window-navigator", "left"]}
        onClicked={() => focusColumn("-")}
      >
        <label label="" />
      </button>
      <box cssClasses={["workspace-navigator"]} spacing={5}>
        <For each={monitorList}>
          {(ws) => {
            const local = ((ws.id - 1) % NUM_WORKSPACES) + 1

            const isActive = createComputed(
              () => isFocused() && focusedWs()?.id === ws.id,
            )

            const glyph = createComputed(() => {
              if (isActive()) return ""
              const occupied = (ws.clients?.length ?? 0) > 0
              return occupied ? "" : ""
            })

            return (
              <button
                cursor={pointer}
                onClicked={() => focusWorkspace(local)}
                cssClasses={isActive((a) => (a ? ["ws", "active"] : ["ws"]))}
              >
                <label label={glyph} />
              </button>
            )
          }}
        </For>
      </box>
      <button
        cursor={pointer}
        cssClasses={["window-navigator", "right"]}
        onClicked={() => focusColumn("+")}
      >
        <label label="" />
      </button>
    </box>
  )
}
