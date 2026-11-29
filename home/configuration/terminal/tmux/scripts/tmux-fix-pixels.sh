#!/usr/bin/env sh
# Windows made before a client attached keep tmux's 16x32 fallback cell size (images crop); a 1-column resize makes tmux take the real one
tmux list-windows -a -F '#{window_id} #{window_width}' | while read -r id width; do
  tmux setw -t "$id" aggressive-resize off \; \
    resize-window -t "$id" -x $((width - 1)) \; \
    setw -u -t "$id" window-size \; \
    setw -u -t "$id" aggressive-resize
done
