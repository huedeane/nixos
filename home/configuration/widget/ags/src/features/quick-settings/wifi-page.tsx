// Libraries
import { createComputed, For } from "ags"
import { Gtk } from "ags/gtk4"

// Project
import { sleep } from "@lib/utils"
import {
  askingFor, failed, joining, looking, networks, pickNetwork, ssids, submitPassword, toggleWifi, wifiOn,
} from "./service/wifi"
import { openNetworkSettings } from "./service/launch"
import { wired } from "./service/wired"
import { ICON } from "./icons"
import { BackButtons, Fill, LIST_MAX_PX, OffNote, Row, Section, SwitchRow } from "./parts"
import type { Nav } from "./parts"
import WiredCard from "./wired-card"

const BARS = [4, 7, 10, 13]
// Longer than fade-in in quick-settings-panel.scss
const FADE_MS = 600

// Four bars, lit by signal strength (0-100)
function Signal({ strength }: { strength: () => number }) {
  return (
    <box cssClasses={["signal"]} spacing={1} valign={Gtk.Align.CENTER}>
      {BARS.map((height, i) => (
        <box
          cssClasses={createComputed(() => (strength() > (i * 100) / BARS.length ? ["bar", "lit"] : ["bar"]))}
          heightRequest={height}
          valign={Gtk.Align.END}
        />
      ))}
    </box>
  )
}

function NetworkRow({ ssid }: { ssid: string }) {
  const network = networks((list) => list.find((n) => n.ssid === ssid))
  const status = createComputed(() => {
    if (joining() === ssid) return "connecting…"
    if (failed() === ssid) return "couldn't connect"
    const n = network()
    return n?.connected ? "connected" : n?.saved ? "saved" : n?.secured ? "secured" : "open"
  })
  return (
    <box
      orientation={Gtk.Orientation.VERTICAL}
      cssClasses={["fade-in"]}
      // Only once, not again each time the page is shown
      $={(self) => sleep(FADE_MS).then(() => self.remove_css_class("fade-in"))}
    >
      <Row
        name={`network-${ssid}`}
        classes={network((n) => (n?.connected ? ["filled", "connected"] : []))}
        onClicked={() => pickNetwork(ssid)}
      >
        <Signal strength={() => network()?.strength ?? 0} />
        <Fill classes={["name"]} label={ssid} />
        <label cssClasses={createComputed(() => (failed() === ssid ? ["bad"] : network()?.connected ? ["good"] : ["dim"]))} label={status} />
      </Row>
      <entry
        cssClasses={["password"]}
        visible={askingFor((s) => s === ssid)}
        placeholderText="password, then ⏎"
        visibility={false}
        inputPurpose={Gtk.InputPurpose.PASSWORD}
        onActivate={(self) => submitPassword(self.text)}
        $={(self) => {
          self.connect("map", () => self.grab_focus())
          self.connect("unmap", () => self.set_text(""))
        }}
      />
    </box>
  )
}

// The Network page: the cable if there is one, then Wi-Fi
export default function WifiPage({ nav }: { nav: Nav }) {
  return (
    <box orientation={Gtk.Orientation.VERTICAL}>
      <WiredCard />
      <SwitchRow icon={ICON.wifi} label="Wi-Fi" on={wifiOn} onClicked={toggleWifi} />
      <box visible={createComputed(() => wifiOn() || !wired())}>
        <Section title="Networks" count={createComputed(() => (wifiOn() && !looking() ? `${ssids().length} found` : ""))} />
      </box>
      <OffNote title="Wi-Fi is off" visible={createComputed(() => !wifiOn() && !wired())} />
      <label
        cssClasses={["dim", "off-while-wired"]}
        visible={createComputed(() => !wifiOn() && !!wired())}
        xalign={0}
        label="Off while wired. Turn it on to see networks."
      />
      <Gtk.ScrolledWindow
        cssClasses={["list"]}
        visible={wifiOn}
        hscrollbarPolicy={Gtk.PolicyType.NEVER}
        overlayScrolling={false}
        propagateNaturalHeight
        maxContentHeight={LIST_MAX_PX}
      >
        <box orientation={Gtk.Orientation.VERTICAL} spacing={8}>
          <For each={ssids}>{(ssid) => <NetworkRow ssid={ssid} />}</For>
        </box>
      </Gtk.ScrolledWindow>
      <box cssClasses={ssids((s) => (s.length > 0 ? ["looking", "below-list"] : ["looking"]))} visible={looking} spacing={10}>
        <Gtk.Spinner spinning={looking} valign={Gtk.Align.CENTER} />
        <label cssClasses={["dim"]} label="Looking for networks…" />
      </box>
      <BackButtons nav={nav} settings={{ label: "Network Settings", open: openNetworkSettings }} />
    </box>
  )
}
