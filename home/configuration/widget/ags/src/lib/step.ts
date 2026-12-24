// One step of every volume and brightness control, the same as the volume keys (hyprland.lua)
export const STEP = 0.02

// Nearest whole step, kept within 0-100%, so levels are always even
export const toStep = (value: number) => Math.min(1, Math.max(0, Math.round(value / STEP) * STEP))
