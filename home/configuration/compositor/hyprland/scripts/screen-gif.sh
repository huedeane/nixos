#!/usr/bin/env bash

# No argument: drag an area and start recording (run again instead of dragging: the whole
# monitor), or if already recording, save it as a GIF and copy it. While recording (binds in
# hyprland.lua): `save` (Ctrl+S) saves without copying, `copy` (Ctrl+C) saves and copies,
# `cancel` (Ctrl+Esc) throws it away.
# `stop` is no argument that never starts one, `pause`/`resume` split it into parts joined at the end,
# `status` tells a restarted ags what is being recorded.
# `start area|window|<monitor> copy|save` (quick settings): what to record, and what no argument does when stopping.

mode=${1:-toggle}

dir="$HOME/Videos/Recordings"
state="${XDG_RUNTIME_DIR:-/tmp}/screen-gif"
pidfile="$state/pid"
paused="$state/paused"
selecting="$state/selecting"
after="$state/after"

# Red outline just outside the recorded area and "Recording" in the bar, drawn by ags
border() {
  ags request record-border "$@" >/dev/null 2>&1 || true
}

notify() {
  notify-send -a "screen-gif" -h string:x-dunst-stack-tag:screen-gif "$@"
}

# "x,y wxh" of the monitor jq's `select($1)` finds, with $name set to $2
monitor_geometry() {
  hyprctl monitors -j | jq -r --arg name "$2" '.[] | select('"$1"')
    | (if .transform % 2 == 1 then [.height, .width] else [.width, .height] end) as [$w, $h]
    | "\(.x),\(.y) \($w / .scale | round)x\($h / .scale | round)"'
}

# "x,y wxh" of every window on screen, cut to its monitor
window_geometries() {
  jq -rn --argjson monitors "$(hyprctl monitors -j)" --argjson clients "$(hyprctl clients -j)" '
    $clients[] | select(.mapped and (.hidden | not)) | . as $c
    | $monitors[] | select(.id == $c.monitor)
    | select($c.workspace.id == .activeWorkspace.id or $c.workspace.id == .specialWorkspace.id)
    | (if .transform % 2 == 1 then [.height, .width] else [.width, .height] end) as [$w, $h]
    | ([$c.at[0], .x] | max) as $x1 | ([$c.at[1], .y] | max) as $y1
    | ([$c.at[0] + $c.size[0], .x + ($w / .scale | round)] | min) as $x2
    | ([$c.at[1] + $c.size[1], .y + ($h / .scale | round)] | min) as $y2
    | select($x2 > $x1 and $y2 > $y1)
    | "\($x1),\($y1) \($x2 - $x1)x\($y2 - $y1)"'
}

recording() {
  [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null
}

# Recording or paused
active() {
  recording || [ -f "$paused" ]
}

now() { date +%s%3N; }

# Milliseconds recorded so far, without the pauses
elapsed() {
  ms=$(cat "$state/elapsed" 2>/dev/null || echo 0)
  [ -f "$paused" ] || ms=$((ms + $(now) - $(cat "$state/started")))
  echo "$ms"
}

show() {
  IFS=', x' read -r x y w h <"$state/area"
  [ -f "$paused" ] && is=paused || is=running
  border show "$x" "$y" "$w" "$h" "$(cat "$state/what")" "$(elapsed)" "$is"
}

# Records one part and waits for it to end
record() {
  part="$state/part-$(now).mp4"
  now >"$state/started"
  rm -f "$paused"
  wf-recorder -g "$(cat "$state/area")" -f "$part" >"$state/log" 2>&1 &
  pid=$!
  echo "$pid" >"$pidfile"
  show

  # Pidfile still ours after it exits: it died on its own, so say so and keep any earlier parts
  wait "$pid"
  [ "$(cat "$pidfile" 2>/dev/null)" = "$pid" ] || return
  rm -f "$pidfile" "$part"
  if compgen -G "$state/part-*.mp4" >/dev/null; then
    touch "$paused"
    show
  else
    border hide
  fi
  notify "Recording failed" "$(tail -n 1 "$state/log")" --urgency=critical
}

stop() {
  recording || return
  pid=$(cat "$pidfile")
  # Removed first so record() knows this stop is intended
  rm -f "$pidfile"
  kill -INT "$pid"
  while kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
}

case "$mode" in
status)
  active && show
  exit 0
  ;;
pause)
  recording || exit 0
  ms=$(elapsed)
  echo "$ms" >"$state/elapsed"
  touch "$paused"
  show
  stop
  exit 0
  ;;
resume)
  [ -f "$paused" ] && ! recording && record
  exit 0
  ;;
esac

if [ "$mode" = "cancel" ]; then
  active || exit 0
  stop
  rm -f "$paused" "$state"/part-*.mp4
  border hide
  notify "Recording" "Recording cancelled" --urgency=low --expire-time=2000
  exit 0
fi

if active; then
  if [ "$mode" = start ]; then
    notify "Recording" "Already recording" --urgency=low --expire-time=2000
    exit 0
  fi
  stop
  # Moved aside, so a new recording can start while this one converts
  parts=$(mktemp -d "$state/convert-XXXXXX")
  mv "$state"/part-*.mp4 "$parts"
  rm -f "$paused"
  border hide
  printf "file '%s'\n" "$parts"/part-*.mp4 >"$parts/list"
  [ "$mode" = toggle ] || [ "$mode" = stop ] && mode=$(cat "$after" 2>/dev/null)
  [ "$mode" = save ] && copy=false || copy=true

  mkdir -p "$dir"
  gif="$dir/$(date +%Y-%m-%d_%H-%M-%S).gif"
  notify "Recording" "Converting to GIF..." --expire-time=0

  # Drop unchanged frames (idle stretches otherwise become 1x1 GIF frames that break
  # kitty previews) and keep real timing with vfr; two-pass palette keeps colours
  # accurate; cap width so files stay shareable
  if ! ffmpeg -loglevel error -y -f concat -safe 0 -i "$parts/list" \
    -vf "fps=15,mpdecimate,scale='min(1280,iw)':-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5" \
    -fps_mode vfr \
    "$gif"; then
    notify "Recording" "GIF conversion failed, the video is in $parts" --urgency=critical
    exit 1
  fi
  rm -rf "$parts"

  summary="$(basename "$gif") · $(du -h "$gif" | cut -f1)"
  if $copy; then
    wl-copy --type text/uri-list "file://$gif"
    summary="$summary · copied"
  fi
  action=$(notify "Recording saved" "$summary" \
    --category=x-success \
    --icon="$gif" \
    --action="open=Open" \
    --action="folder=Show in folder")
  case "$action" in
  open) xdg-open "$gif" ;;
  folder) xdg-open "$dir" ;;
  esac
  exit 0
fi

# stop/save/copy only mean something while a recording is running
[ "$mode" = toggle ] || [ "$mode" = start ] || exit 0

mkdir -p "$state"
what=Area
slurp=$(cat "$selecting" 2>/dev/null)
if [ -n "$slurp" ] && [ "$(ps -o comm= -p "$slurp")" = slurp ]; then
  # Second press while choosing an area: record the monitor the mouse is on
  kill "$slurp"
  what=Screen
  geometry=$(monitor_geometry .focused "")
  [ -n "$geometry" ] || exit 1
elif echo "${3:-copy}" >"$after" && [ "$mode" = start ] && [ "$2" != area ] && [ "$2" != window ]; then
  what=Screen
  geometry=$(monitor_geometry '.name == $name' "$2")
  [ -n "$geometry" ] || exit 1
else
  if [ "$mode" = start ] && [ "$2" = window ]; then
    what=Window
    window_geometries >"$state/windows"
    slurp -r -d <"$state/windows" >"$state/geometry" &
  else
    slurp -d >"$state/geometry" &
  fi
  echo $! >"$selecting"
  wait $! || exit 0
  geometry=$(cat "$state/geometry")
fi
IFS=', x' read -r _ _ w h <<<"$geometry"
# A click or tiny drag is a slip, and wf-recorder dies on areas this small
if [ "$w" -lt 16 ] || [ "$h" -lt 16 ]; then
  notify "Recording" "Area too small, drag a bigger one" --urgency=low --expire-time=3000
  exit 0
fi
rm -f "$state"/part-*.mp4
echo "$geometry" >"$state/area"
echo "$what" >"$state/what"
echo 0 >"$state/elapsed"
record
