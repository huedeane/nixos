{ pkgs, ... }:
let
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

  # Two-way sync of the Obsidian vault (git data included) with /mnt/shared/obsidian-vault; skips when the NAS isn't mounted
  systemd.user.services.vault-sync = {
    Unit.Description = "Sync the Obsidian vault with the NAS";
    Service = {
      Type = "oneshot";
      ExecStart = "${vaultSync}/bin/vault-sync";
    };
  };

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
