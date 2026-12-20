{ pkgs, lib, config, editMode, ... }:
let
  dirPath = "${config.home.homeDirectory}/.config/nixos/home/configuration/terminal/tmux";
  tmux-autoreload = pkgs.tmuxPlugins.mkTmuxPlugin {
    pluginName = "tmux-autoreload";
    rtpFilePath = "tmux-autoreload.tmux";
    version = "v0.0.1";
    src = pkgs.fetchFromGitHub {
      owner = "b0o";
      repo = "tmux-autoreload";
      rev = "e98aa3b74cfd5f2df2be2b5d4aa4ddcc843b2eba";
      sha256 = "sha256-9Rk+VJuDqgsjc+gwlhvX6uxUqpxVD1XJdQcsc5s4pU4=";
    };
  };
in
{
  home.packages = [ pkgs.entr ];

  programs.tmux = {
    enable = true;
    terminal = "tmux-256color";
    plugins = with pkgs.tmuxPlugins; [
      yank
      {
        plugin = catppuccin;
        extraConfig = ''
          set -g @catppuccin_flavor 'frappe'
        '';
      }
      resurrect
      {
        plugin = continuum;
        extraConfig = ''
          set -g @continuum-restore 'on'
          set -g @continuum-save-interval '15'
        '';
      }
      battery
      prefix-highlight
    ]
    ++ lib.optional editMode {
      plugin = tmux-autoreload;
      extraConfig = ''
        set -g @tmux-autoreload-configs '${dirPath}/tmux.conf'
        # Reload silently: no "Reloaded", error or exit messages
        set -g @tmux-autoreload-quiet 1
      '';
    };

    extraConfig =
      if editMode then ''
        source-file ${dirPath}/tmux.conf
      '' else
        builtins.readFile ./tmux.conf;
  };

  home.file.".local/bin/detect-foreground.sh" = {
    source = ./scripts/detect-foreground.sh;
    executable = true;
  };

  home.file.".local/bin/tmux-scrollback.sh" = {
    source = ./scripts/tmux-scrollback.sh;
    executable = true;
  };

  home.file.".local/bin/tmux-fix-pixels.sh" = {
    source = ./scripts/tmux-fix-pixels.sh;
    executable = true;
  };

  home.file.".local/bin/tmux-input.sh" = {
    source = ./scripts/tmux-input.sh;
    executable = true;
  };

  home.file.".local/bin/tmux-tree.sh" = {
    source = ./scripts/tmux-tree.sh;
    executable = true;
  };
}
