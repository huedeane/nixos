{ pkgs, ... }:
let
  # Adds the toolbox to the deck editor, patched through stdenv since the package keeps the game build internal
  edoproToolbox = pkgs.edopro.override {
    stdenv = pkgs.stdenv // {
      mkDerivation =
        args:
        pkgs.stdenv.mkDerivation (
          args
          // pkgs.lib.optionalAttrs (args.pname == "edopro") {
            patches = args.patches ++ [ ./toolbox.patch ];
          }
        );
    };
  };

  # Installs the HAT banlist at launch, after the stock launcher has created its per-version folder
  edopro = pkgs.symlinkJoin {
    name = "edopro-hat-${pkgs.edopro.version}";
    paths = [ edoproToolbox ];
    postBuild = ''
      rm $out/bin/edopro
      substitute ${edoproToolbox}/bin/edopro $out/bin/edopro \
        --replace-fail $'\nexec ' $'\n${pkgs.coreutils}/bin/install -Dm644 ${./HAT.lflist.conf} "$EDOPRO_DIR/lflists/HAT.lflist.conf"\nexec '
      chmod +x $out/bin/edopro
    '';
  };
in
{
  home.packages = [ edopro ];
}
