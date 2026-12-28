// Libraries
import app from "ags/gtk4/app"

// Project
import { lockTest } from "@layouts/lock-screen/lock-screen"
import { applyBaseCss } from "@lib/utils"

// Styles
import style from "./style.scss"

// Lock screen test mode, separate from the shell in app.ts (see lockTest)
app.start({
  instanceName: "ags-lock-test",
  main() {
    applyBaseCss(style)
    lockTest()
  },
})
