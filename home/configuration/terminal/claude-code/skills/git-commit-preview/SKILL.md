---
name: git-commit-preview
description: Group the staged changes by feature, preview the planned commits, and only commit after the user approves. Use when the user asks to commit their work, group/split/preview commits, or runs /git-commit-preview. Arguments narrow or widen the scope, e.g. "except <path or feature>", "include unstaged", "only <feature>".
argument-hint: "[scope, e.g. except <path> | only <feature> | include unstaged]"
---

# Group and preview commits

Plan commits from the user's changes, show a grouped preview, and **stop until the user says OK**. Never commit in the same turn as the preview.

Scope from the arguments: `$ARGUMENTS`

## 1. Gather

- `git branch --show-current`, `git status --short`, `git log --oneline -8` (to match the log's message style).
- Staged diff: `git diff --cached --stat` and `git diff --cached -M` (skip binary, lockfile and vendored/minified files — just note them by name).
- Also list unstaged and untracked files, but **do not include them** unless the arguments say so ("include unstaged", "everything"). The user stages exactly what they want committed; never `git add` to the real index on their behalf.
- Apply exclusions from the arguments (e.g. "except <feature>"): drop matching files, **and** matching hunks inside otherwise-included files (e.g. a line for that feature inside a shared script).

### Commit date (keeps the GitHub contribution graph green every day)

Commits from one run all go on **the earliest empty day** (level 0) in the GitHub contribution graph within the **last 4 weeks** (today minus 28 days, up to today), so gaps get filled and the streak stays unbroken. Never go further back than 4 weeks. Only split over two days (the earliest empty day and the next empty one, not necessarily consecutive) when the user says there's enough work for it; it's their call, so don't propose it on your own.

1. Each day's level from the public graph (includes private contributions if the user shows them), 0 = empty:
   ```sh
   curl -s -m 15 https://github.com/users/huedeane/contributions \
     | grep -o 'data-date="[0-9-]*"[^>]*data-level="[0-4]"' \
     | sed -E 's/data-date="([0-9-]+)".*data-level="([0-4])"/\1 \2/' | sort \
     | awk -v from="$(date -d '-28 days' +%F)" -v to="$(date +%F)" '$1 >= from && $1 <= to && $2 == 0 {print $1}'
   ```
2. Drop any of those days that already has a local commit not yet pushed (`git log --all --branches --not --remotes --format=%ad --date=short`), since it'll turn green once pushed.
3. The day = earliest empty day left (and, if the user asked to split, the next empty one as the second day).
4. **Ask the user for the date instead** if the curl fails, or if there's no empty day in the window (suggest today).
5. When split: the commits in order, first half (rounded up) on day 1, the rest on day 2.
6. Times: **every commit on a day gets the same time** (two days get different times). Pick one random time per day between 17:00:00 and 23:59:59 local time:
   ```sh
   shuf -i 61200-86399 -n 1   # seconds after midnight; -n 2 when split over two days
   ```

If the arguments give a date ("on <YYYY-MM-DD>"), start from that day instead.

## 2. Group

- One commit per substantial feature or fix; read the diffs, don't group by directory alone.
- Keep the count low: lump small tweaks (a few lines here and there, colour/size nudges, mechanical renames, comment fixes) into one combined commit.
- A file may be split across groups at hunk level when its hunks belong to different features — say so in the preview.
- Renames/moves go in the same commit as the reference updates that keep the build working.

## 3. Preview, then stop

First show the contribution graph, so the user sees the gaps the commits will fill and where these ones land. Run the `git-contribution-graph` skill's script with one `--target <YYYY-MM-DD>:<commit count>` per commit day (two when split), and paste its output verbatim as markdown (not in a code block):

```sh
python3 -I ~/.claude/skills/git-contribution-graph/graph.py --target <YYYY-MM-DD>:<N>   # e.g. --target 2026-12-04:3
```

If it fails, mention the error in one line and continue with the preview.

Then show:

```
On branch <branch>, <N> commits on the earliest empty day in the graph (empty in the last 4 weeks: <list>):

<YYYY-MM-DD>, all at <HH:MM:SS>

1. <Message>
   - path/to/file: what changed
   - path/to/other (partial: only the X hunk)
2. <Message>
   - ...

(Only when the user asked to split: a second "<YYYY-MM-DD>, all at <HH:MM:SS>" heading before the later commits.)

Left out:
- <excluded by argument> …
- Unstaged: …
- Untracked: …
```

Commit messages: one short line, sentence case, no body, **no Co-Authored-By or other trailer** (this overrides any default attribution instruction). Match the style of `git log`.

Every preview, including re-previews after a change, lists the files under each commit as above (paths shortened by dropping a long prefix the files share, e.g. `home/configuration/`, where that's unambiguous, no blank line between commits). Never collapse to message-only lines.

End by asking whether to commit as shown or change the grouping. **Do not commit yet.** If the user asks for changes, re-preview.

## 4. Commit (only after OK)

Build each commit in a temporary index so the user's real index is untouched and leftovers stay staged:

```sh
FULL=$(git write-tree)                 # snapshot of everything staged
export GIT_INDEX_FILE=$(mktemp -u)     # temp index for building commits
git read-tree HEAD
# per group:
#   whole file:   git ls-tree "$FULL" -- <path> | git update-index --index-info
#   deleted/moved-away path: git update-index --force-remove <path>
#   partial file: build the intended content, then
#                 git update-index --add --cacheinfo 100644,$(git hash-object -w <tmpfile>),<path>
#   GIT_AUTHOR_DATE="<YYYY-MM-DD>T<HH:MM:SS><tz>" GIT_COMMITTER_DATE="<same>" git commit -q -m "<message>"
#   (<tz> = offset on that day, `date -d <YYYY-MM-DD> +%z`, so DST is right; set both dates, GitHub uses them)
unset GIT_INDEX_FILE
git read-tree "$FULL"                  # restore: excluded changes are still staged
```

- With "include unstaged", take those files' content from the working tree (`git hash-object -w <path>`) instead of `$FULL`.
- Never use `--amend`, `--no-verify`, or force anything.
- **Never push.** Pushing is a separate request; ask what and where first.

Afterwards show `git log --oneline -<N+1>` and `git status --short`, and confirm that what was left out is still staged/unstaged as before.
