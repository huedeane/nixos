#!/bin/sh
set -eu
COPY=${CLIPVAULT_COPY:-"wl-copy"}
EDITOR_CMD=${EDITOR:-nvim}
DB=${CLIPVAULT_DB:-"${XDG_DATA_HOME:-$HOME/.local/share}/clipvault.db"}
export SELF="$0" BAT_STYLE=plain

query() { sqlite3 -readonly -separator "$(printf '\t')" "$DB" "$1"; }

# Shared by the list and the preview line: sizes, and picture dimensions out of the first bytes
AWK_LIB='
  function human(b) {
    if (b < 1024) return b " B"
    if (b < 1048576) return int(b / 1024 + 0.5) " KB"
    return sprintf("%.1f MB", b / 1048576)
  }
  function image(hex) {
    if (hex ~ /^89504E47/) return "png"
    if (hex ~ /^FFD8FF/) return "jpeg"
    if (hex ~ /^474946/) return "gif"
    if (hex ~ /^52494646........57454250/) return "webp"
    return ""
  }
  function dimensions(hex) {
    if (hex ~ /^89504E47/) return strtonum("0x" substr(hex, 33, 8)) "×" strtonum("0x" substr(hex, 41, 8))
    if (hex ~ /^474946/) return strtonum("0x" substr(hex, 15, 2) substr(hex, 13, 2)) "×" strtonum("0x" substr(hex, 19, 2) substr(hex, 17, 2))
    return ""
  }
'
COLUMNS_SQL="id, last_updated, length(content), hex(substr(content, 1, 24)), instr(content, x'00') > 0,
  replace(replace(replace(cast(substr(content, 1, 800) as text), char(13), ''), char(10), char(31)), char(9), ' ')"

# --list: "id <tab> type <tab> entry", newest first
if [ "${1:-}" = --list ]; then
  # sqlite3 arrives with a rebuild; until then show clipvault's own list
  command -v sqlite3 >/dev/null || { clipvault list | sed "s/$(printf '\t')/&       $(printf '\t')/"; exit; }
  query "select $COLUMNS_SQL from clipboard order by last_updated desc, id desc" |
    awk -F'\t' -v home="$HOME" "$AWK_LIB"'
      function row(kind, text) { printf "%s\t%s%-7s%s\t%s\n", $1, dim, kind, off, text }
      BEGIN { dim = "\033[38;2;115;121;148m"; off = "\033[0m" }
      {
        type = image($4)
        if (type != "") { row("img", "binary data" dim " · " type off); next }
        if ($5) { row("data", "binary data"); next }
        text = $6
        sub(/\037+$/, "", text)
        single = index(text, "\037") == 0
        # Copied text is untrusted: no control characters (colour codes) reach the terminal
        gsub(/[[:cntrl:]]+/, " ", text)
        if (single && text ~ /^https?:\/\/[^ ]+$/) {
          sub(/^https?:\/\/(www\.)?/, "", text)
          cut = index(text, "?")
          row("url", cut ? substr(text, 1, cut - 1) dim substr(text, cut) off : text)
        } else if (single && text ~ /^(file:\/\/)?\/[^\/]+\/./) {
          sub(/^file:\/\//, "", text)
          gsub(/%20/, " ", text)
          if (index(text, home "/") == 1) text = "~" substr(text, length(home) + 1)
          match(text, /.*\//)
          row("file", dim substr(text, 1, RLENGTH) off substr(text, RLENGTH + 1))
        } else {
          sub(/^ +/, "", text)
          row("text", length(text) > 300 ? substr(text, 1, 299) "…" : text)
        }
      }
    '
  exit
fi

# --preview <id>: the entry itself, with a line about it above
if [ "${1:-}" = --preview ]; then
  case ${2:-} in ''|*[!0-9]*) exit ;; esac
  f=$(mktemp) || exit
  trap 'rm -f "$f"' EXIT
  printf %s "$2" | clipvault get >"$f" 2>/dev/null
  # A copied file (e.g. a screen-gif.sh recording) is stored as a file:// link; preview the file itself
  t=$(head -n 1 "$f" | tr -d '\0\r')
  case $t in
    file://*) p=$(printf '%b' "$(printf %s "${t#file://}" | sed 's/%/\\x/g')") ;;
    /*) p=$t ;;
    *) p= ;;
  esac
  show=$f
  [ -n "$p" ] && [ -f "$p" ] && [ "$(sed -n '$=' "$f")" -le 1 ] && show=$p
  if command -v sqlite3 >/dev/null; then
    query "select $COLUMNS_SQL from clipboard where id = $2" |
      awk -F'\t' -v now="$(date +%s)" -v chars="$(wc -m <"$f")" -v kind="${3:-text}" -v width="${FZF_PREVIEW_COLUMNS:-0}" "$AWK_LIB"'
        function max(a, b) { return a > b ? a : b }
        function ago(s) {
          if (s < 60) return "just now"
          if (s < 3600) return int(s / 60) " min ago"
          if (s < 86400) return int(s / 3600) " h ago"
          if (s < 172800) return "yesterday"
          return int(s / 86400) " days ago"
        }
        {
          gray = "\033[38;2;148;156;187m"; dot = "  \033[38;2;115;121;148m·  " gray; type = image($4); size = dimensions($4)
          gsub(/ /, "", kind)
          line = (type == "" ? kind : type " image") (size == "" ? "" : dot size)
          line = line dot (type == "" && !$5 ? chars " chars" : human($3)) dot "copied " ago(now - $2) "\033[0m"
          plain = line
          gsub(/\033\[[0-9;]*m/, "", plain)
          printf "%*s%s\n", max(0, int((width - length(plain)) / 2)), "", line
        }
      '
    printf '\n'
  fi
  # Leaves room for the line above, as pictures fill the height they get
  FZF_PREVIEW_LINES=$((${FZF_PREVIEW_LINES:-24} - 2)) fzf-preview.sh "$show"
  exit
fi

# --copy <id>: back to the clipboard, with links to existing files as files so apps attach them instead of pasting the path
if [ "${1:-}" = --copy ]; then
  f=$(mktemp) || exit
  trap 'rm -f "$f"' EXIT
  printf %s "${2:-}" | clipvault get >"$f" 2>/dev/null || exit
  files=$(tr -d '\0\r' <"$f" | {
    n=0
    while IFS= read -r l || [ -n "$l" ]; do
      case $l in
        '') continue ;;
        file:///*) [ -e "$(printf '%b' "$(printf %s "${l#file://}" | sed 's/\\/\\\\/g; s/%/\\x/g')")" ] || { n=0; break; } ;;
        *) n=0; break ;;
      esac
      n=$((n + 1))
    done
    echo "$n"
  })
  if [ "$files" -gt 0 ] && [ "$COPY" = wl-copy ]; then
    wl-copy --type text/uri-list <"$f"
  else
    $COPY <"$f"
  fi
  exit
fi

# Clipboard text is untrusted (web pages, KDE Connect), so EDIT expands a leading ~ by hand
# instead of eval, which would run any $(...) in it. Keep comments out of these strings:
# fzf ends an execute(...) action at a ")" followed by "," or "+", so prose inside breaks the bind.
EDIT='
    t=$(printf %s {1} | clipvault get 2>/dev/null) || exit
    case $t in
        "~/"*) p=$HOME/${t#"~/"} ;;
        /*|./*) p=$t ;;
        *) p= ;;
    esac
    [ -n "$p" ] && [ -f "$p" ] && exec '"$EDITOR_CMD"' "$p"
    f=$(mktemp) || exit
    printf %s "$t" >"$f"
    '"$EDITOR_CMD"' "$f"
    rm -f "$f"
'
TAB=$(printf '\t')
CLEAR='
    printf "Clear clipboard history? [y/N] " > /dev/tty
    read -r ans < /dev/tty
    case "$ans" in
        [Yy]*) clipvault list | while IFS= read -r l; do
                   printf %s "$l" | clipvault delete
               done ;;
    esac
'
key=$(printf '\033[1;38;2;186;187;241m')
txt=$(printf '\033[0;38;2;148;156;187m')
hints="${key}⏎${txt} copy · ${key}ctrl-e${txt} edit · ${key}ctrl-d${txt} delete · ${key}ctrl-x${txt} clear all · ${key}esc${txt} close"
# Outside tmux it's a Hyprland window, which already has a border: only keep the title line
border=top
[ -n "${TMUX:-}" ] && border=rounded
# fzf's own hint line stops at the preview, so this draws one across both in the padding at the bottom
export HINTS="$hints" BORDER="$border"
export DRAW_HINTS='
  size=$(stty size </dev/tty) row=${size% *} col=1 width=${size#* }
  [ "$BORDER" = rounded ] && row=$((row - 1)) col=3 width=$((width - 4))
  line=$(printf "%${width}s" "" | sed "s/ /─/g")
  printf "\0337\033[%d;%dH\033[0;38;2;81;87;109m%s\033[%d;%dH%s\033[0m\0338" $((row - 1)) "$col" "$line" "$row" $((col + 3)) "$HINTS" >/dev/tty
'
# fzf can repaint over it just after opening or resizing, so draw it a few more times while fzf is running
export KEEP_HINTS='
  eval "$DRAW_HINTS"
  (for t in 0.1 0.2 0.5; do sleep $t; kill -0 $PPID && eval "$DRAW_HINTS"; done) </dev/null >/dev/null 2>&1 &
'

sh "$SELF" --list | fzf \
  --ansi \
  --no-sort \
  --layout=default \
  --border="$border" --border-label=" Clipboard History " \
  --delimiter="$TAB" \
  --with-nth=2.. \
  --nth=2 \
  --tabstop=1 \
  --ellipsis='…' \
  --footer="Type    Content" --footer-border=inline --color=footer:#E5C890:bold \
  --padding=0,0,2,0 \
  --bind='load,resize:execute-silent(eval "$KEEP_HINTS")' \
  --preview='sh "$SELF" --preview {1} {2}' \
  --preview-window='right,50%,wrap,<60(up,55%,wrap)' \
  --bind='focus:transform-preview-label:case {2} in img*) echo " Preview · Image " ;; file*) echo " Preview · File " ;; *) echo " Preview · Text " ;; esac' \
  --bind='focus:+execute-silent(eval "$DRAW_HINTS")' \
  --bind="esc:become(true)" \
  --bind='enter:execute-silent(sh "$SELF" --copy {1})+accept' \
  --bind='left-click:execute-silent(sh "$SELF" --copy {1})+accept' \
  --bind='ctrl-d:execute-silent(printf %s {1} | clipvault delete)+reload(sh "$SELF" --list)' \
  --bind="ctrl-e:execute($EDIT)+execute-silent(eval \"\$DRAW_HINTS\")" \
  --bind="ctrl-x:execute($CLEAR)"+reload'(sh "$SELF" --list)+execute-silent(eval "$DRAW_HINTS")'
