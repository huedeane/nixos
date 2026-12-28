// Libraries
import app from "ags/gtk4/app"

// Project
import { applyBaseCss } from "@lib/utils"
import Greeter from "@layouts/greeter/greeter"

// Styles
import style from "./style.scss"

// Login screen run by greetd (hosts/modules/display/greetd), separate from the shell in app.ts
app.start({
  instanceName: "ags-greeter",
  main() {
    applyBaseCss(style)
    Greeter()
  },
})
