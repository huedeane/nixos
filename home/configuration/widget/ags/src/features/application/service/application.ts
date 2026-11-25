// Libraries
import { execAsync } from "ags/process"

// rofi's app list
export const openRofi = () => execAsync("rofi -show drun").then(console.log).catch(console.error)
