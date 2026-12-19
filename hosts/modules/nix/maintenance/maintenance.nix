{ ... }:

{
  # Weekly cleanup of every profile (system generations included) and the store
  programs.nh.clean = {
    enable = true;
    dates = "Mon 00:00";
    extraArgs = "--keep 5 --keep-since 7d";
  };

  # Hardlinks identical store files; runs after the cleanup so it has less to scan
  nix.optimise = {
    automatic = true;
    dates = "Mon 04:00";
  };
}
