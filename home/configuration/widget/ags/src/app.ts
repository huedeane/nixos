import app from "ags/gtk4/app"
import style from "./style.scss"
import HeaderBar, { dimBars } from "./features/header-bar/header-bar"
import WindowClose from "./features/window-close/window-close"
import RecordBorder, { handleRecordBorder } from "./features/record-border/record-border"
import StartupFade, { logout } from "./features/startup-fade/startup-fade"
import ColumnPeek from "./features/column-peek/column-peek"
import HotCorner from "./features/hot-corner/hot-corner"
import PopupDim from "./shared/popup-dim/popup-dim"
import { isLocked, lock } from "./features/lock-screen/lock-screen"
import { toggleLauncher } from "./features/header-bar/launcher/launcher"
import { toggleNotifications } from "./shared/notification/notification"
import { closePopups, focusPopup } from "./lib/utils"

app.start({
  css: style,
  requestHandler(argv, res) {
    if (argv[0] === "record-border") return res(handleRecordBorder(argv.slice(1)))
    if (argv[0] === "launcher") return res(toggleLauncher())
    if (argv[0] === "notifications") return res(toggleNotifications())
    if (argv[0] === "focus-popup") return res(focusPopup())
    if (argv[0] === "close-popups") return res(closePopups())
    if (argv[0] === "logout") return res(logout())
    if (argv[0] === "lock") return res(lock())
    if (argv[0] === "locked") return res(isLocked())
    if (argv[0] === "dim") return res(dimBars(argv.slice(1)))
    res(`unknown request: ${argv.join(" ")}`)
  },
  main() {
    app.get_monitors().map(HeaderBar)
    app.get_monitors().map(WindowClose)
    app.get_monitors().map(RecordBorder)
    app.get_monitors().map(StartupFade)
    app.get_monitors().map(ColumnPeek)
    app.get_monitors().map(PopupDim)
    app.get_monitors().map(HotCorner)
  },
})
