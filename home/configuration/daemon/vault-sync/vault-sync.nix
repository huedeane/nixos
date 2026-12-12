{ pkgs, lib, ... }:
let
  # The user systemd, from Home Manager activation
  systemctl = ''env XDG_RUNTIME_DIR="''${XDG_RUNTIME_DIR:-/run/user/$(id -u)}" ${pkgs.systemd}/bin/systemctl --user'';
  vaultSync = pkgs.writeShellApplication {
    name = "vault-sync";
    runtimeInputs = with pkgs; [
      unison
      util-linux
      coreutils
      findutils
      diffutils
      gnused
    ];
    text = builtins.readFile ./vault-sync.sh;
  };
in
{
  home.packages = [ vaultSync ];

  # Two-way sync of the Obsidian vault (git data included) with the same folder name on /mnt/shared; skips when the NAS isn't mounted
  systemd.user.services.vault-sync = {
    Unit = {
      Description = "Sync the Obsidian vault with the NAS";
      # The vault path is a sops secret
      After = [ "sops-nix.service" ];
      # A rebuild leaves it to stopVaultSync/startVaultSync below, so it never waits on a sync stuck on the NAS
      X-SwitchMethod = "keep-old";
    };
    Service = {
      Type = "oneshot";
      ExecStart = "${vaultSync}/bin/vault-sync";
      # A sync stuck on a NAS request is killed instead of holding up a stop for 90s
      TimeoutStopSec = "15s";
    };
  };

  # Rebuilds stop a running sync first, then start a fresh one in the background once the new units are in
  home.activation.stopVaultSync = lib.hm.dag.entryBefore [ "reloadSystemd" ] ''
    run ${pkgs.coreutils}/bin/timeout 30 ${systemctl} stop vault-sync.service || true
  '';
  home.activation.startVaultSync = lib.hm.dag.entryAfter [ "reloadSystemd" ] ''
    run ${systemctl} start --no-block vault-sync.service || true
  '';

  systemd.user.timers.vault-sync = {
    Unit.Description = "Sync the Obsidian vault with the NAS periodically";
    Timer = {
      # Give the login NAS mount time to come up
      OnStartupSec = "3min";
      OnUnitActiveSec = "5min";
    };
    Install.WantedBy = [ "timers.target" ];
  };
}
