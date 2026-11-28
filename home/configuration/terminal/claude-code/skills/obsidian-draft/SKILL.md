---
name: obsidian-draft
description: Workflow for editing the user's prose in any Obsidian vault (e.g. ~/Documents/github/obsidian-vault). Use when pulling up, revising, or proposing wording for any note section. Covers one-by-one edit previews, the sentence table format, "pull up", "give list", and converting "->" notes.
---

# Working on Obsidian notes

These vaults hold the user's own writing. Every change to their prose gets previewed and approved before it's applied.

## Core rules

- Show the exact before/after wording of each edit and wait for approval. Go **one edit at a time**, never in a batch.
- Approving a plan does **not** mean the user approved the wording.
- If the user asks for a wording change, show the revised proposal again. Don't apply it yet.
- Apply only after explicit approval, then move to the next edit.
- When the user names a note, work in that note. Don't touch its parent.

## Edit proposal table

Show the file → section, then a table with one row per sentence:

| # | Status  | Current             | Proposed        |
|---|---------|---------------------|-----------------|
| 1 | —       | Unchanged sentence. |                 |
| 2 | EDIT    | Old wording.        | New wording.    |
| 3 | NEW     |                     | Added sentence. |
| 4 | REMOVED | Cut sentence.       |                 |

Status values: `—`, `NEW`, `EDIT`, `REMOVED`, `MOVED`.

Below the table, show **Full proposed paragraph:** followed by the paragraph as it will read in the note. Then stop and wait.

### Stacked layout (long sentences)

When long sentences fill both Current and Proposed, the terminal drops the grid. Use columns `# | Status | Version | Text` instead:

| # | Status | Version  | Text         |
|---|--------|----------|--------------|
| 2 | EDIT   | Current  | Old wording. |
|   |        | Proposed | New wording. |

- List only the edited sentences and note "Sentences X–Y are unchanged."
- If the user asks for the full table, include each unchanged sentence as a single `Current` row with Status `—`.
- Never add a `Proposed` row that just repeats the current text.

### Numbering

- Numbering restarts at 1 in each section (Overview, Expanded, etc.). Never continue numbering from a previous section.
- When sentences are reordered, renumber every row in its new order. Use `MOVED` for existing sentences that only changed position.

## Trigger phrases

- **"Pull up"**: only show it. Don't draft wording. Show file → section, then the table with every Status set to `—`, Current filled in, and Proposed blank. Below it, show "**Full proposed paragraph** (unchanged for now):" with the current paragraph as a blockquote. Then wait.
- **"Give list"**: reply with a numbered list of several alternative wordings for the part under discussion (no table), then wait for the user to pick.
- **"Another" / "different"** (without "list"): give one new proposal in the usual table.

## `->` notes

Lines starting with `->` are the user's rough notes. When working on a section with `->` lines in or near it, turn them into proper sentences as part of the proposal and show the `->` lines as `REMOVED` rows. These still go through the preview-and-approve process.

## Exception: structural fixes

One-by-one previews are for the user's prose. Just do mechanical or structural fixes without asking, such as adding a missing `### Overview` so a `[!Custom-MD-Header]` embed renders.
