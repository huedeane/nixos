# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

This is a personal NixOS flake configuration (flake.nix) managing three real hosts (`desktop`, `laptop`, `wsl2`) plus a standalone home-manager profile (`wsl1`), all for user `huedeane` (or `nixos`/`nix` on WSL). It uses `home-manager` as a flake input (not a channel), `sops-nix` for secrets, and Hyprland (built from the upstream flake input, not nixpkgs) as the desktop compositor.

## Commands

There is no separate build/test tooling — everything is driven through `nixos-rebuild` against this flake, wrapped by scripts in `scripts/` (installed into `~/.local/bin` by home-manager, see `home/configuration/compositor/hyprland/hyprland.nix`).

- Rebuild the active host: `nix-rebuild.sh` (wraps `nh os switch '$NIXOS_CONFIG' -H '$NIXOS_HOST'` in a tmux session, with `NH_SUDO_ASKPASS` pointing at the rofi askpass, logs to `~/.local/share/nixos-builds/`, and sends desktop notifications on success/failure). `$NIXOS_CONFIG` and `$NIXOS_HOST` are exported as session variables (see `home/profiles/main.nix`).
- Rebuild in "edit mode" (see Edit Mode below): `nix-rebuild-edit.sh` — same as above but sets `EDIT_MODE=1` and passes `--impure`.
- Tail/inspect the last build log: `nix-log.sh`.
- Check the flake evaluates without switching: `nix flake check` from the repo root.
- Build a specific host closure without activating: `nixos-rebuild build --flake .#desktop` (or `#laptop`, `#wsl2`).
- Update flake inputs: `nix flake update` (or `nix flake lock --update-input <name>` for one input).
- Format Nix files: this repo follows `nixfmt`-style formatting (2-space indent, trailing commas, attrsets sorted by concern) — match the existing style of the file you're editing rather than introducing a different formatter's output.
- New files: flakes only see files git knows about, so `git add -N <path>` (intent-to-add, nothing staged) every new file before a rebuild. Verify through the flake, not by reading the working tree directly (e.g. a local `ags bundle` succeeds even when the flake build will fail).
- Comments: one line each, no multi-line comment blocks — cut detail rather than wrap. In `hyprland.lua`, helper functions go below the binds/rules that use them.

There are no unit tests; correctness is verified by `nixos-rebuild build`/`switch` succeeding and by manually exercising the changed program/service.

## Architecture

### Layout

- `flake.nix` — single source of truth for inputs and outputs. Defines `mkSystem` (a NixOS system + home-manager user, used by `desktop`/`laptop`/`wsl2`) and `mkStandalone` (home-manager only, used by `wsl1`). Both helpers thread a `sharedArgs` set (`inputs`, `configDir`, `configHomeDir`, `editMode`) into every module via `specialArgs`/`extraSpecialArgs`, so any home-manager or NixOS module can request `configHomeDir`, `hostname`, `username`, `inputs`, `editMode`, etc. as function arguments without importing them manually.
- `hosts/profiles/{desktop,laptop,wsl}/configuration.nix` — per-host **system** config (bootloader, networking, graphics, virtualisation, the Hyprland/GNOME session, `system.stateVersion`). `hosts/modules/<category>/<module>/<module>.nix` holds system-level modules shared across hosts (e.g. `display/greetd`, `storage/qnap-nas`, `virtualisation/vfio`), each bundled with the files it references.
- `home/profiles/{main,wsl}.nix` — per-profile **home-manager** config. `main.nix` (desktop/laptop) is a flat `imports` list of every module under `home/configuration/**`, plus `home.packages` generated from `home/profiles/packages.toml` (a `[packages]` table of `pkg-name = true` mapped through `pkgs` via `lib.getAttrFromPath`). `wsl.nix` imports only the terminal-focused subset. Add a new package by adding a line to `packages.toml`, not by editing `main.nix` directly. Add a new app/service by writing a module and adding one line to the relevant profile's `imports`.
- `home/configuration/<category>/<app>/<app>.nix` — one directory per application/service, grouped by category (`appearance`, `application`, `compositor`, `daemon`, `security`, `terminal`, `widget`). Each directory typically bundles its `.nix` module alongside the raw dotfiles/scripts it manages (conf files, themes, shell scripts) — read the sibling files, not just the `.nix`, to see the full picture of what a module does.
- `derivations/` — custom package derivations (`clipvault`, `godot`, `hyprmoncfg`) not available in nixpkgs, referenced from the relevant home-manager modules.
- `scripts/` — standalone shell scripts shared across modules/hosts (rebuild wrappers, `functions.sh`/`ps1.sh` for the bash prompt, `secrets.sh` for exporting secrets as env vars, yazi/fzf preview helpers, rofi polkit/askpass agents).
- `resources/` — static assets (wallpapers etc.) referenced by config.

### Edit Mode

Many modules (Hyprland, kitty, tmux, dunst, fzf, yazi, rmpc, gitui, nixcats, nix-search-tv, vesktop) support an `editMode` toggle sourced from `EDIT_MODE=1` in the environment (`flake.nix`: `editMode = builtins.getEnv "EDIT_MODE" == "1"`, wired through `--impure`). The pattern, repeated per-module:

```nix
xdg.configFile."<app>/<file>".source =
  if editMode
  then config.lib.file.mkOutOfStoreSymlink "${config.home.homeDirectory}/.config/nixos/home/configuration/<category>/<app>/<file>"
  else ./file;   # copied into the Nix store as normal
```

In normal mode, config files are copied into the immutable Nix store as usual. In edit mode, they're symlinked directly to the file in this repo, so editing e.g. `home/configuration/compositor/hyprland/hyprland.lua` takes effect live (or on the app's own reload) without a rebuild. Use `nix-rebuild-edit.sh` once to switch a host into edit mode; use `nix-rebuild.sh` to switch back to store-managed configs. When editing dotfiles under `home/configuration/`, prefer editing the real source file in place rather than a generated store path — the store path is a build output, not this repo.

### Secrets

`sops-nix` (`home/configuration/security/sops/sops.nix`) decrypts `secrets.yaml` (age-encrypted, key listed in `.sops.yaml`) into `/run/user/1000/secrets/*` at activation. Consumers (e.g. `home/configuration/terminal/git/git.nix`'s `home.activation.gitCredentials`, `scripts/secrets.sh`) read those files at shell/activation time rather than referencing secrets from Nix directly, so secret values never end up in the Nix store. When adding a new secret, add it to `secrets.yaml` (encrypted) and register a `sops.secrets."<name>".path` entry in `sops.nix` before referencing it elsewhere.

### Hyprland

Hyprland is built from the `hyprland` flake input (not nixpkgs) with the `split-monitor-workspaces` plugin, configured via `configType = "lua"` (Hyprlang's Lua config, not the classic `.conf` syntax) — the real config lives in `home/configuration/compositor/hyprland/hyprland.lua`, loaded via `extraConfig = builtins.readFile ./hyprland.lua` outside edit mode. `hyprland.conf` in the same directory is a vestigial/reference file only.

`hyprland.lua` sets `local mainMod = "ALT"`, but that key is the user's Super key — label mainMod binds as "Super+…" in notifications, hints and docs.

### AGS widget shell

`home/configuration/widget/ags/` is an AGS (Aylur's GTK Shell)/Astal-based desktop shell written in TypeScript (`app.ts`, `style.scss`), enabled via `programs.ags` in `ags.nix` with Astal packages (`hyprland`, `battery`, `bluetooth`, `mpris`, `network`, `notifd`, `tray`, `wireplumber`, etc.) passed as `extraPackages`. This subtree has its own `package.json`/`tsconfig.json`/`node_modules` and is edited as a normal TS project, independent of the Nix build, then picked up by the `ags.nix` module (`configDir`, currently commented out, is how a build-time source dir would be wired in).

In edit mode, `~/.config/ags` links to `home/configuration/widget/ags/src`, so edits apply after restarting it with `ags-restart.sh` (launch detached, e.g. `setsid -f ags-restart.sh`). If the user logged out/in, a shell's `HYPRLAND_INSTANCE_SIGNATURE` is stale and the restart kills the live bar — check `hyprctl version` first; if it fails, export the newest dir in `/run/user/1000/hypr/` as the signature (plus `WAYLAND_DISPLAY=wayland-1`), and confirm with `pgrep -a gjs` afterwards.

#### Source layout (`src/`)

Vertical slices with a strict import direction **layouts → features → shared → lib** — never upwards, and never one feature importing another.

- `layouts/` — compose features and own only window/placement concerns (`header-bar`, `lock-screen`, `greeter`).
- `features/<name>/` — one self-contained slice (e.g. `launcher` = bar button + panel, `notification` = bell + panel + service; also `media`, `workspace`, `battery`, `volume`, …).
- `shared/component/`, `shared/service/` — only for things two or more slices/layouts use directly. If a feature needs another feature's piece, move it here (or compose both in a layout) instead of importing across slices.
- `lib/` — pure helpers and global style tokens (`utils.ts`, `palette.ts`/`palette.scss`, `context.ts`, `_variables.scss`).

Every component folder is `<name>.tsx` + `style/<name>.scss` + `service/<name>.ts`. The service holds anything outside the UI (Astal libraries, `execAsync`/subprocess/polling, files, user/host info); the component keeps widgets, GTK, CSS and animation timing.

Imports:

- Cross-folder imports use the `tsconfig.json` `paths` aliases `@layouts/…`, `@features/…`, `@shared/…`, `@lib/…` (honoured by `ags bundle`). Only a unit's own files (its `./style`, `./service`, siblings) stay relative. No `../` imports.
- Import blocks are three groups with one-line headers and a blank line between them: `// Libraries` (ags, gnim, `gi://`, cairo), `// Project` (`.ts`/`.tsx`), `// Styles` (`.scss`). Within each group, `{ }` imports come first, then plain ones.

## Gotchas

- **MPD sticker DB** (play counts/ratings) is `~/Music/sticker.sql` (`sticker_file` in `home/configuration/daemon/mpd/mpd.nix`). MPD holds it open, so replacing or moving it while mpd runs leaves MPD on the deleted inode and saves fail with "attempt to write a readonly database". Stop `mpd.socket mpd.service` first. If `ls -l /proc/<mpd pid>/fd` shows it `(deleted)`, copy the live data out via `/proc/<pid>/fd/<n>` before `systemctl --user restart mpd`.
- **VFIO iGPU boot entry**: with BIOS initial output on PCIe1, the Cezanne iGPU has no ROM BAR, so `hosts/modules/virtualisation/vfio/vfio.nix` builds a VFCT table from `cezanne-vbios.rom` and GRUB's `acpi` command loads it only for the "iGPU" entry (the kernel's initrd ACPI upgrade rejects VFCT). If the iGPU goes blank after a BIOS update, re-dump the VBIOS in IGD-primary mode (`/sys/kernel/debug/dri/0000:0c:00.0/amdgpu_vbios`) and replace the `.rom`.
- **Rebuilding while booted into the iGPU specialisation**: nh would run the specialisation's `switch-to-configuration boot`, making it the GRUB default and dropping the iGPU entry. `vfio.nix` forces `system.build.installBootLoader` to call `/nix/var/nix/profiles/system/bin/switch-to-configuration boot`; run that same command to repair a broken menu.
