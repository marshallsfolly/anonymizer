{
  description = "Anonymizer: find and destroy faces and heads in photos and video, entirely in the browser";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    # Design tooling (https://impeccable.style). Its engine is built from source
    # here instead of the prebuilt binary its launcher would download.
    impeccable = {
      url = "github:pbakaus/impeccable/skill-v4.13.20";
      flake = false;
    };
  };

  outputs =
    { self, nixpkgs, impeccable }:
    let
      lib = nixpkgs.lib;
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "aarch64-darwin"
      ];
      forAll = f: lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});

      perSystem =
        pkgs:
        let
          nodejs = pkgs.nodejs_22;

          # Detection weights, pinned by hash. Served same-origin from /models/.
          models = pkgs.linkFarm "anonymizer-models" [
            {
              # YOLO11n fine-tuned on WIDER FACE (single "face" class).
              name = "face-yolo11n.onnx";
              path = pkgs.fetchurl {
                url = "https://huggingface.co/AdamCodd/YOLOv11n-face-detection/resolve/0e97fea5eacb1460b35725c929d813c7095841b5/model.onnx";
                hash = "sha256-Lf4UFx9bdqBfm88NrH+Ut7/0QWsfKe/3ye9YMPUcVxk=";
              };
            }
            {
              # Official Ultralytics YOLO26n pose (COCO 17 keypoints).
              name = "pose-yolo26n.onnx";
              path = pkgs.fetchurl {
                url = "https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n-pose.onnx";
                hash = "sha256-k/xeHWt2kPM7Th1g1umuwc6hS9vDYb+uEXeJab5mIHg=";
              };
            }
          ];

          impeccable-engine = pkgs.rustPlatform.buildRustPackage {
            pname = "impeccable-engine";
            version = lib.removeSuffix "\n" (builtins.readFile "${impeccable}/ENGINE_VERSION");
            src = impeccable;
            cargoLock.lockFile = "${impeccable}/Cargo.lock";
            cargoBuildFlags = [
              "-p"
              "impeccable"
            ];
            doCheck = false;
            meta.mainProgram = "impeccable";
          };

          siteSrc = lib.fileset.toSource {
            root = ./.;
            fileset = lib.fileset.unions (
              map lib.fileset.maybeMissing [
                ./package.json
                ./package-lock.json
                ./index.html
                ./vite.config.ts
                ./svelte.config.js
                ./tsconfig.json
                ./src
                ./public
              ]
            );
          };

          site = pkgs.buildNpmPackage {
            pname = "anonymizer";
            version = (lib.importJSON ./package.json).version;
            src = siteSrc;
            inherit nodejs;
            npmDeps = pkgs.importNpmLock { npmRoot = ./.; };
            npmConfigHook = pkgs.importNpmLock.npmConfigHook;
            preBuild = ''
              rm -rf public/models
              mkdir -p public/models
              cp ${models}/*.onnx public/models/
            '';
            installPhase = ''
              runHook preInstall
              cp -r dist $out
              runHook postInstall
            '';
          };

          # Deploy the Nix-built site. Credentials come from the environment,
          # never from the repository.
          deploy = pkgs.writeShellApplication {
            name = "anonymizer-deploy";
            runtimeInputs = [
              pkgs.wrangler
              pkgs.curl
              pkgs.jq
            ];
            text = ''
              : "''${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN}"
              : "''${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"
              export WRANGLER_SEND_METRICS=false
              host=anonymizer.marshall.nexus
              service=anonymizer-marshall-nexus
              work=$(mktemp -d)
              trap 'rm -rf "$work"' EXIT
              cp ${./wrangler.jsonc} "$work/wrangler.jsonc"
              cd "$work"
              wrangler deploy --assets ${site} "$@"

              api=https://api.cloudflare.com/client/v4
              auth="Authorization: Bearer $CLOUDFLARE_API_TOKEN"
              zone=$(curl -fsS -H "$auth" "$api/zones?name=marshall.nexus" | jq -r '.result[0].id')
              curl -fsS -X PUT -H "$auth" -H 'Content-Type: application/json' \
                "$api/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/domains" \
                --data "{\"hostname\":\"$host\",\"service\":\"$service\",\"zone_id\":\"$zone\",\"environment\":\"production\"}" \
                | jq -r 'if .success then "Custom domain: https://\(.result.hostname)" else error(.errors | tostring) end'
            '';
          };

          devShell = pkgs.mkShell {
            packages = [
              nodejs
              pkgs.importNpmLock.hooks.linkNodeModulesHook
              pkgs.wrangler
              pkgs.jq
              # Promo video compositing and encoding.
              pkgs.ffmpeg
              impeccable-engine
            ]
            ++ lib.optionals pkgs.stdenv.isLinux [ pkgs.chromium ];

            npmDeps = pkgs.importNpmLock.buildNodeModules {
              npmRoot = ./.;
              inherit nodejs;
            };

            # The skill's launcher execs this instead of downloading a binary.
            IMPECCABLE_BIN = lib.getExe impeccable-engine;
            IMPECCABLE_NO_TELEMETRY = "1";
            DO_NOT_TRACK = "1";
            WRANGLER_SEND_METRICS = "false";
            ANONYMIZER_MODELS = "${models}";

            shellHook = ''
              linkNodeModulesHook
              mkdir -p public
              ln -sfn "$ANONYMIZER_MODELS" public/models
            ''
            + lib.optionalString pkgs.stdenv.isLinux ''
              export CHROME_PATH=${lib.getExe pkgs.chromium}
            '';
          };
        in
        {
          packages = {
            default = site;
            inherit models impeccable-engine deploy;
          };
          apps.deploy = {
            type = "app";
            program = lib.getExe deploy;
          };
          devShells.default = devShell;
        };
    in
    {
      packages = forAll (pkgs: (perSystem pkgs).packages);
      apps = forAll (pkgs: (perSystem pkgs).apps);
      devShells = forAll (pkgs: (perSystem pkgs).devShells);
    };
}
