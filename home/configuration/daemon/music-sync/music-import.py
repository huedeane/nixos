"""Bring one album folder into the ~/Music library format.

The format is defined in the music-import Claude Code skill (FORMAT.md).

Dry run by default: prints the plan and any problems. --apply does it.

  music-import SRC --dest Instrumental/Series [--catno X] [--album X]
               [--album-artist X] [--genre X] [--date X] [--artist X]
               [--unofficial] [--single] [--apply]
  music-import --series Instrumental/Series   # album artist/genre/date in use
"""
import argparse
import contextlib
import fcntl
import os
import re
import shutil
import socket
import sqlite3
import subprocess
import sys
from collections import Counter, defaultdict

from mutagen.id3 import ID3, ID3NoHeaderError, APIC, TIT2, TALB, TCON, TDRC, TPE1, TPE2, TPOS, TRCK
from mutagen.mp3 import MP3

MUSIC = os.path.expanduser(os.environ.get("MUSIC_ROOT", "~/Music"))
EXTRAS = os.path.expanduser(os.environ.get("MUSIC_EXTRAS", "~/Music-extras"))
LOCK = os.path.expanduser("~/.local/state/music-sync/lock")
STICKERS = os.path.join(MUSIC, "sticker.sql")
GENRES = {"Touhou Vocal", "Original Soundtrack", "Arranged Soundtrack"}
KEEP = {"TIT2", "TPE1", "TALB", "TPE2", "TRCK", "TPOS", "TDRC", "TYER", "TDAT", "TCON", "APIC", "POPM"}
AUDIO_CONVERT = {".flac", ".wav", ".ape", ".wv", ".m4a", ".ogg", ".opus", ".tta"}
LOSSY = {".m4a", ".ogg", ".opus"}
IMAGES = {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
COVER_NAMES = ("cover", "folder", "front", "jacket")

problems = []


def problem(msg):
    problems.append(msg)


def file_title(title):
    t = title.replace("/", " - ").replace(":", "-").replace('"', "''").replace("?", "")
    t = re.sub(r'[\\*<>|]', "", t)
    t = re.sub(r"\s+", " ", t).strip().rstrip(".").strip()
    return t


def folder_name(name):
    n = name.replace("/", " - ")
    n = re.sub(r'[:∇?*"<>|\\]', "", n)
    return re.sub(r"\s+", " ", n).strip().rstrip(".").strip()


def num(s):
    m = re.match(r"\s*(\d+)", s or "")
    return int(m.group(1)) if m else None


def total(s):
    m = re.match(r"\s*\d+\s*/\s*(\d+)", s or "")
    return int(m.group(1)) if m else None


def disc_from_path(rel):
    for part in rel.split(os.sep)[:-1]:
        m = re.search(r"(?:cd|disc|disk|dvd)\s*[-_.]?\s*(\d+)", part, re.I)
        if m:
            return int(m.group(1))
    return None


def read_text(tags, key):
    f = tags.get(key)
    return str(f.text[0]).strip() if f and f.text else ""


# ---------------------------------------------------------------- series info
def series_info(series):
    root = os.path.join(MUSIC, series)
    if not os.path.isdir(root):
        print(f"{series}: no such folder (new series)")
        return
    seen = defaultdict(Counter)
    for dirpath, _, files in os.walk(root):
        for f in files:
            if not f.lower().endswith(".mp3"):
                continue
            try:
                t = ID3(os.path.join(dirpath, f))
            except Exception:
                continue
            album = os.path.relpath(dirpath, root)
            for key in ("TPE2", "TCON"):
                seen[album][(key, read_text(t, key))] += 1
            seen[album][("TDRC", read_text(t, "TDRC"))] += 1
    for album in sorted(seen):
        vals = seen[album]

        def pick(k):
            return ", ".join(sorted({v for (kk, v) in vals if kk == k})) or "-"
        print(f"{album}\n  album artist: {pick('TPE2')}\n  genre: {pick('TCON')}\n  date: {pick('TDRC')}")


# ---------------------------------------------------------------- planning
def plan(a):
    src = os.path.abspath(os.path.expanduser(a.src))
    if not os.path.isdir(src):
        sys.exit(f"not a folder: {src}")
    in_library = (src + os.sep).startswith(MUSIC + os.sep)

    audio, images, zips, extras = [], [], [], []
    for dirpath, dirs, files in os.walk(src):
        dirs[:] = [d for d in dirs if not d.startswith(".")]
        for f in files:
            p = os.path.join(dirpath, f)
            ext = os.path.splitext(f)[1].lower()
            if ext == ".mp3" or ext in AUDIO_CONVERT:
                audio.append(p)
            elif ext == ".zip":
                zips.append(p)
            elif ext in IMAGES:
                images.append(p)
            else:
                extras.append(p)
    if not audio:
        sys.exit("no audio files found")

    # Ratings check: an album already in the library with ratings must not be renamed here.
    if in_library and os.path.exists(STICKERS):
        rel = os.path.relpath(src, MUSIC)
        db = sqlite3.connect(f"file:{STICKERS}?mode=ro", uri=True)
        n = db.execute("select count(*) from sticker where uri like ? escape '\\'",
                       (rel.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "/%",)).fetchone()[0]
        if n:
            sys.exit(f"{rel} has {n} sticker rows (ratings/play counts). Renaming would orphan them; "
                     "follow the rename procedure in CLAUDE.md instead.")
        for pl in sorted(os.listdir(os.path.join(MUSIC, "Playlist"))):
            with open(os.path.join(MUSIC, "Playlist", pl), errors="replace") as f:
                if any(line.startswith(rel + "/") for line in f):
                    sys.exit(f"{rel} is used in Playlist/{pl}; follow the rename procedure in CLAUDE.md instead.")

    # Read every track's tags.
    tracks = []
    for p in sorted(audio):
        rel = os.path.relpath(p, src)
        ext = os.path.splitext(p)[1].lower()
        info = {"src": p, "rel": rel, "convert": ext != ".mp3"}
        if ext in LOSSY:
            problem(f"{rel}: lossy source ({ext}); converting it to MP3 loses quality, find a lossless or MP3 rip if possible")
        if ext == ".mp3":
            try:
                mp3 = MP3(p)
                if mp3.info.bitrate < 300000:
                    problem(f"{rel}: {mp3.info.bitrate // 1000}k MP3, library is 320k")
            except Exception as e:
                problem(f"{rel}: unreadable MP3 ({e})")
            try:
                t = ID3(p)
                keys = dict(title="TIT2", artist="TPE1", album="TALB", aa="TPE2",
                            trck="TRCK", tpos="TPOS", date="TDRC", genre="TCON")
                info.update({k: read_text(t, f) for k, f in keys.items()})
            except ID3NoHeaderError:
                pass
        else:
            out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format_tags",
                                  "-of", "default=nw=1", p], capture_output=True, text=True).stdout
            tg = {}
            for line in out.splitlines():
                k, _, v = line.partition("=")
                tg.setdefault(k.replace("TAG:", "").lower(), v.strip())
            tn = tg.get("track", "")
            if "/" not in tn and (tg.get("tracktotal") or tg.get("totaltracks")):
                tn = f"{tn}/{tg.get('tracktotal') or tg.get('totaltracks')}"
            dn = tg.get("disc", "")
            if "/" not in dn and (tg.get("disctotal") or tg.get("totaldiscs")):
                dn = f"{dn}/{tg.get('disctotal') or tg.get('totaldiscs')}"
            info.update(title=tg.get("title", ""), artist=tg.get("artist", ""), album=tg.get("album", ""),
                        aa=tg.get("album_artist") or tg.get("albumartist", ""), trck=tn, tpos=dn,
                        date=tg.get("date", ""), genre=tg.get("genre", ""))
        tracks.append(info)

    # Album-level values: arguments win, else the existing tags (must be consistent).
    def common(key, label):
        vals = Counter(t.get(key, "") for t in tracks)
        vals.pop("", None)
        if len(vals) > 1:
            problem(f"{label} differs between tracks: {dict(vals)}")
        return vals.most_common(1)[0][0] if vals else ""

    album = a.album or common("album", "album tag")
    aa = a.album_artist or common("aa", "album artist")
    genre = a.genre or common("genre", "genre")
    date = a.date or common("date", "date")
    if a.catno and album.startswith(f"[{a.catno}]"):
        album = album[len(a.catno) + 2:].strip()
    if not album:
        problem("no album name: pass --album")
    if not aa:
        problem("no album artist: pass --album-artist")
    if genre not in GENRES:
        problem(f"genre {genre!r} is not one of {sorted(GENRES)}: pass --genre")
    if a.unofficial:
        if not re.fullmatch(r"\d{4}", date or ""):
            problem(f"date {date!r}: unofficial collections use the year only (--date YYYY)")
    elif not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date or ""):
        problem(f"date {date!r} is not YYYY-MM-DD: pass --date")
    if re.search(r"[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]", aa or ""):
        problem(f"album artist {aa!r} looks non-romanized; album artist names are romanized")

    # Disc / track numbers.
    for t in tracks:
        t["disc"] = num(t.get("tpos")) or disc_from_path(t["rel"]) or 1
        t["track"] = num(t.get("trck"))
        if not t.get("title"):
            stem = os.path.splitext(os.path.basename(t["rel"]))[0]
            t["title"] = re.sub(r"^\s*(\d+[-.]\s*)?\d+\s*[-.)]?\s*", "", stem) or stem
            problem(f"{t['rel']}: no title tag, using {t['title']!r} from the filename (check it)")
        if not t.get("artist"):
            if a.artist:
                t["artist"] = a.artist
            else:
                problem(f"{t['rel']}: no artist tag (pass --artist for a single artist, or tag it)")
    if a.single:
        for t in tracks:
            t["disc"] = 1
    discs = sorted({t["disc"] for t in tracks})
    ndisc = max(discs)
    if discs != list(range(1, ndisc + 1)):
        problem(f"disc numbers {discs} have gaps")
    per_disc = defaultdict(list)
    for t in tracks:
        per_disc[t["disc"]].append(t)
    for d, ts in per_disc.items():
        if a.unofficial:
            continue
        nums = [t["track"] for t in ts]
        if None in nums:
            problem(f"disc {d}: some tracks have no track number")
            continue
        tagged_totals = {total(t.get("trck")) for t in ts} - {None}
        tot = max(tagged_totals) if tagged_totals else len(ts)
        if sorted(nums) != list(range(1, len(ts) + 1)):
            problem(f"disc {d}: track numbers {sorted(nums)} are not 1..{len(ts)} (missing or extra tracks?)")
        if tot != len(ts):
            problem(f"disc {d}: tags say {tot} tracks but {len(ts)} files present")
        tot = max(tot, len(ts))
        w = max(2, len(str(tot)))
        for t in ts:
            t["trck_new"] = f"{t['track']:0{w}d}/{tot:0{w}d}"

    # File names.
    names = Counter()
    for t in tracks:
        title = file_title(t["title"])
        # Same padding as the track tag (width of the disc's total) so 100+ sorts last
        tnum = t["trck_new"].split("/")[0] if "trck_new" in t else f"{t['track']:02d}" if t["track"] is not None else None
        if a.unofficial:
            name = f"{title}.mp3"
        elif t["track"] is None:
            name = f"?? {title}.mp3"
        elif ndisc > 1:
            name = f"{t['disc']}-{tnum}. {title}.mp3"
        else:
            name = f"{tnum}. {title}.mp3"
        t["name"] = name
        names[name.lower()] += 1
    for n, c in names.items():
        if c > 1:
            problem(f"{c} tracks would be named {n!r}")

    # Folder.
    if a.series_is_album:
        dest_dir = os.path.join(MUSIC, a.dest)
        fname = os.path.basename(dest_dir)
    else:
        fname = folder_name(f"[{a.catno}] {album}" if a.catno else album)
        dest_dir = os.path.join(MUSIC, a.dest, fname)
    rs, rd = os.path.realpath(src), os.path.realpath(dest_dir)
    if rs != rd and ((rd + os.sep).startswith(rs + os.sep) or (rs + os.sep).startswith(rd + os.sep)):
        sys.exit(f"source and destination are nested ({src} / {dest_dir}); move the source somewhere else first")
    if os.path.exists(dest_dir) and os.path.realpath(dest_dir) != os.path.realpath(src):
        problem(f"destination already exists: {os.path.relpath(dest_dir, MUSIC)}")

    # Cover.
    cover = None
    named = [p for p in images if os.path.splitext(os.path.basename(p))[0].lower() in COVER_NAMES]
    top = [p for p in named if os.path.dirname(p) == src]
    if top or named:
        cover = sorted(top or named, key=lambda p: (os.path.basename(p).lower() != "cover.jpg", -os.path.getsize(p)))[0]
    elif len([p for p in images if os.path.dirname(p) == src]) == 1:
        cover = [p for p in images if os.path.dirname(p) == src][0]
        problem(f"using {os.path.relpath(cover, src)} as the cover (only image in the folder; check it)")
    cover_from_tag = cover_from_file = None
    if not cover:
        for t in tracks:
            if t["convert"]:
                continue
            try:
                pics = ID3(t["src"]).getall("APIC")
            except Exception:
                continue
            front = [p for p in pics if p.type == 3] or pics
            if front:
                cover_from_tag = front[0]
                break
        if not cover_from_tag:
            for t in tracks:
                if t["convert"] and subprocess.run(
                        ["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=index",
                         "-of", "csv=p=0", t["src"]], capture_output=True, text=True).stdout.strip():
                    cover_from_file = t["src"]
                    break
        if not cover_from_tag and not cover_from_file:
            problem("no cover image found (none in folder or embedded); add cover.jpg")
    other_images = [p for p in images if p != cover]
    extras_all = extras + other_images

    return dict(src=src, tracks=tracks, album=album, aa=aa, genre=genre, date=date, ndisc=ndisc,
                dest_dir=dest_dir, folder=fname, cover=cover, cover_from_tag=cover_from_tag, cover_from_file=cover_from_file,
                zips=zips, extras=extras_all, unofficial=a.unofficial)


def show(p):
    print(f"Album folder : {os.path.relpath(p['dest_dir'], MUSIC)}")
    print(f"album        : {p['album']}")
    print(f"album artist : {p['aa']}")
    print(f"genre        : {p['genre']}")
    print(f"date         : {p['date']}")
    print(f"discs        : {p['ndisc']}")
    if p["cover"]:
        print(f"cover        : {os.path.relpath(p['cover'], p['src'])} -> cover.jpg (also embedded)")
    elif p["cover_from_tag"] or p["cover_from_file"]:
        print("cover        : embedded art -> cover.jpg")
    print("\nTracks:")
    for t in sorted(p["tracks"], key=lambda t: (t["disc"], t["track"] or 0, t["name"])):
        conv = " [convert to 320k MP3]" if t["convert"] else ""
        trck = t.get("trck_new", "")
        print(f"  {t['rel']}\n    -> {t['name']}  (track {trck or '-'}, disc {t['disc']}/{p['ndisc']}){conv}")
    if p["zips"]:
        print("\nZips kept next to the tracks:")
        for z in p["zips"]:
            print(f"  {os.path.relpath(z, p['src'])}")
    if p["extras"]:
        print(f"\nTo ~/Music-extras/{p['folder']}/:")
        for e in p["extras"]:
            print(f"  {os.path.relpath(e, p['src'])}")
    if problems:
        print("\nPROBLEMS (fix or pass options, then re-run):")
        for m in problems:
            print(f"  - {m}")
    else:
        print("\nNo problems found.")


# ---------------------------------------------------------------- apply
def cover_jpg(p, out):
    if p["cover"]:
        if p["cover"].lower().endswith((".jpg", ".jpeg")):
            shutil.copy2(p["cover"], out)
        else:
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", p["cover"], "-q:v", "2", out], check=True)
    elif p["cover_from_tag"]:
        pic = p["cover_from_tag"]
        if pic.mime == "image/jpeg":
            with open(out, "wb") as f:
                f.write(pic.data)
        else:
            tmp = out + ".src"
            with open(tmp, "wb") as f:
                f.write(pic.data)
            subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", tmp, "-q:v", "2", out], check=True)
            os.remove(tmp)
    elif p["cover_from_file"]:
        subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", p["cover_from_file"],
                        "-an", "-frames:v", "1", "-q:v", "2", out], check=True)


def apply(p):
    src, dest = p["src"], p["dest_dir"]
    stage = os.path.join(os.path.dirname(dest), f".import-{os.getpid()}")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    os.makedirs(stage)
    try:
        cover = os.path.join(stage, "cover.jpg")
        cover_jpg(p, cover)
        art = open(cover, "rb").read() if os.path.exists(cover) else None
        for t in p["tracks"]:
            out = os.path.join(stage, t["name"])
            if t["convert"]:
                subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", t["src"], "-map", "0:a",
                                "-c:a", "libmp3lame", "-b:a", "320k", "-id3v2_version", "4", out], check=True)
            else:
                shutil.copy2(t["src"], out)
            try:
                tags = ID3(out)
            except ID3NoHeaderError:
                tags = ID3()
            v23 = tags.version[:2] == (2, 3) and not t["convert"]
            for k in list(tags.keys()):
                if k.split(":")[0] not in KEEP:
                    del tags[k]
            tags.setall("TIT2", [TIT2(encoding=3, text=[t["title"]])])
            if t.get("artist"):
                tags.setall("TPE1", [TPE1(encoding=3, text=[t["artist"]])])
            tags.setall("TALB", [TALB(encoding=3, text=[p["album"]])])
            tags.setall("TPE2", [TPE2(encoding=3, text=[p["aa"]])])
            tags.setall("TCON", [TCON(encoding=3, text=[p["genre"]])])
            tags.setall("TDRC", [TDRC(encoding=3, text=[p["date"]])])
            tags.setall("TPOS", [TPOS(encoding=3, text=[f"{t['disc']}/{p['ndisc']}"])])
            if p["unofficial"] or "trck_new" not in t:
                tags.delall("TRCK")
            else:
                tags.setall("TRCK", [TRCK(encoding=3, text=[t["trck_new"]])])
            if art:
                tags.delall("APIC")
                tags.add(APIC(encoding=3, mime="image/jpeg", type=3, desc="", data=art))
            if v23:
                tags.update_to_v23()
                tags.save(out, v2_version=3)
            else:
                tags.save(out)
        for z in p["zips"]:
            shutil.copy2(z, os.path.join(stage, os.path.basename(z)))
        if p["extras"]:
            xdir = os.path.join(EXTRAS, p["folder"])
            for e in p["extras"]:
                d = os.path.join(xdir, os.path.relpath(e, src))
                os.makedirs(os.path.dirname(d), exist_ok=True)
                shutil.copy2(e, d)
        # Swap in: everything is built, so a failure above leaves the source untouched.
        in_library = (src + os.sep).startswith(MUSIC + os.sep)
        if os.path.realpath(dest) == os.path.realpath(src):
            shutil.rmtree(src)
        os.rename(stage, dest)
        if in_library and os.path.exists(src):
            shutil.rmtree(src)
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    print(f"Imported to {os.path.relpath(dest, MUSIC)}")
    if not (src + os.sep).startswith(MUSIC + os.sep):
        print(f"Source left in place: {src} (delete it once you've checked the import)")
    if "MUSIC_ROOT" in os.environ:
        return
    with contextlib.suppress(Exception):
        s = socket.socket(socket.AF_UNIX)
        s.connect(os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/run/user/%d" % os.getuid()), "mpd/socket"))
        s.recv(100)
        rel = os.path.relpath(dest, MUSIC).replace('"', '\\"')
        s.sendall(f'update "{rel}"\n'.encode())
        s.recv(100)
        s.close()
        print("MPD database update started")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src", nargs="?")
    ap.add_argument("--series", help="show album artist/genre/date used in an existing series folder")
    ap.add_argument("--dest", help="<Top>/<Series> under ~/Music, e.g. Instrumental/Ace Combat")
    ap.add_argument("--series-is-album", action="store_true", help="single-album series: --dest is the album folder")
    ap.add_argument("--catno")
    ap.add_argument("--album")
    ap.add_argument("--album-artist")
    ap.add_argument("--genre")
    ap.add_argument("--date")
    ap.add_argument("--artist", help="fill empty artist tags with this")
    ap.add_argument("--unofficial", action="store_true", help="no official tracklist: Title.mp3, empty track tag, year-only date")
    ap.add_argument("--single", action="store_true", help="force single disc (ignore disc tags/folders)")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--force", action="store_true", help="apply despite listed problems")
    a = ap.parse_args()
    if a.series:
        return series_info(a.series)
    if not a.src or not a.dest:
        ap.error("SRC and --dest are required")
    p = plan(a)
    show(p)
    if not a.apply:
        print("\nDry run. Re-run with --apply to do it.")
        return
    if problems and not a.force:
        sys.exit("\nNot applied: fix the problems above (or pass --force if they're acceptable).")
    os.makedirs(os.path.dirname(LOCK), exist_ok=True)
    with open(LOCK, "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        apply(p)


if __name__ == "__main__":
    main()
