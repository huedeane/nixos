{ pkgs, ... }:
{
  home.packages = [
    # nixpkgs' wheel 0.48 needs `packaging` to repack after pythonRelaxDeps, which puddletag's build doesn't include
    (pkgs.puddletag.overrideAttrs (old: {
      nativeBuildInputs = (old.nativeBuildInputs or [ ]) ++ [ pkgs.python3.pkgs.packaging ];
    }))
  ];
}
