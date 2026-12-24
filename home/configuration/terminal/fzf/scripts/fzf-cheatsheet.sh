#!/usr/bin/env sh
set -eu
CHEAT_DIR="$HOME/.config/nixos/home/configuration/terminal/fzf/data/keybinds"
export CHEAT_DIR          # so the fzf ctrl-e child process can see it

# --active: open a floating cheatsheet for the active window, Hyprland's own binds if there is none
if [ "${1:-}" = "--active" ]; then
  win=$(hyprctl activewindow -j | jq -r '"\(.pid // "") \(.floating // false) \(.class // "")"')
  pid=${win%% *} class=${win#* }
  floating=${class%% *} class=${class#* }
  # Pressing it again closes the cheatsheet
  [ "$class" = "tui-cheatsheet" ] && { kill "$pid"; exit 0; }
  name=$(printf '%s' "${class##*.}" | tr '[:upper:]' '[:lower:]')
  case "$class" in
    kitty|tui-*)
      # The program running in the terminal, looking through tmux to its active pane
      tty=$(ps --ppid "$pid" -o tty= | grep -m1 '^pts/' || true)
      pane=$(tmux list-clients -F '#{client_tty} #{pane_tty}' 2>/dev/null | awk -v t="/dev/$tty" '$1 == t { print $2 }')
      prog=$(detect-foreground.sh "${pane:-$tty}" 2>/dev/null || true)
      # Nix wrappers run as .name-wrapped, cut to 15 characters
      prog=$(printf '%s' "$prog" | sed 's/^\.\(.*\)-w[a-z]*$/\1/')
      [ "$prog" = "cava" ] && prog="rmpc"
      # A program without a list (a shell, claude) gets the general terminal one
      if [ -n "$prog" ] && [ -e "$CHEAT_DIR/$prog.json" ]; then
        name=$prog
      else
        name="terminal"
      fi
      ;;
  esac
  name=${name:-hyprland}
  if [ ! -e "$CHEAT_DIR/$name.json" ]; then
    notify-send "Cheatsheet" "No cheatsheet for $name" --expire-time=3000
    exit 0
  fi
  # Over a popup it opens smaller, by a window rule on this title
  title=cheatsheet
  [ "$floating" = true ] && title=cheatsheet-small
  exec kitty --class tui-cheatsheet --title "$title" -o confirm_os_window_close=0 fzf-cheatsheet.sh "$name"
fi

# --tag FILE MODE KEYS DESCRIPTION: add or remove the "essential" tag of one keybind, then redo the open cheatsheet's lists
retag=0
if [ "${1:-}" = "--tag" ]; then
  retag=1
  # Fields come from the TSV, so they are compared in its escaped form
  n=$(jq -r --arg row "$3	$4	$5" 'map([.mode // "", .keys // "", .description // ""] | @tsv) | index($row) // empty' "$2")
  if [ -n "$n" ]; then
    has=$(jq --argjson n "$n" '.[$n].tags // [] | any(. == "essential")' "$2")
    # Edited as text, as jq would reformat the whole file
    awk -v n="$n" -v has="$has" '
      /"keys":/ { entry++ }
      entry == n + 1 && /"tags":/ { intags = 1; opening = 1 }
      intags {
        end = /\]/
        if (has == "true") {
          was = $0
          if (!sub(/"essential", */, "")) sub(/(, *)?"essential"/, "")
          if (was != $0 && $0 ~ /^ *$/) { if (end) intags = 0; next }
        } else if (opening) {
          if (/\[ *$/) $0 = $0 "\n      \"essential\","
          else { sub(/\[ */, "[\"essential\", "); sub(/, *\]/, "]") }
        }
        opening = 0
        if (end) intags = 0
      }
      { print }
    ' "$2" > "$LISTS/edited"
    if jq empty "$LISTS/edited" 2>/dev/null; then
      cat "$LISTS/edited" > "$2"
    else
      notify-send "Cheatsheet" "Couldn't change the tag, use Ctrl+E" --expire-time=3000
    fi
  fi
  set -- "$CHEAT_NAME"
fi

CMD="${1:-${CALLER_TTY:-}}"
case "$CMD" in
  /dev/*|pts/*) CMD=$(detect-foreground.sh "$CMD") ;;
esac
[ "$CMD" = "cava" ] && CMD="rmpc"
filter="$CMD"
export CHEAT_NAME="$CMD" CHEAT_SCRIPT="$0"

# --- Validate JSON ---
for f in "$CHEAT_DIR"/*.json; do
  [ -e "$f" ] || continue
  if ! jq empty "$f" >/dev/null 2>&1; then
    echo "Error: invalid JSON in $f" >&2
    exit 1
  fi
done

# --- Grab json and convert to TSV ---
build() {
  for f in "$CHEAT_DIR"/*.json; do
    [ -e "$f" ] || continue
    program=$(basename "$f" .json)
    jq -r --arg program "$program" '
      .[]
      | [ $program,
          (.mode // ""),
          (.keys // ""),
          ((.tags // []) | join(", ")),
          (.description // "") ]
      | @tsv
    ' "$f"
  done
}

# --- Decide whether the requested group has any entries ---
DATA=$(build)
no_match=0
if [ -n "$filter" ] && ! printf '%s\n' "$DATA" | cut -f1 | grep -Fxq "$filter"; then
  no_match=1
fi

# --- Build display list (drops Group when filtering, drops Mode when all empty) ---
# Output fields:  1=display line   2=file   3=description   4=keys   5=tags   6=mode and 7=keys as in the file
display() {
  cols=$(tput cols </dev/tty 2>/dev/null || echo 80)
  OFFSET=10
  width=$((cols > OFFSET ? cols - OFFSET : cols))
  printf '%s\n' "$DATA" | awk -F'\t' -v filter="$filter" -v width="$width" -v cheatdir="$CHEAT_DIR" '
    BEGIN {
      wp = length("group"); wm = length("mode")
      wk = length("keys");  wd = length("description")
      key = "\033[1;38;2;186;187;241m"; dim = "\033[38;2;115;121;148m"; tag = "\033[38;2;148;156;187m"; off = "\033[0m"
    }
    function add(text, style) { plain = plain text; color = color style text off }
    # Turns "\047Ctrl-x\047, \047Ctrl-e\047" into plain and coloured text: "Ctrl + (x e)"
    function format_keys(s,   tok, sep, prefix, mods, last, name, i, n, part, hold, more) {
      plain = ""; color = ""; prefix = -1; last = ""; sep = ""; hold = 0
      while (s != "") {
        if (match(s, /^\047(\047|[^\047]+)\047/)) { tok = substr(s, 2, RLENGTH - 2); s = substr(s, RLENGTH + 1) }
        else { tok = s; s = "" }
        name = tok; mods = ""
        while (match(name, /^(Super|Fn|Ctrl|Alt|Shift)-./)) { mods = mods substr(name, 1, RLENGTH - 1); name = substr(name, RLENGTH) }
        # "Super + H / Left" when both share the modifiers, "Ctrl + a or Home" when they do not
        if (sep == " / " && mods != last) sep = " or "
        # Ctrl held for a whole sequence is shown once, around it: "Ctrl + (x e)"
        if (hold) sep = " "
        if (sep != "") add(sep, dim)
        more = (mods ~ /^Ctrl-/ && s ~ /^, \047Ctrl-/)
        if (more && !hold) { hold = 1; add("Ctrl", key); add(" + (", dim) }
        if (hold) mods = substr(mods, 6)
        if (sep != " / ") {
          n = split(mods, part, "-")
          for (i = 1; i < n; i++) { add(part[i], key); add(" + ", dim) }
        }
        add(name, key)
        if (hold && !more) { add(")", dim); hold = 0 }
        last = mods
        # Keys after a leader or a single letter read as "leader c", others as "Ctrl + x, then e"
        if (prefix == -1) prefix = (tok == "leader" || tok == "Space" || length(tok) == 1)
        sep = ""
        if (substr(s, 1, 3) == " / ")     { sep = " / "; s = substr(s, 4); prefix = -1 }
        else if (substr(s, 1, 2) == ", ") { sep = prefix ? " " : ", then "; s = substr(s, 3) }
      }
    }
    function pad(text, w) { return sprintf("%*s", w - length(text) + 2, "") }
    {
      raw = $2
      # The terminal list includes the tmux one
      if (filter == "terminal" && $1 == "tmux") $2 = ($2 == "" || $2 == "Normal") ? "Tmux" : "Tmux " $2
      else if (filter != "" && $1 != filter) next
      n++
      rawmode[n] = raw; rawkeys[n] = $3
      format_keys($3)
      prog[n]=$1; mode[n]=toupper(substr($2, 1, 1)) substr($2, 2); keys[n]=plain; ckeys[n]=color; tags[n]=$4; desc[n]=$5
      # Rows of the same mode are shown together, in the order the modes first appear
      if (!(($1, mode[n]) in seen)) { seen[$1, mode[n]] = ++groups }
      group[n] = seen[$1, mode[n]]
      if (length($1) > wp) wp = length($1)
      if (length($2) > wm) wm = length($2)
      if (length(plain) > wk) wk = length(plain)
      if (length($5) > wd) wd = length($5)
    }
    END {
      if (filter != "" && n == 0) {
        msg = sprintf("No Keybind for %s was found", filter)
        left = int((width - length(msg)) / 2)
        if (left < 0) left = 0
        printf "%*s%s\n", left, "", msg
        exit
      } else {
        show_group = (filter == "")
        show_mode = 0
      }
      for (i = 1; i <= n; i++) if (mode[i] != "") { show_mode = 1; break }
      # Header (single field, no hidden cols)
      h = ""
      if (show_group) h = h "Group" pad("group", wp)
      if (show_mode)  h = h "Mode" pad("mode", wm)
      print h "Keys" pad("keys", wk) "Description" pad("description", wd) "Tags"
      for (g = 1; g <= groups; g++) for (i = 1; i <= n; i++) {
        if (group[i] != g) continue
        line = ""
        if (show_group) line = line dim prog[i] off pad(prog[i], wp)
        if (show_mode)  line = line dim mode[i] off pad(mode[i], wm)
        line = line ckeys[i] pad(keys[i], wk) desc[i] pad(desc[i], wd) tag tags[i] off
        printf "%s\t%s\t%s\t%s\t, %s,\t%s\t%s\n", line, (cheatdir "/" prog[i] ".json"), desc[i], keys[i], tags[i], rawmode[i], rawkeys[i]
      }
    }
  '
}

# --- Border label ---
if [ -n "$filter" ]; then
  rest=${filter#?}
  label=" Keybinds · $(printf '%s' "${filter%"$rest"}" | tr '[:lower:]' '[:upper:]')$rest "
else
  label=" Keybinds "
fi

# --- Key hints (a header below the prompt, as this layout puts fzf's own footer at the top) ---
key=$(printf '\033[1;38;2;186;187;241m')
txt=$(printf '\033[0;38;2;148;156;187m')
hints="${key}?${txt} essentials / all · ${key}ctrl-t${txt} tag essential · ${key}ctrl-e${txt} edit list · ${key}esc${txt} close"
# What the lists' own key names stand for: Super is Hyprland's mainMod (ALT), leader is the tmux prefix
case "$filter" in ""|tmux|terminal) hints="${key}leader${txt} = Ctrl + Space · $hints" ;; esac
case "$filter" in ""|hyprland) hints="${key}Super${txt} = Alt key · $hints" ;; esac

# Outside tmux it's a Hyprland window, which already has a border: only keep the title line
border=top
[ -n "${TMUX:-}" ] && border=rounded

# --- Essentials ---
if [ "$retag" -eq 0 ]; then
  LISTS=$(mktemp -d)
  export LISTS
  trap 'rm -rf "$LISTS"' EXIT
fi
display > "$LISTS/all"
awk -F'\t' 'NR == 1 || $5 ~ /, essential,/' "$LISTS/all" > "$LISTS/essential"
[ "$retag" -eq 1 ] && exit 0
# "?" switches between every keybind and the ones tagged "essential", the prompt says which is shown
toggle='?:transform:case "$FZF_PROMPT" in
  Essential*) echo "change-prompt(❯ )+reload(cat $LISTS/all)" ;;
  *) echo "change-prompt(Essential ❯ )+reload(cat $LISTS/essential)" ;;
esac'
retag_bind='ctrl-t:transform:sh "$CHEAT_SCRIPT" --tag {2} {6} {7} {3}
case "$FZF_PROMPT" in Essential*) list=essential ;; *) list=all ;; esac
echo "track-current+reload-sync(cat $LISTS/$list)"'

# --- Fzf options ---
export FZF_ITEMS=Keybinds
set -- \
  --ansi \
  --layout=reverse-list \
  --border="$border" --border-label="$label" \
  --header-lines=1 --header-lines-border=inline \
  --header="$hints" --header-first --header-border=top --header-label='' \
  --color=header:#E5C890:bold \
  --bind "$toggle" \
  --bind "$retag_bind" \
  --bind 'ctrl-y:execute-silent(printf %s {4} | wl-copy)' \
  --bind 'ctrl-e:execute(ln=$(grep -nF -- {3} {2} | head -1 | cut -d: -f1); nvim "+${ln:-1}" {2})' \
  --ellipsis='…' \
  --delimiter='\t' \
  --exact \
  --with-nth=1 \
  --id-nth=2,3,6,7

if [ "$no_match" -eq 1 ]; then
  set -- "$@" --color="header:#e78284:bold"
fi

# --- Display fzf ---
selected=$(fzf "$@" < "$LISTS/all") || exit 0
[ -z "$selected" ] && exit 0
