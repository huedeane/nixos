{ pkgs, config, username, ... }:

let
  # Device/credentials come from the home-manager sops config
  # (home/configuration/security/sops/sops.nix), decrypted at login.
  hmSops = config.home-manager.users.${username}.sops;
in
{
  environment.systemPackages = [ pkgs.cifs-utils ];

  # Started from the login session (see mount-nas-login below), not at boot.
  systemd.services.mount-nas = {
    description = "Mount QNAP NAS Shared and Archive folders over CIFS";
    after = [ "network-online.target" ];
    wants = [ "network-online.target" ];
    serviceConfig = {
      Type = "oneshot";
      RemainAfterExit = true;
      # The link can still be coming up at login (esp. Wi-Fi), so retry
      # until the NAS is reachable instead of failing once.
      TimeoutStartSec = "150s";
      ExecStart = pkgs.writeShellScript "mount-nas-start" ''
        set -u
        device=$(cat ${hmSops.secrets."qnap/device".path})
        share=''${device##*/}
        lan=''${device#//}; lan=''${lan%%/*}
        # LAN address first, then the NAS's Tailscale (MagicDNS) name when away from home
        hosts=("$lan" "$(cat ${hmSops.secrets."qnap/tailscale_host".path})")

        cifs() {
          mkdir -p "$2"
          ${pkgs.util-linux}/bin/mountpoint -q "$2" && return 0
          ${pkgs.cifs-utils.bin}/bin/mount.cifs "$1" "$2" \
            -o credentials=${hmSops.templates."qnap_credentials".path},uid=1000,gid=100,vers=3.0
        }

        for _ in $(seq 1 24); do
          for host in "''${hosts[@]}"; do
            # Quick SMB port probe so an unreachable LAN address doesn't stall on mount.cifs's long timeout
            ${pkgs.coreutils}/bin/timeout 2 "$BASH" -c "</dev/tcp/$host/445" 2>/dev/null || continue
            if cifs "//$host/$share" /mnt/shared; then
              # Archive share (backups, kept out of Nextcloud) sits next to Shared; a missing share doesn't fail the unit
              cifs "//$host/Archive" /mnt/archive || echo "Archive share not mounted" >&2
              echo "Mounted via $host"
              exit 0
            fi
          done
          sleep 2
        done
        echo "Failed to mount the NAS over LAN or Tailscale" >&2
        exit 1
      '';
      ExecStop = [
        "-${pkgs.util-linux}/bin/umount /mnt/archive"
        "-${pkgs.util-linux}/bin/umount /mnt/shared"
      ];
    };
  };

  systemd.user.services.mount-nas-login = {
    description = "Mount QNAP NAS after login";
    wantedBy = [ "graphical-session.target" ];
    # sops-nix (home-manager) decrypts the qnap secrets at login.
    after = [
      "graphical-session.target"
      "sops-nix.service"
    ];
    wants = [ "sops-nix.service" ];
    unitConfig.ConditionUser = username;
    serviceConfig = {
      Type = "oneshot";
      ExecStart = "${pkgs.systemd}/bin/systemctl start --no-block mount-nas.service";
    };
  };

  # Let the user start/stop mount-nas.service without a password prompt.
  security.polkit.extraConfig = ''
    polkit.addRule(function(action, subject) {
      if (action.id == "org.freedesktop.systemd1.manage-units" &&
          action.lookup("unit") == "mount-nas.service" &&
          subject.user == "${username}") {
        return polkit.Result.YES;
      }
    });
  '';
}
