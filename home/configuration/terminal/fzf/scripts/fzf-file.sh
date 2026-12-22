#!/usr/bin/env bash
# File search with a preview; Enter jumps to the file when opened from yazi, otherwise prints its path
key=$'\e[1;38;2;186;187;241m' dim=$'\e[38;2;115;121;148m' txt=$'\e[0;38;2;148;156;187m' off=$'\e[0m'

# fzf-file.sh --type <path>: the File Type line, links as "symlink → target" with the target's folder dimmed
if [ "${1:-}" = --type ]; then
  [ -n "$2" ] || { echo "No file selected"; exit; }
  if [ -L "$2" ]; then
    target=$(readlink -- "$2") name=${target##*/}
    printf '%s\n' "${key}symlink${off} ${dim}→ ${target%"$name"}${off}$name"
  else
    # Cut at the end here, as --keep-right would cut the start; the preview only takes room when it's on the side
    type=$(file --brief -- "$2") width=$((FZF_COLUMNS - 8))
    [ "${FZF_PREVIEW_LEFT:-0}" -gt 9 ] && width=$((FZF_PREVIEW_LEFT - 9))
    [ "${#type}" -gt "$width" ] && type="${type:0:width-1}…"
    printf '%s\n' "$type"
  fi
  exit
fi

export SELF="$0" BAT_STYLE=plain
hints="${key}⏎${txt} open · ${key}ctrl-c${txt} copy path · ${key}ctrl-/${txt} toggle preview · ${key}esc${txt} close"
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

# fzf's own file walker, with the folder part dimmed before the list is shown
picked=$(FZF_DEFAULT_OPTS_FILE='' FZF_DEFAULT_OPTS='' fzf +s --filter='' </dev/tty |
  sed "s|^.*/|$dim&$off|" |
  fzf \
    --ansi \
    --scheme=path \
    --hscroll --keep-right \
    --layout=default \
    --border="$border" --border-label=' Search · Files ' \
    --preview 'fzf-preview.sh {}' \
    --bind 'focus:transform-preview-label([ -n {} ] && printf " Preview · %s " "$(basename -- {})")+transform-header(bash "$SELF" --type {})+execute-silent(eval "$DRAW_HINTS")' \
    --header-label=' File Type ' --header-border=rounded \
    --padding=0,0,2,0 \
    --bind='load,resize:execute-silent(eval "$KEEP_HINTS")' \
    --bind 'ctrl-c:execute-silent(realpath -s -- {} | tr -d "\n" | wl-copy)' \
    --bind 'ctrl-/:toggle-preview+execute-silent(eval "$DRAW_HINTS")' \
    "$@") || exit 0

if [ -n "${YAZI_ID:-}" ]; then
  ya emit reveal "$(realpath -s -- "$picked")"
else
  printf '%s\n' "$picked"
fi
