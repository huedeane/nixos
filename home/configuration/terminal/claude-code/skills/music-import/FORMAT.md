# Library format

The rules every album folder follows. The `music-import` command enforces them; the per-series values (album artist, genre, reference series, examples) are in `~/Music/LIBRARY-NOTES.md`.

The whole library is 320k MP3; convert any new FLAC rips with ffmpeg (`-c:a libmp3lame -b:a 320k`). Leftover rip files (cue, log, accurip, scans) go to `~/Music-extras/`, not the library.

## Folder naming

- `<Top>/<Series>/[CATNO] Album/`.
- The catalog number goes in square brackets, followed by a single space and the album name: no ` - ` after the bracket, no `(Year)`, `[MP3]` or `[FLAC]` suffix, no doubled spaces. Multi-disc catalog ranges use `~` (`[ABCD-10001~2]`).
- Albums without a catalog number use the plain album name.
- A series with a single album can be the album folder itself (`Instrumental/<Album>/`).
- Folder names drop characters that the album tag keeps, such as `:` and `∇` (album tag `Album: Subtitle` → folder `Album Subtitle`).

## File naming

- Single disc: `NN. Title.mp3` (`01. Title.mp3`).
- Multi-disc: `D-NN. Title.mp3` (`2-13. Title.mp3`). The disc number isn't padded.
- The filename number is padded like the track tag: to the width of the disc's track total, minimum 2 digits (`1-098. Title.mp3` has track tag `098/116`), so file managers sort track 100+ last.
- Albums with no official tracklist (unofficial collections) use plain `Title.mp3`, with no number prefix and an empty track tag. Some are to be left alone entirely; see `~/Music/LIBRARY-NOTES.md`.
- Title text comes from the title tag. Characters that can't go in file names, or that tools mangle, are substituted. These substitutions already exist in the library, so don't "fix" them:
  - `/` → ` - ` (`A / B` → `A - B`)
  - `:` → `-` or dropped (`A: B` → `A- B`, `Re:X` → `ReX`)
  - `"` → `''` (`A "B"` → `A ''B''`)
  - `?` dropped or → `_` (`Title?` → `Title`)
  - Some filenames differ from the tag in case or wording. Ask before renaming files to match tags.
- Per album folder: one `cover.jpg`. Bonus-content zips that come with an album stay zipped next to the tracks, because MPD indexes audio inside zips.

## Tags (ID3, mixed v2.3/v2.4)

| Field        | Frame         | Format                                                                                                                                                      |
| ------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| title        | TIT2          | Full title with original punctuation                                                                                                                        |
| artist       | TPE1          | Performer/vocalist/composer of the track. Multiple artists are joined with `, ` (`Artist A, Artist B`)                                                      |
| album        | TALB          | Album name **without** the catalog number, with full punctuation. Roman-numeral characters in the folder name (`Ⅲ`) may be tagged as digits (`3`)           |
| album artist | TPE2          | Circle, label or main composer, constant across a series. Names are romanized, not Japanese                                                                 |
| track        | TRCK          | `NN/TT`, both padded to the width of the total, minimum 2 digits (`01/08`, `01/10`, `098/116`). It counts within the disc. Empty for unofficial collections |
| disc         | TPOS          | `D/T`, always set (`1/1` for single disc)                                                                                                                   |
| date         | TDRC          | `YYYY-MM-DD` release date. Unofficial collections use the year only                                                                                         |
| genre        | TCON          | One of a small fixed set of genres; see `~/Music/LIBRARY-NOTES.md` for the allowed values and which series uses which. Don't invent new ones                |
| cover        | APIC          | Embedded front cover (type 3), the same image as `cover.jpg`                                                                                                |
| rating       | POPM:MusicBee | Written by `music-sync` from MPD stickers. Stars 1–5 map to 1/64/128/196/255. Don't hand-edit; MPD stickers are the source of truth                         |

Only the frames in the table above belong in the files. Remove any other frames left over from rips (TCOM, TPUB, WXXX, COMM, MusicBrainz/TXXX fields, TSSE, etc.) when retagging.
