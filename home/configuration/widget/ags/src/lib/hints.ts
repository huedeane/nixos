// Project
import { palette } from "./palette"
import { colored } from "./utils"

export type Keys = [key: string, label: string][]

// Footer hints: "tab next · arrows move"
export const hints = (keys: Keys) =>
  keys
    .map(([key, label]) => `${colored(key, palette.lavender, true)} ${colored(label, palette.overlay1)}`)
    .join(colored(" · ", palette.overlay0))
