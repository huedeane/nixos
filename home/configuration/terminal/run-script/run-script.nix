{
  configDir,
  editMode,
  lib,
  pkgs,
  ...
}:
let
  # Path inside the repo, or null for a file that isn't taken from it as is
  repoPath =
    source:
    let
      path = builtins.unsafeDiscardStringContext (toString source);
      root = "${builtins.unsafeDiscardStringContext configDir}/";
    in
    if lib.hasPrefix root path then lib.removePrefix root path else null;

  throughRunner =
    name: file:
    let
      path = repoPath file.source;
    in
    if lib.hasPrefix ".local/bin/" name && path != null then
      file
      // {
        source = pkgs.writeShellScript (baseNameOf name) ''
          exec ${pkgs.runtimeShell} ${./run-script.sh} ${lib.escapeShellArg path} ${file.source} "$@"
        '';
      }
    else
      file;
in
{
  # Applies to the scripts of every module, so they don't each need an edit mode check
  options.home.file = lib.mkOption { apply = lib.mapAttrs throughRunner; };

  config.home.file.".local/state/nixos/edit-mode" = lib.mkIf editMode { text = ""; };
}
