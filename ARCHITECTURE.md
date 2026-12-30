# ARCHITECTURE — IRON CROWN: WRESTLING REVOLUTION v1.1.0

## 1. Engine Selection & Rationale
- **Selected Stack:** TypeScript 5 + Three.js (`0.175.0`, WebGL2 ACES Filmic PBR) + Capacitor 7 Android Native Shell (`minSdkVersion 31`, `targetSdkVersion 36`) + Node.js (`ws`) Authoritative Multiplayer Server.
- **Technical Feasibility in Build Environment:** Unity and Unreal Engine binaries are not installed in the Linux build VM, while Node.js 22, Python 3.12, OpenJDK 21, and Android SDK Platform 36 / Build-Tools 35.0.0 are natively installed. Three.js WebGL2 inside Capacitor 7 compiles deterministic real-time 3D PBR Android APKs/AABs with zero native `.so` ABI fragmentation and hardware-accelerated Mali/Adreno WebGL2 rendering.

---

## 2. Clean Modular Folder Layout

```text
/home/antigravity/iron-crown-wrestling/
├── src/
│   ├── engine/               # Core runtime, physics, audio, save, career, multi-touch
│   │   ├── GameEngine.ts     # Main loop, WebGL context recovery, 30/60 FPS cap, dyn-res
│   │   ├── PhysicsCollision.ts # Ring deck, rope rebound, barricade, 5 weapon types
│   │   ├── AudioSystem.ts    # 6-channel WebAudio mixer + spatial pan + first-touch unlock
│   │   ├── SaveSystem.ts     # Persistent profile, 3 slots, hardware quality auto-detect
│   │   ├── CareerSystem.ts   # Career, 6 titles, Iron Case, journeys, tournaments, outfits
│   │   └── TouchControls.ts  # Simultaneous multi-touch (pointerId tracking) + drag editor
│   ├── combat/               # Wrestling combat simulation & AI
│   │   ├── CombatEngine.ts   # Hit-stop, slow-mo finisher replay, 2.9 near-fall zoom, 2v2/3v3 tag
│   │   ├── AISystem.ts       # Difficulty-scaled AI, hot tags, pin breakups, weapon usage
│   │   └── moves.ts          # 27+ moves incl. Kendo, Sledgehammer, Double-Team, Finishers
│   ├── characters/           # 3D human characters, 29-bone rigging & procedural animation
│   │   ├── CharacterSystem.ts # GLB loader, 4 outfit skin swapper, 4 FACS morphs, 6 belts, pompoms
│   │   └── AnimationSystem.ts # 29-bone (body + 6 finger grip) clips, ref slide, cheerleaders
│   ├── arenas/               # 7 living arenas & interactive props
│   │   └── ArenaSystem.ts    # Weekly TV, Grand Crown Stadium, Gala, Hardcore, Cage/Cell, spark VFX
│   ├── presentation/         # Broadcast show presentation
│   │   ├── EntranceSystem.ts # 6 entrance styles, jacket-to-ring swap, pyro, camera cuts
│   │   └── EventsSystem.ts   # Live Show Calendar, 7 Posters, Backstage Promos, Iron Case Cash-In
│   ├── multiplayer/          # Network client
│   │   └── MultiplayerClient.ts # 1v1, 2v2 & 3v3 WebSocket client, team sync, reconnectToken
│   ├── packs/                # Modular downloadable content architecture
│   │   └── AssetPackManager.ts # Manifest loader, SubtleCrypto SHA256 verify, Cache API, storage UI
│   ├── ui/                   # Complete interactive UI screens & HUD
│   │   └── UIManager.ts      # 16 screens (Splash, Menu, Events, Posters, Packs, Gear Studio, MP...)
│   ├── data/                 # Structured roster (22 + 6 officials) & match/arena rules
│   ├── types/                # Strict TypeScript domain contracts
│   └── styles/               # Android notch/punch-hole safe-area CSS (`env(safe-area-inset-*)`)
├── server/                   # Authoritative Node.js WebSocket server (2-6 players)
│   ├── src/index.mjs         # Room codes, 2v2/3v3 team balance, tag_event, anti-cheat, /health
│   ├── Dockerfile            # Production container image
│   ├── render.yaml           # Render.com deployment blueprint
│   └── railway.json          # Railway deployment config
├── asset-packs/              # 6 independently downloadable SHA256-verified HD content packs
├── public/assets/            # Base bundled GLBs (28), alt skins (66), audio (49), brand kit, posters
├── tools/                    # Reproducible asset, audio, 3D portrait, poster & pack build pipelines
├── tests/                    # Vitest unit, 2v2/3v3 multiplayer integration & Playwright WebGL2 E2E
└── android/                  # Capacitor 7 Android 12-16 Gradle project + keystore.properties.example
```

---

## 3. Mid-Range Android Optimization (4–8 GB RAM, Mali GPUs)
- **Hardware Auto-Detection (`SaveSystem.ts`):** Probes `deviceMemory` and `hardwareConcurrency` on first launch to select `low`, `medium`, `high`, or `ultra` defaults.
- **Thermal Frame Cap & Dynamic Resolution (`GameEngine.ts`):** Supports a `30 FPS / 60 FPS` cap and automatically scales WebGL pixel ratio (`0.72x–1.0x`) if rolling 30-frame average drops below 24 FPS.
- **Instanced Crowd & Shadow Culling (`ArenaSystem.ts`):** Hundreds of animated spectators render in a single `THREE.InstancedMesh` draw call; distant/low-preset shadows and stage performers are toggleable.
- **WebGL Context Loss Recovery (`GameEngine.ts`):** Handles `webglcontextlost` (prevents default crash and pauses simulation) and `webglcontextrestored` (reapplies quality state and resumes cleanly).
