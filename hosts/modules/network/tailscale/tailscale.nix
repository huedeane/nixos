{ username, ... }:

{
  # Private mesh VPN (hosted coordination server); log in once with `sudo tailscale up`
  services.tailscale.enable = true;

  # Lets the user change prefs without sudo, e.g. the AGS bar's exit node switch
  services.tailscale.extraSetFlags = [ "--operator=${username}" ];

  # Remote-access services (SSH, VNC) stay closed on LAN/internet and open only over the tailnet
  networking.firewall.trustedInterfaces = [ "tailscale0" ];
}
