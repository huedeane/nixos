{ pkgs, ... }:

# Language server for Godot's shading language (.gdshader / .gdshaderinc); not in nixpkgs
pkgs.rustPlatform.buildRustPackage {
  pname = "gdshader-lsp";
  version = "0.1.0-unstable-2025-08-02";

  doCheck = false;

  src = pkgs.fetchFromGitHub {
    owner = "GodOfAvacyn";
    repo = "gdshader-lsp";
    rev = "b290b6793498ba1795b869a58a18eda2d22b8f3a";
    hash = "sha256-TcL5o7mBxoTOL+QWbH+467nnzzDB8ev0BeLIw/h7FQQ=";
  };

  cargoHash = "sha256-FP3SMcafLbz3jqKTunCi4Z1CeZADLmmsIyWHQICmi8o=";
}
