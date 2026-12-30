# IRON CROWN: WRESTLING REVOLUTION (v1.1.0)
### CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS

A full-scale, modular 3D professional wrestling game for **Android 12–16** (`minSdkVersion 31`, `targetSdkVersion 36`, `sensorLandscape`), built with **TypeScript, Three.js (WebGL2 PBR), Capacitor 7, and an authoritative Node.js WebSocket multiplayer server**.

---

## What's New in v1.1.0
- **Clean Modular Architecture:** Separated into `src/engine/`, `src/combat/`, `src/characters/`, `src/arenas/`, `src/presentation/`, `src/multiplayer/`, `src/packs/`, `server/`, `asset-packs/`, and `android/`.
- **28 Upgraded Realistic 3D Human Models:** 22 original male & female wrestlers + 6 show officials (`14,877` vertices / `27,428` triangles each, **29 bones** including hand/finger grip bones, **4 real glTF 2.0 facial morph targets** — `roar_angry`, `pain_sell`, `blink`, `victory_smile` — socket-aligned iris/sclera/cornea specular highlights, unique 3D sculpted face morphs, tangent-space normal maps, dynamic sweat sheen, and **66 selectable alternate outfit skins** across 4 variants per superstar).
- **Grand Show Presentation & Live Event Calendar:** **Iron Pulse Weekly Arena** (red/blue TV flagship), **Grand Crown Stadium** (75,000-capacity open-air stadium with canopy trusses, searchlights, and fireworks), Women's Revolution Gala, Underground Hardcore Arena, Steel Cage & Iron Hell Cell, animated **male & female stage cheerleaders with pompoms** (toggleable in Settings), **6 physical 3D championship belts** (adding Hardcore Championship), **Original "Iron Case" Briefcase Cash-In** after title matches, hit-stop freeze frames, slow-mo finisher replay, and 2.9 near-fall dramatic zoom.
- **Expanded Hardcore Weapons:** Steel Chairs, Breakable Tables, Climbable Ladders (with suspended title grab mini-game), Breakable Announce Table, Ring Steps, Barricades, **Kendo Stick** (splinter VFX), and **Heavy Sledgehammer** (KO risk & DQ enforcement).
- **Complete Brand Identity Kit & 7 Official 4K Event Posters:** Original metallic 3D IRON CROWN logos (Primary, Horizontal, App Icon, Monochrome, PNG + SVG) + 7 event posters composited from real in-game 3D wrestler renders, viewable in the in-game Poster Gallery.
- **Full Team Multiplayer (1v1, 2v2 & 3v3):** Offline AI teams (hot tags, pin breakups, double-team finishers) + Local 2P; LAN/Wi-Fi 2–6 player rooms verified via automated WebSocket integration tests; production deployment configs (`server/Dockerfile`, `render.yaml`, `railway.json`) ready for self-hosting. *(Online public server status: **NOT READY — Local/LAN verified only** until deployed to a public `wss://` host.)*
- **6 Modular Downloadable Asset Packs (`AssetPackManager`):** `roster_hd`, `arenas_hd`, `audio_broadcast`, `mocap_anims`, `hardcore_pack`, and `events_posters` totaling **134.46 MB (140,991,787 bytes)** of genuine, SHA256-verified optional content with zero fake padding.
- **Android 12–16 & Mid-Range GPU Hardening:** Notch/punch-hole `env(safe-area-inset-*)` layout, simultaneous multi-touch controls, WebGL `webglcontextlost`/`restored` recovery, 30/60 FPS cap, dynamic resolution scaling, and `keystore.properties` release signing support.

---

## Quick Start

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Run production TypeScript + Vite build
npm run build

# Run automated test suites
npm test              # Vitest unit tests (8/8)
npm run test:mp       # 1v1, 2v2 & 3v3 WebSocket multiplayer integration tests
npm run test:e2e      # Playwright WebGL2 E2E & screenshot verification

# Start LAN/Self-Hosted Multiplayer Server (port 8787)
npm run server

# Build Android 12-16 APK & AAB
npm run android:apk
npm run android:aab
```

## Release Artifacts (`release/`)
- `release/iron-crown-wrestling-v1.1.0-debug.apk` — 39.99 MB (APK Signature Scheme v2 debug-signed, ready to sideload for testing)
- `release/iron-crown-wrestling-v1.1.0-release-unsigned.apk` — 38.21 MB (unsigned; sign with your private keystore using `BUILD_REPORT.md` instructions)
- `release/iron-crown-wrestling-v1.1.0-release-unsigned.aab` — 33.60 MB (Play Store Android App Bundle; sign before upload)

*(v1.0.0 is preserved intact at git tag `v1.0.0` and branch `backup/v1.0.0`.)*

## Project Documentation
- [ARCHITECTURE.md](ARCHITECTURE.md) — Modular engine, rendering, physics, combat, multiplayer & Android architecture
- [ASSET_INVENTORY.md](ASSET_INVENTORY.md) — Per-character geometry/bone/morph/texture table, brand kit, posters & 6 asset packs
- [GAMEPLAY_FEATURES.md](GAMEPLAY_FEATURES.md) — Combat system, weapons, customization, entrances, championships & Iron Case
- [MATCH_MODES.md](MATCH_MODES.md) — All 21 playable standard & special match rules and 7 arena venues
- [BUILD_REPORT.md](BUILD_REPORT.md) — Exact APK/AAB sizes, SHA256s, `apkanalyzer`/`zipalign`/`apksigner` audit, 16 KB `.so` status & signing guide
- [TEST_REPORT.md](TEST_REPORT.md) — Honest `PASS / FAIL / NOT TESTED / NOT READY` verification report
