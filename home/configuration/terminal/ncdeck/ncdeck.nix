{ pkgs, configDir, ... }:
let
  ncdeck = pkgs.callPackage "${configDir}/derivations/ncdeck/ncdeck.nix" { };
in
{
  # Nextcloud Deck boards in the terminal; log in once with `ncdeck login --url <address>`
  home.packages = [ ncdeck ];
}
