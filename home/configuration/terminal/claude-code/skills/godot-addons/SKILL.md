---
name: godot-addons
description: Install the user's own Godot editor addons (GodotXterm terminal with tmux/nvim as the Script tab, Selected Icons) into a Godot project and enable them. Use when the user asks to add/install/set up their Godot plugins or addons in a project, or runs /godot-addons. Arguments give the project path and optionally which addons.
argument-hint: "[project dir] [addon ...]"
---

# Install the Godot addons into a project

Arguments: `$ARGUMENTS`

The addons live in `~/.config/nixos/home/configuration/application/godot/addons/` (one folder per addon with a `plugin.cfg`); that copy is the source of truth.

- `godot_xterm`: patched GodotXterm. Its dock is the **Script** tab (after 3D) running tmux session `godot`; scripts and shaders open in nvim via `open-in-nvim.sh`, Godot's Script/Shader editors are closed, and files edited in nvim auto-reload. Only the Linux x86_64 libraries are included (the debug `.so` is patched, see `patches/`).
- `selected_icons`: tints the icons of selected rows in the editor's trees.

## Steps

1. Project dir: the first argument, else the current directory if it has `project.godot`, else ask. Any further arguments are addon names (default: all).
2. If the project already has `addons/<name>/`, say it will be replaced by the repo copy (Godot's `.import` files are kept) before running.
3. Run:
   ```sh
   ~/.config/nixos/home/configuration/application/godot/addons/install.sh <project dir> [addon ...]
   ```
   It copies each addon into `<project>/addons/` and adds it to `[editor_plugins] enabled=` in `project.godot`, keeping plugins already enabled.
4. If Godot has that project open, tell the user to restart it (it may also overwrite `project.godot` on save, so reopen rather than save first). Don't open Godot yourself.
5. Report which addons were installed and the enabled list the script printed.

## Changing an addon

Edit it in the repo folder, then re-run the install for each project that uses it. If the change was made inside a project instead, copy it back to the repo first (`rsync -a --exclude '*.import' <project>/addons/<name>/ <repo addons>/<name>/`, keeping the trimmed `lib/` and `godot-xterm.gdextension`).
