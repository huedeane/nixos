// Libraries
import app from "ags/gtk4/app"

// Project
import { dimBars } from "@layouts/header-bar/service/header-bar"
import { handleRecordBorder, recoverRecording } from "@features/record-border/service/record-border"
import StartupFade, { logout } from "@features/startup-fade/startup-fade"
import { isLocked, lock } from "@layouts/lock-screen/lock-screen"
import { toggleLauncher } from "@features/launcher/launcher"
import { toggleNotifications } from "@features/notification/notification"
import { toggleCalendar } from "@features/datetime/datetime"
import { toggleQuickSettings } from "@features/quick-settings/quick-settings"
import { toggleTailscale } from "@features/tailscale/tailscale"
import { closePopups, focusPopup } from "@shared/service/popover"
import HeaderBar from "@layouts/header-bar/header-bar"
import { applyBaseCss } from "@lib/utils"
import WindowClose from "@features/window-close/window-close"
import RecordBorder from "@features/record-border/record-border"
import ColumnPeek from "@features/column-peek/column-peek"
import HotCorner from "@features/hot-corner/hot-corner"
import PopupDim from "@shared/component/popup-dim/popup-dim"

// Styles
import style from "./style.scss"

app.start({
  requestHandler(argv, res) {
    if (argv[0] === "record-border") return res(handleRecordBorder(argv.slice(1)))
    if (argv[0] === "launcher") return res(toggleLauncher())
    if (argv[0] === "notifications") return res(toggleNotifications())
    if (argv[0] === "calendar") return res(toggleCalendar())
    if (argv[0] === "quick-settings") return res(toggleQuickSettings())
    if (argv[0] === "tailscale") return res(toggleTailscale())
    if (argv[0] === "focus-popup") return res(focusPopup())
    if (argv[0] === "close-popups") return res(closePopups())
    if (argv[0] === "logout") return res(logout())
    if (argv[0] === "lock") return res(lock())
    if (argv[0] === "locked") return res(isLocked())
    if (argv[0] === "dim") return res(dimBars(argv.slice(1)))
    res(`unknown request: ${argv.join(" ")}`)
  },
  main() {
    applyBaseCss(style)
    app.get_monitors().map(HeaderBar)
    app.get_monitors().map(WindowClose)
    app.get_monitors().map(RecordBorder)
    app.get_monitors().map(StartupFade)
    app.get_monitors().map(ColumnPeek)
    app.get_monitors().map(PopupDim)
    app.get_monitors().map(HotCorner)
    recoverRecording()
  },
})
