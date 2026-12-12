#!/usr/bin/env bash

# Print the theme that fits a COLS x ROWS window (defaults to the current terminal)
if [ -z "$COLS" ] || [ -z "$ROWS" ]; then
  read -r ROWS COLS < <(stty size < /dev/tty)
fi

if [ "$COLS" -gt 170 ]; then
  theme=catppuccin_frappe
elif [ "$COLS" -gt 100 ]; then
  theme=catppuccin_frappe_mobile
else
  theme=catppuccin_frappe_small
fi

# Short windows drop the cover + cava row so the queue keeps its space
if [ "$theme" != catppuccin_frappe ] && [ "$ROWS" -lt 36 ]; then
  theme="${theme}_compact"
fi

# The tmux music popup (leader + m) has no album art (mobile_compact when short); RMPC_POPUP comes from its bind, the session check covers restored sessions
if [ -n "$RMPC_POPUP" ] || { [ -n "$TMUX" ] && [ "$(tmux display -p -t "$TMUX_PANE" '#S' 2>/dev/null)" = MusicQueue ]; }; then
  if [ "$ROWS" -lt 36 ]; then theme=catppuccin_frappe_mobile_compact; else theme=catppuccin_frappe_popup; fi
fi

echo "$HOME/.config/rmpc/themes/$theme.ron"
