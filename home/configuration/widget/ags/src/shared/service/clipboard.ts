// Libraries
import { execAsync } from "ags/process"

export const copyText = (text: string) => execAsync(["wl-copy", text]).catch(console.error)
