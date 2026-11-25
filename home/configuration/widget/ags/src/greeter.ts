// Libraries
import app from "ags/gtk4/app"

// Project
import Greeter from "@layouts/greeter/greeter"

// Login screen run by greetd (hosts/modules/display/greetd), separate from the shell in app.ts
app.start({
  instanceName: "ags-greeter",
  main() {
    Greeter()
  },
})
