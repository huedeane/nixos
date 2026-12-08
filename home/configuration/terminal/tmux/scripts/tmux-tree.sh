#!/usr/bin/env bash
# choose-tree's Enter command: switches to the picked item, or after x (@tree_kill) asks in a popup to kill it and reopens the tree
target=$1

if [ "$(tmux show -gv @tree_kill 2>/dev/null)" != 1 ]; then
  tmux switch-client -t "$target"
  exit 0
fi
tmux set -gu @tree_kill

# Targets look like "=name:" (session), "=name:1." (window) or "=name:1.%3" (pane)
case $target in
  *.?*) kind=pane    name=$(tmux display -p -t "$target" '#{pane_index}: #{pane_current_command}') ;;
  *.)   kind=window  name=$(tmux display -p -t "$target" '#{window_index}: #{window_name}') ;;
  *)    kind=session name=${target#=}; name=${name%:} ;;
esac

# Clients on a killed session switch to the last other one instead of detaching (closing the terminal)
kill="kill-$kind -t '$target'"
[ $kind = session ] && kill="set -t '$target' detach-on-destroy off \; $kill"

tmux session-tree
tmux display-popup -w 40 -h 4 -T " Kill $kind $name? " -E "tmux-input.sh --confirm $kill"
