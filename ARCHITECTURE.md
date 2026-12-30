# ARCHITECTURE — IRON CROWN: WRESTLING REVOLUTION
### Mobeen Digital Solutions • Engine Evaluation & System Design

---

## 1. Environment Inspection & Engine Evaluation

Before architecture design, the build environment (Ubuntu 24.04 x86_64, 4 vCPU, 15 GB RAM, 83 GB free disk, headless CPU without dedicated GPU) was audited for installed engines and Android build toolchains:

| Engine | Availability in Environment | Android 12–16 Feasibility | Visual Verification & CI | Decision |
| :--- | :--- | :--- | :--- | :--- |
| **Unity** | Not installed | Requires multi-GB Unity Editor + Android module + interactive license activation | Not feasible headless without license | Rejected |
| **Unreal Engine** | Not installed | Requires 50+ GB + Vulkan GPU shader compiler | Not feasible on headless CPU VM | Rejected |
| **Godot 4** | Not installed | Requires downloading export templates (~1 GB); no hardware GPU in VM limits headless visual QA | Limited software rendering in CI | Rejected |
| **Three.js (WebGL2 PBR) + TypeScript + Capacitor 7 Android** | Preinstalled Node 22, Android SDK 34/35/36, Build-Tools 35.0.0, Java 21, Gradle, Chromium/Playwright | Native Android APK & AAB (`minSdk 31`, `targetSdk 36`) using hardware-accelerated Chromium WebGL2 on Android 12–16 | Full headless WebGL2 visual rendering & E2E screenshot verification | **Selected** |

No unavailable engine features are mocked or claimed. Every 3D mesh, skeletal rig, PBR material, animation, combat state machine, audio track, multiplayer server packet, and Android binary is genuinely compiled and tested.

---

## 2. Scalable System Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                    UIManager & TouchControls (HUD)                      │
│  Splash • Menus • 21-Match Builder • Career • CAW • MP Lobby • Settings │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────────┐
│                       GameEngine (WebGL2 PBR)                           │
│  ACES Filmic Tone Mapping • Dynamic Shadows • Broadcast Hard-Cam        │
├─────────────┬──────────────┬──────────────┬──────────────┬──────────────┤
│CharacterSys │ AnimationSys │  ArenaSystem │ EntranceSys  │ AudioSystem  │
│26 GLBs      │ 23-Bone Rig  │ 6 Arenas     │ 6 Styles     │ 6 Channels   │
│SkinnedMesh  │ Smooth Blend │ Inst. Crowd  │ Titantron    │ Spatial Pan  │
│Belts & Sweat│ 45+ Clips    │ Cages & Pyro │ Stage Dance  │ 49 MP3s      │
└─────────────┴──────────────┴──────────────┴──────────────┴──────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────────┐
│                    CombatEngine & MatchRulesEngine                      │
│  Health • Stamina • Momentum • Weight Ratios • Reversals • Pin/Sub/LMS  │
├─────────────────────────────┬───────────────────────────────────────────┤
│       PhysicsCollision      │                 AISystem                  │
│  Ring/Apron/Barricades      │  Powerhouse / Technical / High-Flyer /    │
│  Ropes/Steps/Announce Table │  Submission profiles • 4 Difficulty Tiers │
│  Chairs/Tables/Ladders/Cage │  Tag Partner, Ladder & Cage Objective AI  │
└─────────────────────────────┴───────────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────────┐
│   CareerSystem • SaveSystem • MultiplayerClient ◄──WS──► Node MP Server │
│   Autosave + 3 Slots • Title History • LAN/Online Rooms • Anti-Cheat    │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Photorealistic Character & Asset Pipeline

- **Anatomical Base**: CC0 1.0 MakeHuman/MPFB2 `base.obj` (`body` group: 13,380 vertices, 13,378 quads → 26,756 triangles) plus official macrodetails morph targets (male/female, Caucasian/African/Asian, muscular/athletic/heavyweight/lean) and `rig.game_engine.json` + `weights.game_engine.json`.
- **Skeleton Optimization**: Finger bone weights fold cleanly into `hand_l` / `hand_r`, yielding a **23-bone humanoid skeleton** (`Root`, `pelvis`, `spine_01..03`, `neck_01`, `head`, `clavicle_l/r`, `upperarm_l/r`, `lowerarm_l/r`, `hand_l/r`, `thigh_l/r`, `calf_l/r`, `foot_l/r`, `ball_l/r`) that stays well inside mobile WebGL2 vertex uniform limits even in 6-person & Royal Rumble matches.
- **3D-Projected PBR Texture Baking**: `tools/generate_assets.py` rasterizes the MakeHuman UV space to 3D normalized anatomical coordinates once, then synthesizes 1024×1024 PBR Albedo + 512×512 MetallicRoughness textures per wrestler (skin pores, anatomical muscle shading, eyes/brows/lips, facial hair/makeup, tattoos, tailored trunks/tights/singlets/female athletic & armored gear, knee pads, wrist tape, laced boots) plus sculpted 3D hair meshes skinned to the `head` bone.

---

## 4. Android Mobile Architecture

- **Target SDK**: Android 12 (`minSdkVersion = 31`) through Android 16 (`compileSdkVersion = 36`, `targetSdkVersion = 36`).
- **Orientation & Lifecycle**: `android:screenOrientation="sensorLandscape"` in `AndroidManifest.xml`, Capacitor `@capacitor/screen-orientation` landscape lock, `@capacitor/status-bar` fullscreen immersion, `@capacitor/haptics` impact feedback, and `@capacitor/app` pause/resume handling when backgrounded.
- **Scalable Graphics Presets**: `Low` (1.0x DPR, shadows off, reduced crowd), `Medium` (1.25x DPR, 512px shadow map), `High` (1.6x DPR, 1024px shadow map, volumetric cones), `Ultra` (2.0x DPR, 2048px PCFSoft shadows).
- **Titantron Throttling**: Animated LED Titantron canvas uploads are throttled to ~7 Hz to preserve mobile GPU bandwidth.
