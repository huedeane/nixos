{
  description = "My NixOS config";

  inputs = {
    # NixOS Rolling Release
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

    # Configuration Manager
    home-manager = {
      url = "github:nix-community/home-manager";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    # Hyprland
    hyprland.url = "github:hyprwm/Hyprland";

    # Hyprland Plugin: Workspaces Enhancement
    split-monitor-workspaces = {
      # Lua package (main tracks Hyprland git); linked into ~/.config/hypr/plugins
      url = "github:zjeffer/split-monitor-workspaces";
      flake = false;
    };

    # Hyprland Plugin: niri-like scrolling overview of every workspace
    hyprland-scroll-overview = {
      # Compiled against Hyprland, so built from the same input and nixpkgs; new-release is the
      # branch that tracks Hyprland git
      url = "github:yayuuu/hyprland-scroll-overview/new-release";
      inputs.hyprland.follows = "hyprland";
      inputs.nixpkgs.follows = "hyprland/nixpkgs";
    };

    # Encryption
    sops-nix = {
      url = "github:mic92/sops-nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };

    # User Interface
    ags = {
      url = "github:aylur/ags";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    astal.url = "github:aylur/astal";

    # Neovim
    nixCats = {
      url = "github:BirdeeHub/nixCats-nvim";
    };

    # WSL
    nixos-wsl = {
      url = "github:nix-community/NixOS-WSL/main";
    };

    # Waydroid
    waydroid-script = {
      url = "github:casualsnek/waydroid_script";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      home-manager,
      sops-nix,
      nixCats,
      nixos-wsl,
      waydroid-script,
      ...
    }@inputs:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      configDir = self.outPath;
      configHomeDir = "${self.outPath}/home/configuration";
      editMode = builtins.getEnv "EDIT_MODE" == "1";
      # sops-nix secrets (and the NAS mount that needs them); off unless WITH_SECRETS=1 with
      # --impure, which the rebuild scripts set when ~/.config/sops/age/keys.txt exists
      withSecrets = builtins.getEnv "WITH_SECRETS" == "1";
      waydroidModule = {
        environment.systemPackages = [
          waydroid-script.packages.${system}.default
        ];
      };

      sharedArgs = {
        inherit
          inputs
          configDir
          configHomeDir
          editMode
          withSecrets
          ;
      };

      mkSystem =
        {
          hostname,
          username,
          hostModule,
          homeProfile,
          extraSystemModules ? [ ],
          extraHomeModules ? [ ],
        }:
        nixpkgs.lib.nixosSystem {
          inherit system;
          specialArgs = sharedArgs // {
            inherit hostname username;
          };
          modules = [
            hostModule
            home-manager.nixosModules.home-manager
            {
              home-manager = {
                useGlobalPkgs = true;
                useUserPackages = true;
                backupFileExtension = "backup";
                overwriteBackup = true;
                sharedModules = extraHomeModules;
                users.${username} = homeProfile;
                extraSpecialArgs = sharedArgs // {
                  inherit hostname username inputs;
                };
              };
            }
          ]
          ++ extraSystemModules;
        };

      mkStandalone =
        {
          hostname,
          username,
          homeProfile,
          extraHomeModules ? [ ],
        }:
        home-manager.lib.homeManagerConfiguration {
          inherit pkgs;
          modules = [ homeProfile ] ++ extraHomeModules;
          extraSpecialArgs = sharedArgs // {
            inherit hostname username;
          };
        };
    in
    {
      homeModules = {
        godot = ./derivations/godot/godot.nix;
      };

      nixosConfigurations = {
        desktop = mkSystem {
          hostname = "desktop";
          username = "huedeane";
          hostModule = ./hosts/profiles/desktop/configuration.nix;
          homeProfile = ./home/profiles/main.nix;
          extraSystemModules = [
            sops-nix.nixosModules.sops
            waydroidModule
          ];
          extraHomeModules = [
            nixCats.homeModule
            self.homeModules.godot
          ];
        };

        laptop = mkSystem {
          hostname = "laptop";
          username = "huedeane";
          hostModule = ./hosts/profiles/laptop/configuration.nix;
          homeProfile = ./home/profiles/main.nix;
          extraSystemModules = [
            sops-nix.nixosModules.sops
            waydroidModule
          ];
          extraHomeModules = [
            nixCats.homeModule
            self.homeModules.godot
          ];
        };

        wsl2 = mkSystem {
          hostname = "wsl2";
          username = "nixos";
          hostModule = ./hosts/profiles/wsl/configuration.nix;
          homeProfile = ./home/profiles/wsl.nix;
          extraSystemModules = [ nixos-wsl.nixosModules.default ];
          extraHomeModules = [ nixCats.homeModule ];
        };
      };

      homeConfigurations = {
        wsl1 = mkStandalone {
          hostname = "wsl1";
          username = "nix";
          homeProfile = ./home/profiles/wsl.nix;
          extraHomeModules = [ nixCats.homeModule ];
        };
      };
    };
}
