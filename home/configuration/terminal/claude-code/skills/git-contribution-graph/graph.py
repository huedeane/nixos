# Print the GitHub contribution calendar as a markdown table: python3 -I graph.py [user] [weeks] [--target YYYY-MM-DD[:N] ...]
import re
import subprocess
import sys
import urllib.request
from datetime import date, timedelta

# --target marks a day new commits will land on, optionally with how many (e.g. 2026-12-04:3)
args, targets = [], {}
argv = iter(sys.argv[1:])
for a in argv:
    if a == "--target":
        d, _, n = next(argv).partition(":")
        targets[date.fromisoformat(d)] = int(n) if n else 0
    else:
        args.append(a)

user = args[0] if len(args) > 0 else "huedeane"
weeks = int(args[1]) if len(args) > 1 else 5

url = f"https://github.com/users/{user}/contributions"
html = urllib.request.urlopen(url, timeout=15).read().decode()

# Cell id -> date, then each tooltip gives that cell's count
cells = dict(
    (m[1], date.fromisoformat(m[0]))
    for m in re.findall(r'data-date="([\d-]+)" id="([^"]+)" data-level="\d"', html)
)
days = {d: 0 for d in cells.values()}
for cid, text in re.findall(r'for="([^"]+)"[^>]*>([^<]*)</tool-tip>', html):
    n = re.match(r"(\d+) contribution", text)
    if cid in cells and n:
        days[cells[cid]] = int(n[1])
if not days:
    sys.exit(f"no contribution data found for {user}")

# Local commits not pushed yet (in the repo the script runs from), by author day
pending = {}
try:
    out = subprocess.run(
        ["git", "log", "--branches", "--not", "--remotes", "--format=%ad", "--date=short"],
        capture_output=True, text=True, timeout=10,
    ).stdout
    for line in out.split():
        d = date.fromisoformat(line)
        pending[d] = pending.get(d, 0) + 1
except (OSError, ValueError, subprocess.SubprocessError):
    pass

# Weeks start on Sunday, like GitHub; the last row holds the newest day
last = max(days)
first = last - timedelta(days=(last.isoweekday() % 7) + 7 * (weeks - 1))


# Local today; GitHub's calendar runs on UTC so it can already show tomorrow
today = date.today()


def cell(d):
    if d in targets:
        n = targets[d]
        base = f"{d:%b} {d.day}: {days.get(d, 0)}"
        return f"📌 **{base} → +{n}**" if n else f"📌 **{base} ← commit here**"
    if d not in days:
        return ""
    p = pending.get(d, 0)
    if p and days[d] == 0:
        return f"🟨 {d:%b} {d.day}: +{p} pending"
    if p:
        return f"🟩 {d:%b} {d.day}: {days[d]} (+{p} pending)"
    if days[d] == 0 and d >= today:
        return f"⬜ {d:%b} {d.day}{' (today)' if d == today else ''}"
    if days[d] == 0:
        return f"🟥 ~~{d:%b} {d.day}~~ **empty**"
    return f"🟩 {d:%b} {d.day}: {days[d]}"


# Weekdays down the left, one column per week
cols = [[first + timedelta(days=7 * w + i) for i in range(7)] for w in range(weeks)]
head = [""] + [f"{w[0]:%b} {w[0].day} – {w[-1]:%b} {w[-1].day}" for w in cols]
names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
rows = [[f"**{names[i]}**"] + [cell(w[i]) for w in cols] for i in range(7)]

widths = [max(len(r[i]) for r in rows + [head]) for i in range(len(head))]
fmt = lambda r: "| " + " | ".join(c.ljust(w) for c, w in zip(r, widths)) + " |"
print(fmt(head))
print("|" + "|".join("-" * (w + 2) for w in widths) + "|")
for r in rows:
    print(fmt(r))

# Summary: total, days behind (empty days before today), longest streak in GitHub's year, busiest day
window = [d for d in days if first <= d <= last]
total = sum(days[d] for d in window)
behind = sorted(
    d for d in window if d < today and days[d] == 0 and d not in targets and d not in pending
)
streak, streak_end, run = 0, None, 0
for d in sorted(days):
    run = run + 1 if days[d] else 0
    if run > streak:
        streak, streak_end = run, d
span = ""
if streak:
    start = streak_end - timedelta(days=streak - 1)
    span = f" ({start:%b} {start.day} – {streak_end:%b} {streak_end.day})"
best = max(window, key=lambda d: days[d])
print(
    f"\n{total} contributions from {first:%b} {first.day} to {last:%b} {last.day} · "
    f"longest streak {streak} day{'' if streak == 1 else 's'}{span} · busiest {best:%b} {best.day} ({days[best]})"
)
shown = sorted(d for d in pending if first <= d <= last)
if shown:
    n = sum(pending[d] for d in shown)
    dates = ", ".join(f"{d:%b} {d.day}" for d in shown)
    print(f"\n**🟨 {n} commit{'' if n == 1 else 's'} pending push:** {dates}")
for d, n in sorted(targets.items()):
    what = f"{n} commit{'' if n == 1 else 's'}" if n else "Commits"
    print(f"\n**📌 {what} going on {d:%a} {d:%b} {d.day}** ({days.get(d, 0)} there already)")
if behind:
    dates = ", ".join(f"{d:%b} {d.day}" for d in behind)
    print(f"\n**🟥 {len(behind)} day{'' if len(behind) == 1 else 's'} behind:** {dates}")
else:
    print("\n**🟩 0 days behind**")
