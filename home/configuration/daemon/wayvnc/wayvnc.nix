{ config, lib, ... }:

{
  # VNC remote desktop for the running Hyprland session; no password, reachable only over tailscale0 (waydroid.nix blocks Android apps)
  services.wayvnc = {
    enable = true;
    autoStart = true;
    settings = {
      address = "0.0.0.0";
      port = 5900;
    };
  };

  # Draws the cursor into the frame; sent separately, Hyprland's cursor arrives as a black square
  systemd.user.services.wayvnc.Service.ExecStart = lib.mkForce [
    "${lib.getExe config.services.wayvnc.package} --render-cursor"
  ];
}
