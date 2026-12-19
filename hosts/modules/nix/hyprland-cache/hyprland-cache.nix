{ ... }:

{
  # Prebuilt Hyprland from upstream's CI; only hits while the hyprland input keeps its own nixpkgs (no follows)
  nix.settings = {
    substituters = [ "https://hyprland.cachix.org" ];
    trusted-public-keys = [ "hyprland.cachix.org-1:a7pgxzMz7+chwVL3/pzj6jIBMioiJM7ypFP8PwtkuGc=" ];
  };
}
