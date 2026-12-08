#!/bin/sh
set -eu
COPY=${CLIPVAULT_COPY:-"wl-copy"}
EDITOR_CMD=${EDITOR:-nvim}
PREVIEW='
    f=$(mktemp) || exit
    printf %s {} | clipvault get >"$f" 2>/dev/null
    # A copied file (e.g. a screen-gif.sh recording) is stored as a file:// link; preview the file itself
    t=$(head -n 1 "$f" | tr -d "\r")
    case $t in
        file://*) p=$(printf "%b" "$(printf %s "${t#file://}" | sed "s/%/\\\\x/g")") ;;
        /*) p=$t ;;
        *) p= ;;
    esac
    [ -n "$p" ] && [ -f "$p" ] && [ "$(sed -n "\$=" "$f")" -le 1 ] && f2=$p || f2=$f
    fzf-preview.sh "$f2"
    rm -f "$f"
'
# Clipboard text is untrusted (web pages, KDE Connect), so EDIT expands a leading ~ by hand
# instead of eval, which would run any $(...) in it. Keep comments out of these strings:
# fzf ends an execute(...) action at a ")" followed by "," or "+", so prose inside breaks the bind.
EDIT='
    t=$(printf %s {} | clipvault get 2>/dev/null) || exit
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
clipvault list | fzf \
  --no-sort \
  --border-label=" Clipboard History " \
  --delimiter="$TAB" \
  --with-nth=2.. \
  --header-label=' Help ' \
  --header='enter: copy   ctrl-e: edit   ctrl-d: delete   ctrl-x: clear all   esc: quit' \
  --preview-label=" Preview " \
  --preview="$PREVIEW" \
  --bind="esc:become(true)" \
  --bind="enter:execute-silent(printf %s {} | clipvault get | $COPY)+accept" \
  --bind="left-click:execute-silent(printf %s {} | clipvault get | $COPY)+accept" \
  --bind='ctrl-d:execute-silent(printf %s {} | clipvault delete)+reload(clipvault list)' \
  --bind="ctrl-e:execute($EDIT)" \
  --bind="ctrl-x:execute($CLEAR)"+reload'(clipvault list)'
