// Nerd Font glyphs the panel and its pill use
export const ICON = {
  wifi: "\u{f05a9}",
  wifiOff: "\u{f05aa}",
  ethernet: "\u{f0200}",
  copy: "\u{f0c5}",
  bluetooth: "\u{f00af}",
  bluetoothOff: "\u{f00b2}",
  volume: "\u{f057e}",
  volumeOff: "\u{f0581}",
  mic: "\u{f036c}",
  micOff: "\u{f036d}",
  brightness: "\u{f522}",
  bolt: "\u{f140c}",
  moon: "\u{f0594}",
  cup: "\u{f06ca}",
  bellOff: "\u{f0a91}",
  camera: "\u{f0d5d}",
  record: "\u{f0ec3}",
  area: "\u{f0489}",
  window: "\u{f05af}",
  cog: "\u{f08bb}",
  lock: "\u{f0341}",
  power: "\u{f0425}",
  logout: "\u{f0343}",
  restart: "\u{f0709}",
  speaker: "\u{f04c3}",
  headphones: "\u{f02cb}",
  monitor: "\u{f0379}",
  usb: "\u{f0553}",
  right: "\u{f0142}",
  left: "\u{f0141}",
  down: "\u{f0140}",
  up: "\u{f0143}",
  charging: "\u{f0084}",
}

const BATTERY = ["\u{f007a}", "\u{f007b}", "\u{f007c}", "\u{f007d}", "\u{f007e}", "\u{f007f}", "\u{f0080}", "\u{f0081}", "\u{f0082}", "\u{f0079}"]

export const batteryIcon = (percentage: number, charging: boolean) =>
  charging ? ICON.charging : BATTERY[Math.min(9, Math.max(0, Math.floor(percentage * 10)))]
