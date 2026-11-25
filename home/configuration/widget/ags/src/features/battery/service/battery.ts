// Libraries
import { createBinding, createComputed } from "ags"
import AstalBattery from "gi://AstalBattery"

// Charge (0-1), whether it's charging, and whether this machine has a battery at all
export const batteryState = () => {
  const battery = AstalBattery.get_default()
  return {
    percentage: createBinding(battery, "percentage"),
    charging: createBinding(battery, "charging"),
    isPresent: createComputed(
      [createBinding(battery, "isPresent"), createBinding(battery, "deviceType")],
      (present, type) => present && type === AstalBattery.Type.BATTERY,
    ),
  }
}
