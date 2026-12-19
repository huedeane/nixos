{ pkgs, ... }:

{
  virtualisation.waydroid = {
    enable = true;
    package = pkgs.waydroid-nftables;
  };

  # Waydroid's module trusts waydroid0, which would let Android apps into the passwordless VNC here (nixos-fw) or on a tailnet host (FORWARD)
  networking.firewall = {
    extraCommands = ''
      ip46tables -I nixos-fw 1 -i waydroid0 -p tcp --dport 5900 -j DROP
      ip46tables -D FORWARD -i waydroid0 -p tcp --dport 5900 -j DROP 2> /dev/null || true
      ip46tables -I FORWARD 1 -i waydroid0 -p tcp --dport 5900 -j DROP
    '';
    extraStopCommands = ''
      ip46tables -D FORWARD -i waydroid0 -p tcp --dport 5900 -j DROP 2> /dev/null || true
    '';
  };
}
