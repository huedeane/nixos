---
name: music-import
description: Import a new album folder into the MP3 library (~/Music) in the library format - convert FLAC to 320k MP3, tag, rename files, set cover, move rip leftovers to ~/Music-extras and file it under <Top>/<Series>/. Use when the user adds new music, says "import", "add this album", or asks to make a folder match the library format.
argument-hint: <album folder> [series]
---

# Import an album

Turns one album folder into the format in `FORMAT.md` (read it first) and files it in the library. A script does the mechanical work; you decide the album-level values it can't know.

The script is the `music-import` command (installed by the nix config, `home/configuration/daemon/music-sync/`). It is a dry run unless given `--apply`.

## Steps

1. **Read the folder.** Run a dry run with only the source and a guessed destination to see what the tags already say:
   ```
   music-import "<src>" --dest "<Top>/<Series>"
   ```
   `<Top>` is `Vocal` or `Instrumental`. The source can be anywhere (e.g. `~/Downloads/...`) or already inside `~/Music`.

2. **Decide the album-level values.** Use the existing tags, folder name, rip log/cue, and `~/Music/LIBRARY-NOTES.md`:
   - **Series**: an existing folder under `<Top>/` if the album belongs to one (`ls ~/Music/<Top>`); otherwise a new one. A series with only this album can be the album folder itself (`--series-is-album`, with `--dest <Top>/<Album>`).
   - **Album artist and genre**: if the series exists, run `music-import --series "<Top>/<Series>"` and reuse its values. For a new series, pick per `FORMAT.md` (romanized circle/label/main composer; genre from the three allowed values) and confirm with the user.
   - **Catalog number** (`--catno`): from the folder name, cue/log (`CATALOG`), tags or scans. Multi-disc ranges use `~` (`ABCD-10001~2`). Leave it out if the album has none.
   - **Album** (`--album`): full punctuation, no catalog number.
   - **Date** (`--date`): `YYYY-MM-DD` release date. If the tags only have a year, look it up or ask the user. Unofficial collections (`--unofficial`) use the year only.
   - **Artist** (`--artist`): only to fill tracks with no artist tag when one artist covers them all.

   Ask the user about anything you had to guess (series, album artist, genre for a new series, catalog number, date). Don't ask about values the tags and series already settle.

3. **Dry run with the values** and read the report:
   ```
   music-import "<src>" --dest "<Top>/<Series>" --catno "..." --album "..." --album-artist "..." --genre "..." --date "..."
   ```
   Fix what's under PROBLEMS. Missing tracks, track-count mismatches, lossy sources, low-bitrate MP3s and a missing cover need the user's call. Titles taken from filenames need checking. Retag individual tracks (title/artist) with mutagen before re-running if needed.

4. **Check the track numbers in the file names.** They are padded to the width of the disc's track total, like the track tag: a disc with 100+ tracks gets `001.` … `099.`, `100.` (`1-001.` when multi-disc), so file managers like yazi sort track 100 last instead of after `10.`. Discs under 100 tracks keep `01.`. The script does this; confirm the dry run's names follow it. Use the same padding when renaming or replacing an album by hand (e.g. one with ratings, see Limits).

5. **Show the user the plan**: the destination folder, album-level tags, a few example file names (including the first and last track), what goes to `~/Music-extras`, and any accepted problems. Wait for their OK.

6. **Apply**: the same command with `--apply` (add `--force` only for problems the user accepted). The script holds the music-sync lock, builds the album in a staging folder, then moves it into place, and asks MPD to rescan it. A source outside `~/Music` is left in place; tell the user they can delete it.

7. **Afterwards**:
   - If this is a new series, or a new album artist/genre for one, add it to `~/Music/LIBRARY-NOTES.md`.
   - Report the result: destination, track count, anything left for the user (e.g. cover to find, source to delete).

## Limits

- The script refuses a folder inside `~/Music` that already has ratings or playlist entries, because renaming it would orphan them. For those, follow "Renaming or moving files" in `~/Music/CLAUDE.md` instead.
- It doesn't split single-file rips (one FLAC + cue). Split them first (e.g. `shnsplit`/`ffmpeg` with the cue times), then import.
- MP3s inside zips are left as they are.
