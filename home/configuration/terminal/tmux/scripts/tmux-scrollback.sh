#!/usr/bin/env bash
# Open a tmux pane's whole history in nvim with its colours, rendered in a terminal buffer so it looks like the pane
pane="${1:?usage: tmux-scrollback.sh <pane-id>}"
file=/tmp/tmux-scrollback.txt

# -e keeps colours; trailing blank lines (empty screen below the prompt) are dropped
tmux capture-pane -e -J -S - -p -t "$pane" | sed -e :a -e '/^\(\x1b\[[0-9;]*m\)*\n*$/{$d;N;ba' -e '}' > "$file"

# Terminal buffer renders the escapes; no gutter so lines wrap exactly like the pane, jump to the end once printed; q or Esc closes it like the other popups
exec nvim \
  -c 'autocmd TermOpen * setlocal nonumber norelativenumber signcolumn=no nowrap' \
  -c 'autocmd TermClose * ++once call timer_start(50, {-> execute("normal! G")})' \
  -c "terminal cat $file" \
  -c 'nnoremap <buffer> q <cmd>qa!<cr>' \
  -c 'nnoremap <buffer> <Esc> <cmd>qa!<cr>'
