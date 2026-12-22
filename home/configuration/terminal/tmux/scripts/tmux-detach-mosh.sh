#!/usr/bin/env sh
# tmux-detach-mosh.sh <session>: detach the session's mosh clients, as mosh keeps them attached (and sizing windows) after the phone is gone
tmux list-clients -t "=$1" -F '#{client_pid} #{client_tty}' | while read -r pid tty; do
  parent=$pid
  while [ "${parent:-0}" -gt 1 ]; do
    if [ "$(ps -o comm= -p "$parent")" = mosh-server ]; then
      tmux detach-client -t "$tty"
      break
    fi
    parent=$(ps -o ppid= -p "$parent" | tr -d ' ')
  done
done
