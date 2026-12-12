{ pkgs, lib, ... }:
let
  # The user systemd, from Home Manager activation
  systemctl = ''env XDG_RUNTIME_DIR="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}" ${pkgs.systemd}/bin/systemctl --user'';

  # Writes rating stickers into the mp3s' POPM tags
  musicSyncPopm = pkgs.writers.writePython3Bin "music-sync-popm" {
    libraries = [ pkgs.python3Packages.mutagen ];
    flakeIgnore = [ "E501" ];
  } (builtins.readFile ./music-sync-popm.py);

  # Imports a new album folder into ~/Music in the library format (used by the music-import Claude skill)
  musicImportPy = pkgs.writers.writePython3Bin "music-import-py" {
    libraries = [ pkgs.python3Packages.mutagen ];
    flakeIgnore = [ "E501" ];
  } (builtins.readFile ./music-import.py);

  musicImport = pkgs.writeShellApplication {
    name = "music-import";
    runtimeInputs = [
      musicImportPy
      pkgs.ffmpeg
    ];
    text = ''exec music-import-py "$@"'';
  };

  musicSync = pkgs.writeShellApplication {
    name = "music-sync";
    runtimeInputs = with pkgs; [
      musicSyncPopm
      unison
      sqlite
      socat
      libnotify
      util-linux
      coreutils
      systemd
    ];
    text = builtins.readFile ./music-sync.sh;
  };
in
{
  home.packages = [
    musicSync
    musicImport
  ];

  # Sync ~/Music (songs + MPD sticker DB) with /mnt/shared/Music; skips when the NAS isn't mounted
  systemd.user.services.music-sync = {
    Unit = {
      Description = "Sync ~/Music with the NAS";
      # A rebuild leaves it to stopMusicSync/startMusicSync below, so it never waits on a sync stuck on the NAS
      X-SwitchMethod = "keep-old";
    };
    Service = {
      Type = "oneshot";
      ExecStart = "${musicSync}/bin/music-sync";
      # A sync stuck on a NAS request is killed instead of holding up a stop for 90s
      TimeoutStopSec = "15s";
    };
  };

  # Rebuilds stop a running sync first, then start a fresh one in the background once the new units are in
  home.activation.stopMusicSync = lib.hm.dag.entryBefore [ "reloadSystemd" ] ''
    run ${pkgs.coreutils}/bin/timeout 30 ${systemctl} stop music-sync.service || true
  '';
  home.activation.startMusicSync = lib.hm.dag.entryAfter [ "reloadSystemd" ] ''
    run ${systemctl} start --no-block music-sync.service || true
  '';

  systemd.user.timers.music-sync = {
    Unit.Description = "Sync ~/Music with the NAS periodically";
    Timer = {
      # Give the login NAS mount time to come up
      OnStartupSec = "3min";
      OnUnitActiveSec = "15min";
    };
    Install.WantedBy = [ "timers.target" ];
  };
}
