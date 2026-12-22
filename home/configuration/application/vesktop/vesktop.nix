{
  config,
  editMode,
  pkgs,
  ...
}:
let
  # Custom plugins only load when compiled into Vencord
  vimMode = pkgs.fetchFromGitHub {
    owner = "jitumaatgit";
    repo = "vim-mode";
    rev = "ea38fbe273af1d0a6657e725a3ddf0f5a00d99d7";
    hash = "sha256-BrmQXnLTIIwBecSnHbrEypF/DhvZufokWYkaiaMrmw0=";
  };
  vencordWithPlugins = pkgs.vencord.overrideAttrs (old: {
    postPatch = (old.postPatch or "") + ''
      mkdir -p src/userplugins
      cp -r ${./plugins/vimNav} src/userplugins/vimNav
      chmod -R u+w src/userplugins

      # Only vim-mode's link hints, not its message box modes
      cp -r ${vimMode}/hints src/userplugins/vimNav/hints
      chmod -R u+w src/userplugins
      substituteInPlace src/userplugins/vimNav/hints/hints.ts \
        --replace-fail 'function showHints' 'export function showHints'

      # Link hints in Vimium's black on gold
      substituteInPlace src/userplugins/vimNav/hints/hintOverlay.ts \
        --replace-fail 'background: "#5865f2"' 'background: "linear-gradient(#fff785, #ffc542)"' \
        --replace-fail 'border: "1px solid rgba(0, 0, 0, 0.4)"' 'border: "1px solid #e3be23"' \
        --replace-fail 'color: "#fff"' 'color: "#000"'
    '';
  });
  dirPath = "${config.home.homeDirectory}/.config/nixos/home/configuration/application/vesktop";
  setting = {
    enable = true;
    package = pkgs.vesktop.override { vencord = vencordWithPlugins; };
  };
in
{

  programs.vesktop =
    setting
    // (
      if !editMode then
        {
          settings = builtins.fromJSON (builtins.readFile ./settings.json);
          vencord = {
            useSystem = true;
            settings = builtins.fromJSON (builtins.readFile ./settings/settings.json);
            extraQuickCss = builtins.readFile ./settings/quickCss.css;
            themes = {
              catppuccin = builtins.readFile ./themes/system24-catppuccin-frappe.theme.css;
            };
          };
        }
      else
        { vencord.useSystem = true; }
    );

  xdg.configFile =
    if editMode then
      {
        "vesktop/settings.json".source = config.lib.file.mkOutOfStoreSymlink "${dirPath}/settings.json";
        "vesktop/settings/settings.json".source =
          config.lib.file.mkOutOfStoreSymlink "${dirPath}/settings/settings.json";
        "vesktop/settings/quickCss.css".source =
          config.lib.file.mkOutOfStoreSymlink "${dirPath}/settings/quickCss.css";
        "vesktop/themes/system24-catppuccin-frappe.theme.css".source =
          config.lib.file.mkOutOfStoreSymlink "${dirPath}/themes/system24-catppuccin-frappe.theme.css";
      }
    else
      { };
}
