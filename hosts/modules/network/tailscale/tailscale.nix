{ ... }:

{
  # Private mesh VPN (hosted coordination server); log in once with `sudo tailscale up`
  services.tailscale.enable = true;

  # Remote-access services (SSH, VNC) stay closed on LAN/internet and open only over the tailnet
  networking.firewall.trustedInterfaces = [ "tailscale0" ];
}
