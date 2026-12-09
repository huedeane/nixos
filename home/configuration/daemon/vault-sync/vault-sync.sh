#!/usr/bin/env bash
# Two-way sync of the Obsidian vault with the NAS; symlinks become real copies there, listed in .vault-links for other machines to relink
set -euo pipefail

# Vault path comes from sops (obsidian/vault_dir); the NAS copy uses the same folder name under /mnt/shared
secret="/run/user/$(id -u)/secrets/obsidian_vault_dir"
if [ ! -s "$secret" ]; then
  echo "Vault path secret not available, skipping"
  exit 0
fi
local_dir=$(<"$secret")
nas_dir="/mnt/shared/$(basename "$local_dir")"
manifest="$nas_dir/.vault-links"
state_dir="${XDG_STATE_HOME:-$HOME/.local/state}/vault-sync"
base="$state_dir/links.base"

mkdir -p "$state_dir"
exec 9>"$state_dir/lock"
flock -n 9 || { echo "vault-sync already running"; exit 0; }

# Away from Tailscale too (or NAS not mounted yet): nothing to do, catch up next run
if ! mountpoint -q /mnt/shared; then
  echo "NAS not mounted, skipping"
  exit 0
fi

# First sync with a vault on both sides would merge two git repos file by file, so refuse
if [ ! -f "$state_dir/initialized" ] && [ -n "$(ls -A "$local_dir" 2>/dev/null)" ] \
  && [ -n "$(ls -A "$nas_dir" 2>/dev/null)" ]; then
  echo "First sync but both $local_dir and $nas_dir have files; move the local vault aside first" >&2
  exit 1
fi
mkdir -p "$local_dir" "$nas_dir"
touch "$base"

list_links() {
  find "$local_dir" -type l -not -path '*/.git/*' -printf '%P\t%l\n' | sort
}

# ---- Links from the NAS list ----
# Listed but not here: deleted here if this machine had it last run, otherwise new from another machine
list_links > "$state_dir/links.local"
if [ -f "$manifest" ]; then
  while IFS=$'\t' read -r path target; do
    [ -n "$path" ] || continue
    cut -f1 "$state_dir/links.local" | grep -qxF -- "$path" && continue
    if cut -f1 "$base" | grep -qxF -- "$path"; then
      rm -f "$nas_dir/$path"
      echo "link removed: $path"
    elif [ -e "$local_dir/$path" ] || [ -L "$local_dir/$path" ]; then
      echo "link skipped, a real file is here: $path" >&2
    else
      mkdir -p "$(dirname "$local_dir/$path")"
      ln -s "$target" "$local_dir/$path"
      echo "link created: $path"
    fi
  done < "$manifest"
fi
list_links > "$state_dir/links.local"

# ---- Vault files ----
# Link paths are left out; their NAS copies are written below
ignores=()
while IFS=$'\t' read -r path _; do
  ignores+=(-ignore "Path $(printf '%s' "$path" | sed 's/[][*?{},\\]/\\&/g')")
done < "$state_dir/links.local"

rc=0
unison "$local_dir" "$nas_dir" \
  -batch -auto -terse -times -prefer newer \
  -perms 0 -dontchmod -links false -ignoreinodenumbers -fastcheck true \
  -ignore 'Path .vault-links' -ignore 'Name index.lock' -ignore 'Name .unison*' \
  "${ignores[@]}" \
  -logfile "$state_dir/unison.log" || rc=$?
# 1 = some files skipped, 2 = some failed; only 3 (fatal) stops the run
[ "$rc" -lt 3 ] || exit "$rc"
touch "$state_dir/initialized"

# ---- Link copies on the NAS ----
while IFS=$'\t' read -r path _; do
  src="$local_dir/$path" dst="$nas_dir/$path"
  [ -e "$src" ] || continue
  cmp -s "$src" "$dst" && continue
  mkdir -p "$(dirname "$dst")"
  cp -L "$src" "$dst.tmp"
  mv -f "$dst.tmp" "$dst"
done < "$state_dir/links.local"

cp "$state_dir/links.local" "$manifest.tmp"
mv -f "$manifest.tmp" "$manifest"
mv -f "$state_dir/links.local" "$base"
exit "$rc"
