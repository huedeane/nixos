#!/usr/bin/env sh
# Every repo script in ~/.local/bin starts through here: run-script.sh <path in the repo> <installed copy> [args]
live="$HOME/.config/nixos/$1"
script="$2"
shift 2

# The marker only exists after an edit mode rebuild (run-script.nix)
[ -e "$HOME/.local/state/nixos/edit-mode" ] && [ -f "$live" ] && script="$live"

[ -x "$script" ] && exec "$script" "$@"
# Not executable: start it with the interpreter from its first line
read -r shebang <"$script"
exec ${shebang#"#!"} "$script" "$@"
