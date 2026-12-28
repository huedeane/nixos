# Features

One folder per feature: `<name>.tsx`, its `style/` and its `service/` (everything outside the UI). A feature never imports another one; shared pieces go in `../shared`, and `../layouts` puts features together.

## Overview

| Feature | Where | What it does |
| --- | --- | --- |
| [application](#application) | Bar, left | Opens the window overview |
| [workspace](#workspace) | Bar, left | Workspace dots and column arrows |
| [media](#media) | Bar, left | Song that is playing, with controls |
| [launcher](#launcher) | Bar, center | App launcher |
| [datetime](#datetime) | Bar, center | Clock and calendar |
| [notification](#notification) | Bar, center; lock screen | Notification history |
| [record-border](#record-border) | Bar, right; over the screen | GIF recording outline and controls |
| [vnc](#vnc) | Bar, right; lock screen | Who is viewing this desktop |
| [tailscale](#tailscale) | Bar, right | Devices and exit nodes |
| [quick-settings](#quick-settings) | Bar, right | Sliders, network, power and capture |
| [battery](#battery) | Lock screen, greeter | Battery level |
| [microphone](#microphone) | Lock screen | Microphone volume and mute |
| [volume](#volume) | Lock screen | Speaker volume and mute |
| [column-peek](#column-peek) | Over the windows | Click a half-visible column to focus it |
| [window-close](#window-close) | Over the windows | Close button on the focused window |
| [hot-corner](#hot-corner) | Screen corner | Opens the window overview |
| [startup-fade](#startup-fade) | Whole screen | Fades in at login and out at logout |

## Keybinds

Set in `hyprland.lua`. The requests also work from a terminal, and open the panel on the focused monitor.

| Key | Request | Opens |
| --- | --- | --- |
| Super+Return | `ags request launcher` | Launcher |
| Super+D | `ags request calendar` | Calendar |
| Super+N | `ags request notifications` | Notifications |
| Super+V | `ags request tailscale` | Tailscale |
| Super+Escape | `ags request quick-settings` | Quick Settings |
| Super+Ctrl+Shift+Escape | `ags request logout` | Fades out and logs out |
| Super+Shift+P | none, runs `screen-gif.sh` | GIF recording |

## Bar

### application

Hover to open the ScrollOverview, click to toggle it.

### workspace

One dot per workspace on this monitor, showing which is active and which have windows. Click a dot to go there; the arrows on each side move focus one column left or right.

### media

The song MPD is playing, with a scrolling title, progress line and audio bars.

- Hover for previous, pause and next.
- Click the title to open or close rmpc.
- Right-click to turn auto-skip on or off. It skips songs rated below 3 stars.
- Sends the "Now Playing" and "Skipped" notifications.

### launcher

Installed apps, with the five most recent on top. Opening one that is already running goes to its window; Shift+Enter starts it again. Type to search; what you typed can also be searched on the web, run in a terminal (Ctrl+Enter), or looked up in nixpkgs.

### datetime

Date and time. The panel shows Nextcloud calendar events by month or week.

- Space switches between month and week, `<` and `>` step through them.
- Number keys show or hide a calendar.
- Enter opens the selected day in the browser.

The server and login come from sops (`service/caldav.ts`).

### notification

Bell and a panel with past notifications, filters and Do Not Disturb. Dunst still shows the popups and keeps the history; this only reads it (`service/notifications.ts`). The lock screen shows just the count.

### record-border

Red outline around the area being recorded, and a bar pill with the elapsed time. Click the pill to save, pause or discard; discarding doesn't ask first. `screen-gif.sh` does the recording and reports to the bar through `ags request record-border`.

### vnc

Red pulsing pill, only there while someone is connected through wayvnc. The panel lists the viewers and can disconnect them, change which monitor they see, or rename the desktop. The lock screen has both too (without the log button), and uses the same service to know which monitor is being viewed.

### tailscale

Pill with the exit node's city and ping. The panel lists devices with their IPs to copy, turns the exit node on or off, and picks one by country and city. Type to filter.

### quick-settings

The NixOS logo at the far right. Scroll over it to change the volume.

- **Home:** volume, microphone and brightness sliders in 2% steps (`m` mutes), tiles for the pages, and switches for Night Light, Keep Awake and Do Not Disturb.
- **Network:** wired connection and Wi-Fi. `r` rescans.
- **Bluetooth:** devices. `r` rescans.
- **Power Mode:** power profile.
- **Power:** lock, suspend, log out, restart and power off.
- **Screenshot, Record:** an area, the whole screen or a window (keys 1, 2, 3).

Escape goes back a page. Brightness uses the backlight on laptops and `ddcutil` on external monitors. The pages' settings buttons only say "Not implemented yet".

## Lock screen and greeter

### battery

Level and charging state. Hidden on machines without a battery.

### microphone

Microphone level. Click to mute every input, scroll for 5% steps.

### volume

Speaker level. Click to mute, scroll for 2% steps.

## On the screen

### column-peek

Covers neighbouring columns that hang off the screen edge, so one click focuses them.

### window-close

A × on the focused window's top-right corner. Hidden in fullscreen and in the overview.

### hot-corner

Touching the top-left corner opens the ScrollOverview. Only on monitors with no other monitor to their left.

### startup-fade

Covers the screen in black at login until the wallpaper is ready, then fades in. At logout it fades to black before the session ends.
