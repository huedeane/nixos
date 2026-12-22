#!/usr/bin/env sh
set -eu

COMMAND_FILE="$HOME/.config/nixos/home/configuration/terminal/fzf/data/commands/linux.json"
export COMMAND_FILE

build() {
  jq -r '
    .[]
    | [ (.command // ""),
        (.description // ""),
        ((.tags // []) | join(", ")) ]
    | @tsv
  ' "$COMMAND_FILE"
}

display() {
  build | awk -F'\t' -v cap=50 '
    function trunc(s) {
      return (length(s) > cap) ? substr(s, 1, cap - 1) "…" : s
    }
    BEGIN {
      wd = length("description"); wc = length("command")
      key = "\033[1;38;2;186;187;241m"; tag = "\033[38;2;148;156;187m"; off = "\033[0m"
    }
    {
      n++
      full[n]=$1; desc[n]=$2; tags[n]=$3
      disp[n]=trunc($1)
      if (length(disp[n]) > wc) wc = length(disp[n])
      if (length($2)     > wd) wd = length($2)
    }
    END {
      printf "%-*s  %-*s  %s\n", wd, "Description", wc, "Command", "Tags"
      for (i = 1; i <= n; i++) {
        printf "%-*s  %s%-*s%s  %s%s%s\t%s\n", wd, desc[i], key, wc, disp[i], off, tag, tags[i], off, full[i]
      }
    }
  '
}

COPY_CMD=$(
  if   command -v wl-copy >/dev/null 2>&1; then echo 'wl-copy'
  else echo ''
  fi
)
export COPY_CMD

# --- Key hints (a header below the prompt, as this layout puts fzf's own footer at the top) ---
key=$(printf '\033[1;38;2;186;187;241m')
txt=$(printf '\033[0;38;2;148;156;187m')
hints="${key}⏎${txt} execute · ${key}ctrl-c${txt} copy · ${key}ctrl-e${txt} edit list · ${key}esc${txt} close"

# Outside tmux it's a Hyprland window, which already has a border: only keep the title line
border=top
[ -n "${TMUX:-}" ] && border=rounded

selected=$(display | FZF_ITEMS=Commands fzf \
  --ansi \
  --layout=reverse-list \
  --border-label=' Commands ' \
  --border="$border" \
  --color=header:#E5C890:bold \
  --header-lines=1 --header-lines-border=inline \
  --header="$hints" --header-first --header-border=top --header-label='' \
  --ellipsis='…' \
  --bind 'ctrl-c:execute-silent([ -n "$COPY_CMD" ] && printf %s {2} | $COPY_CMD)+abort' \
  --bind 'ctrl-e:execute(ln=$(grep -nF -- {2} "$COMMAND_FILE" | head -1 | cut -d: -f1); nvim "+${ln:-1}" "$COMMAND_FILE")' \
  --delimiter='\t' \
  --exact \
  --with-nth=1) || exit 0

[ -z "$selected" ] && exit 0
cmd=${selected#*	}

# From the tmux popup (prefix + c): run it in the pane it was opened over
if [ -n "${1:-}" ]; then
  pane=$1
  # Another program (claude, nvim) is running there: use a new tab in the same folder instead
  if [ "$(detect-foreground.sh "$(tmux display-message -p -t "$pane" '#{pane_tty}')")" != bash ]; then
    pane=$(tmux new-window -P -F '#{pane_id}' -t "$(tmux display-message -p -t "$pane" '#{session_id}'):" \
      -c "$(tmux display-message -p -t "$pane" '#{pane_current_path}')")
    # Wait up to 3 seconds for the prompt, so the command isn't shown twice
    i=0
    while [ $i -lt 30 ] && [ -z "$(tmux capture-pane -p -t "$pane" | tr -d '[:space:]')" ]; do
      sleep 0.1
      i=$((i + 1))
    done
  else
    # Clear anything half-typed there, so it isn't run along with the command (Ctrl+Y brings it back)
    tmux send-keys -t "$pane" C-e C-u
  fi
  tmux set-buffer -- "$cmd"
  tmux paste-buffer -t "$pane"
  tmux send-keys -t "$pane" Enter
else
  exec bash -c "$cmd"
fi
