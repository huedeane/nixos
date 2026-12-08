#!/usr/bin/env bash
# Popup prompt instead of tmux's status-line one: tmux-input.sh <initial text> <tmux command...> ("%%" becomes the input), or --confirm <tmux command...>
style=(--layout=reverse --border=none --list-border=none --input-border=none --input-label='' --info=hidden --no-separator --padding=0 --pointer='➤')

if [ "$1" = --confirm ]; then
  shift
  choice=$(printf 'No\nYes\n' | fzf "${style[@]}" --no-input --list-label='' --bind 'left-click:accept') || exit 0
  [ "$choice" = Yes ] && tmux "$@"
  exit 0
fi

initial=$1
shift
# Esc exits 130; Enter with no list match exits 1 but still prints the query
value=$(fzf "${style[@]}" --print-query --query="$initial" --prompt=' > ' < /dev/null)
[ $? -eq 130 ] && exit 0
value=$(printf '%s' "$value" | head -n1)
[ -z "$value" ] && exit 0

args=()
for a in "$@"; do args+=("${a//%%/$value}"); done
tmux "${args[@]}"
