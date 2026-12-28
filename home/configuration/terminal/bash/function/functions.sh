#!/usr/bin/env sh

check_paths() {
  for path in "$@"; do
    if [ ! -e "$path" ]; then
      echo "Error: path not found: $path"
      return 1
    fi
  done
}

# Ask for the sudo password before a build (nh only needs it at the end) and keep the cached
# login alive while nh runs, so a long build doesn't ask again
_sudo_upfront() {
  sudo -v || return 1
  (while sleep 60 && pgrep -u "$USER" -f "nh os switch" >/dev/null; do sudo -n -v; done &)
}

# Enable sops secrets only once the age key is in place (fresh installs build without them)
_with_secrets() {
  if grep -qs AGE-SECRET-KEY "$HOME/.config/sops/age/keys.txt"; then echo 1; else echo 0; fi
}

nix-rebuild() {
  local host="${1:-$NIXOS_HOST}"
  check_paths \
    "$NIXOS_CONFIG/hosts/profiles/$host/configuration.nix" \
    || return 1
  _sudo_upfront || return 1
  WITH_SECRETS=$(_with_secrets) nh os switch "$NIXOS_CONFIG" -H "$host" --impure -Q
}

nix-rebuild-edit() {
  local host="${1:-$NIXOS_HOST}"
  check_paths \
    "$NIXOS_CONFIG/hosts/profiles/$host/configuration.nix" \
    || return 1
  _sudo_upfront || return 1
  WITH_SECRETS=$(_with_secrets) EDIT_MODE=1 nh os switch "$NIXOS_CONFIG" -H "$host" --impure -Q
}

nix-edit() {
  check_paths \
    "$NIXOS_CONFIG/hosts/profiles/$NIXOS_HOST/configuration.nix" \
    || return 1

  nvim "$NIXOS_CONFIG/hosts/profiles/$NIXOS_HOST/configuration.nix"
}

hm-edit() {
  check_paths \
    "$NIXOS_CONFIG/home/profiles/$1.nix" \
    || return 1

  nvim "$NIXOS_CONFIG/home/profiles/$1.nix"
}

# Mount every unmounted filesystem (external / secondary drives).
# Dynamic: skips anything already mounted (system disk, boot) and swap.
mount-all() {
  local link dev
  for link in /dev/disk/by-uuid/*; do
    [ -e "$link" ] || continue
    dev=$(readlink -f "$link")
    findmnt -S "$dev" >/dev/null 2>&1 && continue
    swapon --show=NAME --noheadings 2>/dev/null | grep -qx "$dev" && continue
    echo "Mounting $dev ..."
    udisksctl mount -b "$dev"
  done
}

# Unmount everything mounted under /run/media/$USER.
unmount-all() {
  local m
  for m in "/run/media/$USER"/*; do
    [ -d "$m" ] || continue
    findmnt "$m" >/dev/null 2>&1 || continue
    echo "Unmounting $m ..."
    udisksctl unmount -b "$(findmnt -no SOURCE "$m")"
  done
}

# Mount / unmount a connected phone over MTP (generic — any device).
phone() {
  local uid uri mp
  uid=$(id -u)
  uri=$(gio mount -li 2>/dev/null | grep -oE 'activation_root=mtp://[^[:space:]]+' | sed 's/^activation_root=//' | head -1)

  if [ "$1" = "-u" ] || [ "$1" = "unmount" ]; then
    if [ -n "$uri" ]; then gio mount -u "$uri" && echo "Phone unmounted."; else echo "No phone mounted."; fi
    return
  fi

  if [ -z "$uri" ]; then
    echo "No phone detected. Plug it in and choose 'File transfer' on the device."
    return 1
  fi

  gio mount "$uri" >/dev/null 2>&1
  mp=$(find "/run/user/$uid/gvfs" -maxdepth 1 -name 'mtp:host=*' 2>/dev/null | head -1)
  if [ -z "$mp" ]; then
    echo "Mounted, but couldn't find it under /run/user/$uid/gvfs."
    return 1
  fi
  echo "Phone mounted at: $mp"
  cd "$mp" 2>/dev/null && ls
}

nas() {
  if [ "$1" = "-u" ] || [ "$1" = "unmount" ]; then
    systemctl stop mount-nas && echo "NAS unmounted."
    return
  fi

  echo "Mounting NAS ..."
  systemctl start mount-nas || { echo "Failed: check 'journalctl -u mount-nas'"; return 1; }
  echo "NAS mounted at: /mnt/shared (Archive at /mnt/archive)"
}

help() {
  echo ""
  echo "Nix"
  echo "  nix-rebuild <host> --> rebuild nixos config"
	echo "  nix-edit <host> --> edit host configuration.nix"
  echo "  hm-edit <host> --> edit home.nix"
  echo ""
  echo "Aliases"
  echo "  f --> yazi file manager"
  echo "  m --> rmpc music player"
  echo "  tmux <name> --> open that tmux session if it exists (over SSH, plain tmux opens \"ssh\")"
  echo "  bash-update --> reload bashrc"
  echo "  secret-edit --> edit sops age key (keys.txt)"
  echo "  hypr-update --> edit hyprland.lua"
  echo ""
  echo "Mount"
  echo "  mount-all --> mount all external / secondary drives"
  echo "  unmount-all --> unmount all external drives"
  echo "  phone / phone -u --> mount / unmount a connected phone (MTP)"
  echo "  nas / nas -u --> mount / unmount the QNAP NAS at /mnt/shared and /mnt/archive"
  echo ""
}

# `tmux <name>` opens that session if it exists; `tmux ssh`, or plain `tmux` over SSH, also creates "ssh"; the rest goes to tmux
tmux() {
  local name="$1"
  [[ $# -eq 0 && -n "$SSH_CONNECTION" && -z "$TMUX" ]] && name=ssh
  if [[ $# -gt 1 || -z "$name" || "$name" == -* ]]; then
    command tmux "$@"
  elif ! command tmux has-session -t "=$name" 2>/dev/null; then
    if [[ "$name" == ssh && -z "$TMUX" ]]; then command tmux new-session -s ssh; else command tmux "$@"; fi
  elif [[ -n "$TMUX" ]]; then
    command tmux switch-client -t "=$name"
  else
    command tmux attach-session -t "=$name"
  fi
}

# Claude shortcuts: c = claude, c n/m = continue in the nixos config/music dir, c <key> = a vault from the sops obsidian/claude_vaults list in tmux "obsidian"
c() {
  case "$1" in
  n) cd "$NIXOS_CONFIG" && { claude --continue || claude; } ;;
  m) cd "$HOME/Music" && { claude --continue || claude; } ;;
  *)
    local vault
    [ $# -eq 1 ] && vault=$(_c_vault "$1")
    if [ -n "$vault" ]; then _c_obsidian "$vault"; else claude "$@"; fi
    ;;
  esac
}

# Path for a vault key; the secret holds one "<key> <path>" line per vault
_c_vault() {
  local key path
  while read -r key path; do
    [ "$key" = "$1" ] && { printf '%s\n' "$path"; return; }
  done 2>/dev/null <"/run/user/$(id -u)/secrets/obsidian_claude_vaults"
}

# Reuse the vault's Claude window in tmux "obsidian" (same @obsidian-key as obsidian-term.sh), else open one
_c_obsidian() {
  local dir="$1" session=obsidian win
  local cmd="claude --continue || exec claude"
  win=$(tmux list-windows -t "=$session" -F '#{window_id} #{@obsidian-key}' 2>/dev/null |
    awk -v k="claude:$dir" 'substr($0, index($0, " ") + 1) == k { print $1; exit }')
  if [ -z "$win" ]; then
    if tmux has-session -t "=$session" 2>/dev/null; then
      win=$(tmux new-window -d -P -F '#{window_id}' -t "=$session:" -n claude -c "$dir" bash -lc "$cmd")
    else
      win=$(tmux new-session -d -P -F '#{window_id}' -s "$session" -n claude -c "$dir" bash -lc "$cmd")
    fi
    tmux set -w -t "$win" @obsidian-key "claude:$dir"
  fi
  tmux select-window -t "$win"
  if [ -n "$TMUX" ]; then tmux switch-client -t "=$session"; else tmux attach -t "=$session"; fi
}
