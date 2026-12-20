{
  config,
  configDir,
  inputs,
  hostname,
  editMode,
  pkgs,
  ...
}:
let
  utils = inputs.nixCats.utils;
  gdshader-lsp = pkgs.callPackage "${configDir}/derivations/gdshader-lsp/gdshader-lsp.nix" { };
  # Where nixd finds the home-manager options: inside the host's system config, or wsl1's own output
  homeOptions =
    if hostname == "wsl1" then
      "homeConfigurations.wsl1.options"
    else
      "nixosConfigurations.${hostname}.options.home-manager.users.type.getSubOptions [ ]";
in
{
  home.packages = with pkgs; [
    nixfmt
  ];

  nixCats = {
    enable = true;

    addOverlays = [ (utils.standardPluginOverlay inputs) ];
    packageNames = [ "nvim" ];
    luaPath = ./nvim;

    categoryDefinitions.replace =
      { pkgs, ... }:
      {
        lspsAndRuntimeDeps = {
          general = with pkgs; [
            tree-sitter
          ];
          lsp = with pkgs; [
            # C#
            roslyn-ls
            dotnet-sdk

            # Lua
            lua-language-server
            stylua

            # TOML
            taplo

            # CSS
            vscode-langservers-extracted

            # Nix
            nixd
            nil
            nixfmt

            # Typescript / JavaScript / React (JSX/TSX)
            typescript-language-server
            # 7.x is the native port without the tsserver.js ts_ls runs, and gnim's types need 5.x
            typescript_5
            emmet-language-server

            # Formatter
            prettierd

            # YAML
            yaml-language-server
          ];
          godot = [
            # Godot shaders (.gdshader / .gdshaderinc)
            gdshader-lsp
          ];
        };

        startupPlugins = {
          general = with pkgs.vimPlugins; [
            lze
            lzextras
            catppuccin-nvim
            nui-nvim
            nvim-notify
            nvim-web-devicons
          ];

          lsp = with pkgs.vimPlugins; [
            roslyn-nvim
          ];
        };

        optionalPlugins = {
          general = with pkgs.vimPlugins; [
            # vim-startuptime
            # lualine-lsp-progress
            lualine-nvim
            gitsigns-nvim
            blink-cmp
            nvim-treesitter.withAllGrammars
            neo-tree-nvim
            edgy-nvim
            which-key-nvim
            fzf-lua
            noice-nvim
            conform-nvim
            toggleterm-nvim
            statuscol-nvim
            indent-blankline-nvim
            nvim-navic
            nvim-navbuddy
            vim-dadbod
            vim-dadbod-ui
            vim-dadbod-completion
          ];

          lsp = with pkgs.vimPlugins; [
            nvim-lspconfig
          ];
        };

        environmentVariables = {

        };

        extraWrapperArgs = {

        };
      };

    packageDefinitions.replace = {
      nvim =
        { pkgs, ... }:
        {
          settings = {
            suffix-path = true;
            suffix-LD = true;
            wrapRc = if editMode then false else true;
            unwrappedCfgPath =
              if editMode then
                "${config.home.homeDirectory}/.config/nixos/home/configuration/terminal/nixcats/nvim"
              else
                null;
            aliases = [ "vim" ];
            # Neovim 0.13 renamed nvim.desktop to org.neovim.nvim.desktop, but nixCats' wrapper still reads the old name
            neovim-unwrapped = pkgs.symlinkJoin {
              name = "neovim-unwrapped-${pkgs.neovim-unwrapped.version}";
              paths = [ pkgs.neovim-unwrapped ];
              postBuild = ''
                [ -e $out/share/applications/nvim.desktop ] || ln -s org.neovim.nvim.desktop $out/share/applications/nvim.desktop
              '';
              inherit (pkgs.neovim-unwrapped) version meta;
              passthru = pkgs.neovim-unwrapped.passthru // { inherit (pkgs.neovim-unwrapped) lua; };
            };
          };
          categories = {
            general = true;
            lsp = true;
            godot = true;
          };
          extra = {
            # inputs.nixpkgs is already in the store; ${pkgs.path} would copy it in a second time
            nixdExtras.nixpkgs = "import ${inputs.nixpkgs} {}";
            nixdExtras.nixos_options = ''
              (builtins.getFlake "path:${inputs.self.outPath}").nixosConfigurations.${hostname}.options
            '';
            nixdExtras.home_manager_options = ''
              (builtins.getFlake "path:${inputs.self.outPath}").${homeOptions}
            '';
          };
        };
    };
  };
}
