// Libraries
import { createRoot, createState, getScope } from "ags"
import type { Accessor } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import { createPoll } from "ags/time"
import app from "ags/gtk4/app"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Gtk4SessionLock from "gi://Gtk4SessionLock"

// Project
import { applyCss, setScale } from "@shared/component/login-screen/common"
import { MonitorFocusContext } from "@lib/context"
import type { KeyInput } from "@shared/component/login-screen/login-card"
import { focusedMonitorName } from "@shared/service/hyprland"
import { outputs, viewers } from "@features/vnc/service/vnc"
import { authenticate, pausePlayers, shutdown, userName, wallpaper } from "./service/lock-screen"
import { notificationsSince } from "./service/notifications-since"
import Clock from "@shared/component/login-screen/clock"
import LoginCard from "@shared/component/login-screen/login-card"
import PowerButtons from "@shared/component/login-screen/power-buttons"
import Notification from "@features/notification/notification"
import Battery from "@features/battery/battery"
import Microphone from "@features/microphone/microphone"
import Volume from "@features/volume/volume"
import Vnc, { lockPanelKey } from "@features/vnc/vnc"
import MachineInfo from "./machine-info"

// Styles
import style from "./style/lock-screen.scss"

applyCss(style)

const lockedFor = (since: number) => {
  const minutes = Math.floor((GLib.get_real_time() / 1e6 - since) / 60)
  if (minutes < 1) return "locked just now"
  if (minutes < 60) return `locked ${minutes}m ago`
  return `locked ${Math.floor(minutes / 60)}h ${minutes % 60}m ago`
}

type WindowProps = {
  monitor: Gdk.Monitor
  // Connector of the monitor showing the card and pills; the others only get the clock
  main: Accessor<string>
  lockedAt: number
  // New notifications since locking (one counter for all the lock's windows)
  notifications: Accessor<number>
  // Each window's key handler by connector, so the others can pass keys to the main one
  keyInputs: Map<string, KeyInput>
  onUnlock: () => void
}

function LockWindow({ monitor, main, lockedAt, notifications, keyInputs, onUnlock }: WindowProps) {
  const [loggingIn, setLoggingIn] = createState(false)
  const [failed, setFailed] = createState(false)
  const user = createState(userName())[0]
  const note = createPoll(lockedFor(lockedAt), 30_000, () => lockedFor(lockedAt))
  const focused = createState(true)[0]

  let window: Gtk.Window
  let focusField = () => {}

  const submit = async (password: string) => {
    setFailed(false)
    setLoggingIn(true)
    try {
      await authenticate(password)
    } catch (e) {
      console.error(e)
      setLoggingIn(false)
      setFailed(true)
      return
    }
    onUnlock()
  }

  return (
    <Gtk.Window
      application={app}
      cssClasses={["login-screen", "lock-screen"]}
      $={(self) => {
        window = self
        setScale(monitor)
        // GTK fades focus rings out after a few seconds of no typing; keep them (as the greeter does)
        self.connect("notify::focus-visible", () => self.get_focus_visible() || self.set_focus_visible(true))
        self.set_focus_visible(true)
        // Hyprland sends keys to the screen under the mouse; pass them on to the one with the card
        const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
        keys.connect("key-pressed", (_, keyval, _keycode, state) =>
          main.get() !== monitor.connector && (keyInputs.get(main.get())?.(keyval, state) ?? false),
        )
        self.add_controller(keys)
      }}
    >
      <overlay>
        <Gtk.Picture
          file={Gio.File.new_for_path(wallpaper())}
          contentFit={Gtk.ContentFit.COVER}
          canShrink
          hexpand
          vexpand
        />
        <Clock $type="overlay" />
        {/* One password field across all screens, so typing can't land in a hidden one */}
        <overlay $type="overlay" visible={main((c) => c === monitor.connector)}>
          <box hexpand vexpand />
          {/* The bar's own widgets, drawn as on the focused monitor's bar; bar-widgets makes them
              as tall as the pills */}
          <box
            $type="overlay"
            cssClasses={["bar-widgets", "top"]}
            halign={Gtk.Align.END}
            valign={Gtk.Align.START}
          >
            <MonitorFocusContext value={focused}>
              {() => (
                <box>
                  <Notification lockScreen count={notifications} />
                  <Battery />
                  <Microphone lockScreen />
                  <Volume lockScreen />
                </box>
              )}
            </MonitorFocusContext>
          </box>
          {/* On its own top left, as the row on the right would run into the clock */}
          <box $type="overlay" cssClasses={["bar-widgets", "top"]} halign={Gtk.Align.START} valign={Gtk.Align.START}>
            <MonitorFocusContext value={focused}>{() => <Vnc lockScreen onPanelClosed={() => focusField()} />}</MonitorFocusContext>
          </box>
          <LoginCard
            $type="overlay"
            user={user}
            loggingIn={loggingIn}
            failed={failed}
            onSubmit={submit}
            onEdit={() => setFailed(false)}
            title="Locked"
            action="Unlock"
            note={note}
            onFocusField={(focus) => (focusField = focus)}
            onKeyInput={(type) => keyInputs.set(monitor.connector ?? "", (...key) => relayKey(window, type, ...key))}
          />
          <box $type="overlay" cssClasses={["actions"]} valign={Gtk.Align.END}>
            <MachineInfo />
            <box hexpand />
            <PowerButtons
              onReboot={() => shutdown("reboot")}
              onPowerOff={() => shutdown("poweroff")}
            />
          </box>
        </overlay>
      </overlay>
    </Gtk.Window>
  )
}

const ARROWS = new Map([
  [Gdk.KEY_Up, Gtk.DirectionType.UP],
  [Gdk.KEY_Down, Gtk.DirectionType.DOWN],
  [Gdk.KEY_Left, Gtk.DirectionType.LEFT],
  [Gdk.KEY_Right, Gtk.DirectionType.RIGHT],
])

// Does what GTK would with a key if the window had the keyboard: Tab and arrows move focus, Enter
// and Space press the focused button, and anything else goes to the password field
function relayKey(window: Gtk.Window, type: KeyInput, keyval: number, state: Gdk.ModifierType) {
  const pressed = window.get_focus() instanceof Gtk.Button && [Gdk.KEY_Return, Gdk.KEY_KP_Enter, Gdk.KEY_space].includes(keyval)
  if (!pressed && lockPanelKey(window.get_focus(), keyval)) return true
  if (keyval === Gdk.KEY_Tab || keyval === Gdk.KEY_ISO_Left_Tab) {
    const back = keyval === Gdk.KEY_ISO_Left_Tab || (state & Gdk.ModifierType.SHIFT_MASK) !== 0
    window.set_focus_visible(true)
    return window.child_focus(back ? Gtk.DirectionType.TAB_BACKWARD : Gtk.DirectionType.TAB_FORWARD)
  }
  const focus = window.get_focus()
  if (!(focus instanceof Gtk.Button)) return type(keyval, state)
  const arrow = ARROWS.get(keyval)
  if (arrow !== undefined) return window.child_focus(arrow)
  if ([Gdk.KEY_Return, Gdk.KEY_KP_Enter, Gdk.KEY_space].includes(keyval)) return focus.activate()
  return false
}

// Held while locked, so a second request doesn't start another lock
let current: Gtk4SessionLock.Instance | null = null

// `ags request locked`: ags-reload.sh holds its restart until this says "no", since restarting
// ags while locked kills the lock
export const isLocked = () => (current ? "yes" : "no")

// `ags request lock`: hypridle's lock_cmd, so the keybind (loginctl lock-session), idling and
// sleeping all end up here
export function lock() {
  if (current) return "already locked"
  if (!Gtk4SessionLock.is_supported()) return "session lock not supported"

  const instance = Gtk4SessionLock.Instance.new()
  current = instance
  const lockedAt = GLib.get_real_time() / 1e6
  const others = (monitor?: Gdk.Monitor) => app.get_monitors().filter((m) => m !== monitor)
  const focused = focusedMonitorName()

  createRoot((dispose) => {
    const scope = getScope()
    // The card goes on the focused screen, or the one VNC shows while a viewer is connected
    const [main, setMain] = createState(
      vncOutput() ?? others().find((m) => m.connector === focused)?.connector ?? others()[0]?.connector ?? "",
    )
    // A viewer connecting (or switching screens) while locked takes the card along
    const followVnc = () => {
      const output = vncOutput()
      if (output && others().some((m) => m.connector === output)) setMain(output)
    }
    const unfollow = [viewers.subscribe(followVnc), outputs.subscribe(followVnc)]
    const end = () => {
      unfollow.forEach((unsubscribe) => unsubscribe())
      current = null
      dispose()
    }
    const notifications = notificationsSince()
    const keyInputs = new Map<string, KeyInput>()

    instance.connect("monitor", (_, monitor: Gdk.Monitor) => {
      // If the card's screen is unplugged it moves to another, so there's always one to unlock with
      if (!others().some((m) => m.connector === main.get())) setMain(monitor.connector ?? "")
      const id = monitor.connect("invalidate", () => {
        if (main.get() === monitor.connector) setMain(others(monitor)[0]?.connector ?? "")
      })
      scope.onCleanup(() => monitor.disconnect(id))
      const window = scope.run(() =>
        LockWindow({ monitor, main, lockedAt, notifications, keyInputs, onUnlock: () => instance.unlock() }),
      ) as Gtk.Window
      // Shows the window; the library destroys it again on unlock
      instance.assign_window_to_monitor(window, monitor)
    })
    instance.connect("failed", () => {
      console.error("lock-screen: could not lock the session")
      end()
    })
    instance.connect("unlocked", end)
    // Whatever's playing pauses once the screen is locked, and stays paused after unlocking
    instance.connect("locked", pausePlayers)
    instance.lock()
  })

  return "locking"
}

// Connector of the screen VNC is showing, while anyone is watching
const vncOutput = () => (viewers.get().length ? outputs.get().find((o) => o.captured)?.name : undefined)

// `ags run lock-test.ts`: the same screen in a plain fullscreen window on the focused monitor,
// without the session lock, so it can be tried safely. Escape closes it, and so does unlocking
// with your real password
export function lockTest() {
  const focused = focusedMonitorName()
  const monitor = app.get_monitors().find((m) => m.connector === focused) ?? app.get_monitors()[0]
  const window = LockWindow({
    monitor,
    main: createState(monitor.connector ?? "")[0],
    lockedAt: GLib.get_real_time() / 1e6,
    notifications: notificationsSince(),
    keyInputs: new Map(),
    onUnlock: () => app.quit(),
  }) as Gtk.Window

  const keys = new Gtk.EventControllerKey()
  keys.connect("key-pressed", (_, keyval) => {
    if (keyval !== Gdk.KEY_Escape) return false
    app.quit()
    return true
  })
  window.add_controller(keys)
  window.fullscreen_on_monitor(monitor)
  window.present()
}
