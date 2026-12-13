#!/usr/bin/env bash
# Copies the Godot editor addons in this folder into a project and enables them in project.godot
# Usage: install.sh <project dir> [addon ...]   (default: every addon here)
set -euo pipefail

src=$(dirname "$(readlink -f "$0")")
project=$(readlink -f "${1:?usage: install.sh <project dir> [addon ...]}")
shift
[[ -f $project/project.godot ]] || { echo "$project: no project.godot" >&2; exit 1; }

if (($#)); then addons=("$@"); else
  addons=(); for d in "$src"/*/plugin.cfg; do addons+=("$(basename "$(dirname "$d")")"); done
fi

mkdir -p "$project/addons"
for a in "${addons[@]}"; do
  [[ -f $src/$a/plugin.cfg ]] || { echo "$a: not an addon in $src" >&2; exit 1; }
  # Replaces the old copy but keeps Godot's .import files
  rsync -a --delete --exclude '*.import' "$src/$a/" "$project/addons/$a/"
  chmod -R u+w "$project/addons/$a"
  echo "installed $a"
done

python3 -I - "$project/project.godot" "${addons[@]}" <<'PY'
import re, sys
path, addons = sys.argv[1], sys.argv[2:]
text = open(path).read()
want = [f"res://addons/{a}/plugin.cfg" for a in addons]
m = re.search(r'^enabled=PackedStringArray\((.*)\)$', text, re.M)
have = re.findall(r'"([^"]*)"', m.group(1)) if m else []
merged = have + [w for w in want if w not in have]
line = "enabled=PackedStringArray(" + ", ".join(f'"{p}"' for p in merged) + ")"
if m:
    text = text[:m.start()] + line + text[m.end():]
elif re.search(r'^\[editor_plugins\]$', text, re.M):
    text = re.sub(r'^\[editor_plugins\]$', "[editor_plugins]\n\n" + line, text, count=1, flags=re.M)
else:
    text = text.rstrip("\n") + "\n\n[editor_plugins]\n\n" + line + "\n"
open(path, "w").write(text)
print("enabled:", ", ".join(merged))
PY
