# ARCHITECTURE — IRON CROWN: WRESTLING REVOLUTION (v2.0.0)
### CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS

## 1. Engine Selection & Stack
Based on the inspected Linux cloud VM toolchain (Node.js 22, TypeScript 5.8, Three.js 0.175, Vite 6.4, Python 3.12 + MakeHuman CC0 anatomical rigs, `ffmpeg`, Android SDK 35/36, Gradle 8.11, Capacitor 7.2 — with no Unity/Unreal/Godot headless installation present):

- **3D Engine:** **Three.js (WebGL2 PBR)** with `ACESFilmicToneMapping`, dynamic `PCFSoftShadowMap`, `FogExp2` atmospheric arena haze, overhead ring `SpotLight` + dual shoulder rim lights, and automatic `webglcontextlost` / `webglcontextrestored` recovery.
- **Android 12–16 Packaging:** **Capacitor 7.2** (`minSdk 31`, `targetSdk 36`, `sensorLandscape` orientation lock, notch/punch-hole safe-area insets, hardware auto-detection for 30/60 FPS cap and dynamic resolution scaling).
- **Multiplayer Backend:** Authoritative Node.js WebSocket server (`server/src/index.mjs`) supporting 2–6 player rooms (1v1, 2v2, 3v3, Mixed Tag, Triple Threat, Fatal 4-Way), `reconnectToken` recovery, rate limiting, and anti-cheat vector clamping / HP spike rejection.

---

## 2. Modular Directory Layout

```text
/home/antigravity/iron-crown-wrestling/
├── src/
│   ├── engine/           # GameEngine, AudioSystem (7 channels), SaveSystem, CareerSystem,
│   │                     # PhysicsCollision, TouchControls (auto-hide desktop + outer dark-glass HUD)
│   ├── combat/           # CombatEngine (moves, reversals, stamina, hit-stop, slow-mo replay, weapons, DQ),
│   │                     # AISystem (tag cooperation, pin breakups, ladder/table/weapon logic), moves.ts
│   ├── characters/       # CharacterSystem (29-bone GLB loader, 4 FACS morph targets, matte skin PBR, 4 skins),
│   │                     # AnimationSystem (verified MakeHuman bone math, natural guard/menu_idle/walk/rope_enter)
│   ├── arenas/           # ArenaSystem (7 venues, 5-layer InstancedMesh humanoid crowd, ZERO CapsuleGeometry,
│   │                     # camera flashes, overhead SpotLight, dark upper rafters, pyro, Titantron)
│   ├── presentation/     # EntranceSystem (continuous 6-stage ramp -> steps -> ropes -> ring traversal),
│   │                     # EventsSystem (7 Live Shows/PPV, 7 4K posters, Iron Case cash-in)
│   ├── multiplayer/      # MultiplayerClient (LAN/self-hosted WS room sync, hot-tag events, reconnect)
│   ├── packs/            # AssetPackManager (SHA256 verification, Cache API persistence, storage stats)
│   ├── data/             # rosterData.json (22 stars + 6 officials), matchTypes.ts (22 matches + 7 arenas)
│   ├── ui/               # UIManager (5-card Console Main Menu, 4-Step Match Wizard, Career & Modes hub,
│   │                     # Locker Room hub, 7-channel Audio Mixer, Pause/Victory overlays)
│   └── styles/main.css   # Responsive safe-area landscape CSS + compact outer dark-glass touch controls
├── server/               # Authoritative WS server + Dockerfile + render.yaml + railway.json
├── tools/                # generate_assets.py, generate_audio.py (FFT DSP + ffmpeg),
│                         # generate_brand_and_posters.py, build_asset_packs.py
├── public/assets/        # 28 rigged GLBs, 66 alternate skin JPGs, 49 mastered MP3s,
│                         # metallic brand kit (PNG+SVG), 7 event posters, packs-manifest.json
├── asset-packs/          # 6 modular downloadable HD packs (134.97 MiB, SHA256 verified)
├── android/              # Capacitor 7 Android 12–16 project (keystore.properties / env signing)
├── release/              # Versioned APKs & AABs (v1.0.0, v1.1.0, v2.0.0)
└── tests/                # Vitest unit tests, WS multiplayer tests, Playwright WebGL2 E2E + video
```

---

## 3. Key v2.0.0 Architectural Upgrades

- **Humanoid Instanced Crowd (`src/arenas/ArenaSystem.ts`):** Eliminates primitive capsules completely; renders 5 synchronized `InstancedMesh` buffers (`crowdTorso`, `crowdHead`, `crowdHair`, `crowdArmL`, `crowdArmR`) + `crowdFlashes` (`PlaneGeometry` camera flashes) with cheering wave animations synchronized to match hype.
- **Verified Skeletal Pose Math (`src/characters/AnimationSystem.ts`):** Derived directly from MakeHuman `rig.game_engine.json` rest vectors (`lowerarm_l` negative `ry` bends forearm cleanly inward; `menu_idle` relaxes upper arms at sides; `step_climb` and `rope_enter` drive continuous ramp-to-ring traversal).
- **Continuous 6-Stage Entrance Pipeline (`src/presentation/EntranceSystem.ts`):** Moves wrestlers smoothly along waypoints from `z = -19.2` (stage) → `z = -5.6` (ramp end) → steel steps → ring apron → stepping through ropes with rope bounce audio → corner turnbuckle pose, with zero teleportation.
- **7-Channel WebAudio Mixer (`src/engine/AudioSystem.ts`):** Routes `theme_*` tracks to `entranceMusic`, menu/victory loops to `music`, impacts/weapons to `sfx`, ref/announcer cadence to `announcer`, stadium ambience/chants to `crowd`, broadcast stingers to `commentary`, and UI feedback to `menu`.
- **Desktop Auto-Hide + Outer-Corner Multi-Touch (`src/engine/TouchControls.ts`):** `shouldShowTouchOverlay()` detects touch devices (`pointer: coarse` / `maxTouchPoints`) and automatically hides touch overlays on desktop/laptop unless toggled on in Settings or Pause, keeping the ring center 100% clear.
