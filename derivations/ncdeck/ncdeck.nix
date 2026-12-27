{ pkgs, ... }:

pkgs.buildGoModule {
  pname = "ncdeck";
  version = "0.2.0-unstable-2026-10-12";

  src = pkgs.fetchFromGitHub {
    owner = "raspbeguy";
    repo = "ncdeck";
    rev = "b056b4aa99d09c63f1720f3d0e9531df0ccff094";
    hash = "sha256-JGkCLmBqSc0TyXnwkUC6N6K8X3glrvosGIWkzcTmMgc=";
  };

  # Catppuccin look, checklists on cards, and keys to tick, move, filter and set priority
  patches = [ ./theme.patch ];

  vendorHash = "sha256-iI/+7hTrtO2+ku66hF7c8A5ftX+M0/GN4wZxi/3anwY=";
}
