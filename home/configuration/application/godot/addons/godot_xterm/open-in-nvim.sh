#!/usr/bin/env bash
# Godot's external editor: opens <file> [line] [col] in one shared nvim, in the "nvim" window of the tmux session "godot"
file=$1 line=${2:-1} col=${3:-1}
sock="${XDG_RUNTIME_DIR:-/tmp}/godot-nvim.sock"
unset TMUX

if nvim --server "$sock" --remote-expr 1 >/dev/null 2>&1; then
  nvim --server "$sock" --remote-send '<C-\><C-n>' >/dev/null
  nvim --server "$sock" --remote "$file" >/dev/null
  nvim --server "$sock" --remote-expr "cursor($line, $col)" >/dev/null
else
  rm -f "$sock"
  tmux has-session -t godot 2>/dev/null || tmux new-session -d -s godot
  tmux new-window -t godot: -n nvim nvim --listen "$sock" "+call cursor($line, $col)" "$file"
fi
tmux select-window -t godot:nvim
