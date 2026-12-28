{
  config,
  pkgs,
  configHomeDir,
  hostname,
  username,
  lib,
  ...
}:

{
  imports = [
    (configHomeDir + "/terminal/claude-code/claude-code.nix")
    (configHomeDir + "/terminal/bash/bash.nix")
    (configHomeDir + "/terminal/run-script/run-script.nix")
    (configHomeDir + "/terminal/kitty/kitty.nix")
    (configHomeDir + "/terminal/yazi/yazi.nix")
    (configHomeDir + "/terminal/rmpc/rmpc.nix")
    (configHomeDir + "/terminal/git/git.nix")
    (configHomeDir + "/terminal/gitui/gitui.nix")
    (configHomeDir + "/terminal/fastfetch/fastfetch.nix")
    (configHomeDir + "/terminal/nixcats/nixcats.nix")
    (configHomeDir + "/terminal/tmux/tmux.nix")
    (configHomeDir + "/terminal/nix-search-tv/nix-search-tv.nix")
    (configHomeDir + "/terminal/fzf/fzf.nix")
    (configHomeDir + "/terminal/nh/nh.nix")
    (configHomeDir + "/terminal/ncdeck/ncdeck.nix")
    (configHomeDir + "/compositor/hyprland/hyprland.nix")
    (configHomeDir + "/daemon/mpd/mpd.nix")
    (configHomeDir + "/daemon/music-sync/music-sync.nix")
    (configHomeDir + "/daemon/vault-sync/vault-sync.nix")
    (configHomeDir + "/daemon/dunst/dunst.nix")
    (configHomeDir + "/daemon/udiskie/udiskie.nix")
    (configHomeDir + "/daemon/clipvault/clipvault.nix")
    (configHomeDir + "/daemon/kdeconnect/kdeconnect.nix")
    (configHomeDir + "/daemon/wayvnc/wayvnc.nix")
    (configHomeDir + "/application/vesktop/vesktop.nix")
    (configHomeDir + "/application/firefox/firefox.nix")
    (configHomeDir + "/application/obsidian/obsidian.nix")
    (configHomeDir + "/application/godot/godot.nix")
    (configHomeDir + "/application/mpv/mpv.nix")
    (configHomeDir + "/application/satty/satty.nix")
    (configHomeDir + "/application/puddletag/puddletag.nix")
    (configHomeDir + "/application/waydroid/waydroid.nix")
    (configHomeDir + "/application/edopro/edopro.nix")
    (configHomeDir + "/application/sc-controller/sc-controller.nix")
    (configHomeDir + "/widget/rofi/rofi.nix")
    (configHomeDir + "/widget/ags/ags.nix")
    (configHomeDir + "/security/sops/sops.nix")
    (configHomeDir + "/appearance/pointer/pointer.nix")
  ];

  home = {
    username = "${username}";
    homeDirectory = "/home/${username}";
    stateVersion = "26.05";

    sessionVariables = {
      EDITOR = "nvim";
      VISUAL = "nvim";
      NIXOS_HOST = "${hostname}";
      NIXOS_CONFIG = "${config.xdg.configHome}/nixos";
      NIXOS_CONFIGHOMEDIR = "${config.xdg.configHome}/nixos/home/configuration";
      MOZ_LEGACY_PROFILES = "1";
    };

    sessionPath = [
      "$HOME/.local/bin"
    ];

    packages = map (n: lib.getAttrFromPath (lib.splitString "." n) pkgs) (
      lib.attrNames (fromTOML (builtins.readFile ./packages.toml)).packages
    );
  };

  programs.home-manager.enable = true;
}
