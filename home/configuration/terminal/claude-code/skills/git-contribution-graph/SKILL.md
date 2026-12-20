---
name: git-contribution-graph
description: Show the user's GitHub contribution graph (commit history) for the last month as a markdown table with dates and per-day counts. Use when the user asks to see their commit graph, contribution graph, contribution history, streak, or runs /git-contribution-graph. Arguments can give a number of weeks or a GitHub username.
argument-hint: "[weeks, e.g. 8] [username]"
---

# Show the contribution graph

Arguments: `$ARGUMENTS`

1. Run the bundled script (default user `huedeane`, default 5 weeks ≈ the last month). Pass the username first, then the weeks if the arguments give them:
   ```sh
   python3 -I ~/.claude/skills/git-contribution-graph/graph.py [username] [weeks]
   ```
   It reads the public `https://github.com/users/<user>/contributions` page (GitHub's days are UTC), so it includes private contributions only if the user shows them on their profile.
2. Paste the script's output **verbatim as markdown** (not in a code block, so the table renders; tool output isn't shown to the user on its own). Don't reformat it.
3. Below it, add at most one short line of notes only if something stands out (e.g. a run of empty days). No other commentary.

If the script fails (no network, GitHub changed its markup), say so with the error and stop. Don't fake the table from `git log`.

Table key: weekdays down the left (Sunday first, as on GitHub), one column per week; each cell is `🟩 <date>: <contributions>`, `🟥 ~~<date>~~ **empty**` = none (counted in "days behind"), `🟨 <date>: +<N> pending` = no contributions on GitHub yet but N local commits not pushed (from the repo the script runs in; `🟩 … (+N pending)` when GitHub already has some; pending days aren't counted as behind), `⬜ <date>` = today or later with nothing yet, blank = not yet in GitHub's calendar, `📌 **<date>: <contributions> → +<N>**` = a day passed with `--target <YYYY-MM-DD>[:N]` (used by git-commit-preview to mark where new commits go).
