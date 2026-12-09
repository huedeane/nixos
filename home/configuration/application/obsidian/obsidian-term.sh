#!/run/current-system/sw/bin/bash

# Runs nvim or Claude Code for Obsidian's terminal tabs as windows in the tmux session "obsidian"
# Obsidian's terminal starts with a bare environment, so rebuild what the commands below need
export PATH="/run/current-system/sw/bin:$PATH"
export USER="${USER:-$(id -un)}"
export HOME="${HOME:-$(getent passwd "$USER" | cut -d: -f6)}"
export PATH="/etc/profiles/per-user/$USER/bin:$HOME/.local/bin:$PATH"
export TERMINFO_DIRS="/run/current-system/sw/share/terminfo:/etc/profiles/per-user/$USER/share/terminfo"
run="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
# Use the desktop session's tmux socket dir (the runtime dir), not tmux's /tmp default
export TMUX_TMPDIR="${TMUX_TMPDIR:-$run}"
unset TMUX
# Failures before tmux takes over the tab go here, since the tab closes too fast to read them
exec 3>&2 2>>"$run/obsidian-term.log"
session=obsidian

# The nvim-edit-toggle plugin leaves the vault (Claude) or note (nvim) to open in these files
claude_dir=$(cat "$run/obsidian-claude-target" 2>/dev/null)
rm -f "$run/obsidian-claude-target"
[ "$1" = claude ] && claude_dir="$PWD"

if [ -n "$claude_dir" ]; then
  key="claude:$claude_dir"
  dir="$claude_dir"
  name=claude
  # Continue the vault's last conversation; --continue refuses one still running in the background, so start fresh then
  if compgen -G "$HOME/.claude/projects/${claude_dir//[^a-zA-Z0-9]/-}/*.jsonl" >/dev/null; then
    cmd=(bash -lc 'claude --continue || exec claude')
  else
    cmd=(bash -lc 'exec claude')
  fi
else
  file=$(cat "$run/obsidian-nvim-target" 2>/dev/null)
  dir="$PWD"
  if [ -n "$file" ]; then
    key="nvim:$file"
    name=$(basename "$file" .md)
    cmd=(nvim "$file")
  else
    key=""
    name=nvim
    cmd=(nvim)
  fi
fi

# Reuse the window already open for this note/vault, so closing the tab doesn't lose it
win=""
if [ -n "$key" ]; then
  win=$(tmux list-windows -t "=$session" -F '#{window_id} #{@obsidian-key}' 2>/dev/null |
    awk -v k="$key" 'substr($0, index($0, " ") + 1) == k { print $1; exit }')
fi
if [ -z "$win" ]; then
  if tmux has-session -t "=$session" 2>/dev/null; then
    win=$(tmux new-window -d -P -F '#{window_id}' -t "=$session:" -n "$name" -c "$dir" "${cmd[@]}")
  else
    win=$(tmux new-session -d -P -F '#{window_id}' -s "$session" -n "$name" -c "$dir" "${cmd[@]}")
  fi
  [ -n "$key" ] && tmux set -w -t "$win" @obsidian-key "$key"
fi
# Hide the pane title bar so the tab looks like a plain terminal
tmux set -w -t "$win" pane-border-status off

# Per-tab grouped session without a status bar (tabs don't mirror each other), gone when the tab closes, detached when its window exits
tab="$session-$$"
exec 2>&3 3>&-
exec tmux new-session -s "$tab" -t "=$session" \; set destroy-unattached on \; set status off \; \
  set-hook window-unlinked "if -F '#{==:#{hook_window},$win}' 'detach-client -s $tab'" \; \
  select-window -t "$win"
