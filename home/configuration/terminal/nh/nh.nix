{
  config,
  hostname,
  ...
}:
{
  programs.nh = {
    enable = true;
    flake = "${config.xdg.configHome}/nixos";

    # NixOS hosts clean everything from hosts/modules/nix/maintenance; only wsl1 has no system config
    clean = {
      enable = hostname == "wsl1";
      dates = "weekly";
      extraArgs = [
        "--keep"
        "5"
        "--keep-since"
        "7d"
      ];
    };
  };
}
