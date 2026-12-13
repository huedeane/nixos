{ config, lib, pkgs, ... }:

# nix-prefetch-url --name godot-mono.zip 'https://downloads.godotengine.org/?version=4.8&flavor=stable&slug=mono_linux_x86_64.zip&platform=linux.64'

{
  programs.godot = {
    enable = true;

    settings = {
      version = "4.8";
      flavor = "stable";
      type = "mono";
      sha256 = "0903sr9lm8q60vjdmqv57lmnahk2yn34iadq95hc90na6ykvsw7l";
    };
  };

  # Godot's font settings need a file path that survives nixpkgs updates
  xdg.dataFile."godot/fonts/ComicShannsMono-Regular.otf".source =
    "${pkgs.nerd-fonts.comic-shanns-mono}/share/fonts/opentype/NerdFonts/ComicShannsMono/ComicShannsMonoNerdFontMono-Regular.otf";
  xdg.dataFile."godot/fonts/ComicShannsMono-Bold.otf".source =
    "${pkgs.nerd-fonts.comic-shanns-mono}/share/fonts/opentype/NerdFonts/ComicShannsMono/ComicShannsMonoNerdFontMono-Bold.otf";

  # Custom editor theme (gold tab text, lavender tab underline), linked to the repo so edits apply on the next Godot start
  xdg.configFile."godot/themes/catppuccin-frappe.tres".source =
    config.lib.file.mkOutOfStoreSymlink "${config.home.homeDirectory}/.config/nixos/home/configuration/application/godot/catppuccin-frappe.tres";

  # Every rebuild writes the theme, font and script colour settings into Godot's own settings file (skipped while Godot is open, it would overwrite them)
  home.activation.godotEditorSettings =
    let
      version = config.programs.godot.settings.version;
    in
    lib.hm.dag.entryAfter [ "linkGeneration" ] ''
      if ${pkgs.procps}/bin/pgrep -f 'Godot_v.*x86_64$' > /dev/null; then
        echo "Godot is open, not touching its editor settings"
      else
        run ${pkgs.python3}/bin/python3 -I ${./editor-settings.py} \
          "${config.xdg.configHome}/godot/editor_settings-${version}.tres" "${version}" \
          "${config.xdg.configHome}/godot/themes/catppuccin-frappe.tres" "${config.xdg.dataHome}/godot/fonts"
      fi
    '';

  xdg.desktopEntries."godot" = {
    name = "Godot";
    genericName = "Game Engine";
    exec = "godot-mono";
    icon = "${pkgs.godot_4}/share/icons/hicolor/scalable/apps/godot.svg";
    type = "Application";
    terminal = false;
    categories = [
      "Development"
      "IDE"
    ];
    settings = {
      Keywords = "game;engine;2d;3d;gdscript;csharp;";
    };
  };
}
