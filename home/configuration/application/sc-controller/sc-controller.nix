{ pkgs, ... }:
let
  # Drives the Steam Controller without Steam, whose trackpad mouse can't reach Wayland windows
  sc-controller = pkgs.sc-controller.overridePythonAttrs {
    # Upstream names itself "sccontroller", which fails nixpkgs' name check
    dontCheckPythonMetadata = true;
  };
in
{
  home.packages = [ sc-controller ];
}
