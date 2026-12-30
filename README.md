# IRON CROWN: WRESTLING REVOLUTION
### CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS

A premium, realistic 3D professional wrestling game built for **Android 12–16** (`minSdk 31`, `targetSdk 36`, `compileSdk 36`) with anatomically sculpted 23-bone rigged male and female human wrestlers, cinematic arena entrances, deep wrestling combat, interactive ringside weapons, 21 playable match types, career & story progression, and real-time offline/LAN/online multiplayer.

---

## Core Highlights

- **Photorealistic Rigged Human Roster (22 Original Wrestlers + 4 Show Officials)**: Built from CC0 1.0 MakeHuman/MPFB2 anatomical human topology (~27,428 triangles per character, 23-bone skeletal rig, 1024×1024 PBR skin/attire albedo + roughness/metallic maps, realistic hair, facial features, beards/makeup, tattoos, and wrestling attire — zero cartoon or toy-like characters, zero unauthorized WWE IP).
- **Complete Women's Wrestling Division**: 8 original female superstars, 2 female tag teams (*Crown Queens* & *Shadow Valkyries*), Women's World & Women's Tag Championships, Women's Revolution Gala Arena, and Women's Championship Journey.
- **6 Distinct Cinematic Entrance Styles**: Champion, Intimidating Heavyweight, High-Energy, Technical Master, Female Superstar, and Tag-Team Synchronized entrances with animated LED Titantron, spotlights, pyro particle bursts, entrance music, ring announcer introductions, optional stage performers, and Skip Entrance.
- **Complete Wrestling Combat System**: Strikes (punches, elbows, kicks, knees, clotheslines, dropkicks), directional & weight-aware grapples (body slam, vertical/German suplex, powerbomb, chokeslam, spinebuster, DDT variations, neckbreaker), Irish whip, rope rebound, corner & top-rope diving attacks, springboard strikes, submission tug-of-war, pinfall & kickout meter, reversal windows, stamina, momentum, signatures, and unique finishers.
- **Interactive Ringside & Weapons**: Steel chairs, breakable wooden tables, climbable steel ladders, ringside barricades, steel ring steps, breakable announce table, tensioned flexing ropes, turnbuckles, Steel Cage, and enclosed Iron Hell Cell.
- **21 Playable Match Types**: 8 Standard Matches + 13 Special Matches, each with dedicated rules, win conditions, and arena configurations.
- **Career, Story & Creation Modes**: Career Mode (attribute training gym, rivalries, reputation, fans, title shots), Championship Journey, Women's Championship Journey, Tag Team Career, 8-Wrestler Sovereign of the Ring Tournament, Training Academy, Practice Mode, Wrestler Creation Studio (CAW), Title History, Achievements, and 3 Manual Save Slots + Autosave.
- **Offline, LAN & Online Multiplayer**: Local 2-Player mode + real Node.js WebSocket authoritative multiplayer server (`server/src/index.mjs`) with Wi-Fi/LAN rooms, 6-char private invite codes, Quick Matchmaking, ready sync, reconnection tokens, and anti-cheat validation.

---

## Project Structure

```
/home/antigravity/iron-crown-wrestling/
├── src/
│   ├── main.ts                     # App entry, Capacitor Android landscape & lifecycle setup
│   ├── types/game.ts               # Core TypeScript domain models
│   ├── data/
│   │   ├── rosterData.json         # 22 original wrestlers + 4 show officials
│   │   ├── moves.ts                # Complete wrestling move catalog & timings
│   │   └── matchTypes.ts           # All 21 match types, 6 arenas, 5 championships
│   ├── engine/
│   │   ├── GameEngine.ts           # WebGL2 PBR orchestrator & broadcast camera
│   │   ├── CharacterSystem.ts      # GLB loader, skeleton cloning, belts, PBR sweat/damage
│   │   ├── AnimationSystem.ts      # 23-bone procedural skeletal animation blender
│   │   ├── ArenaSystem.ts          # 3D ring, ropes, Titantron, pyro, cages, animated crowd
│   │   ├── EntranceSystem.ts       # 6 cinematic entrance styles & camera choreography
│   │   ├── CombatEngine.ts         # Full wrestling rules, combat, pinfall, submission, LMS
│   │   ├── PhysicsCollision.ts     # Ring, apron, barricades, ropes, weapons, tables, ladders
│   │   ├── AISystem.ts             # Style-driven AI across 4 difficulty tiers
│   │   ├── AudioSystem.ts          # Spatial WebAudio with 6 independent volume channels
│   │   ├── CareerSystem.ts         # Career, Journeys, Tournaments, CAW, Title History
│   │   ├── SaveSystem.ts           # Autosave, 3 manual slots, JSON export/import
│   │   ├── TouchControls.ts        # Virtual joystick, draggable HUD editor, gamepad/2P
│   │   └── MultiplayerClient.ts    # LAN/Online WebSocket client
│   ├── ui/UIManager.ts             # Complete broadcast UI, menus & in-match HUD
│   └── styles/main.css             # Responsive landscape styling
├── server/src/index.mjs            # Authoritative Node.js WebSocket multiplayer server
├── tools/
│   ├── generate_assets.py          # CC0 MakeHuman anatomical GLB & PBR texture pipeline
│   └── generate_audio.py           # Original entrance themes, SFX, crowd & voice generator
├── public/assets/                  # Built 26 GLBs, arena textures & 49 MP3 audio tracks
├── android/                        # Capacitor 7 native Android 12-16 Gradle project
└── tests/                          # Vitest unit tests, live MP tests & Playwright E2E
```

---

## Commands

```bash
# Development server
npm run dev

# Build production web bundle
npm run build

# Regenerate 3D anatomical GLBs & original audio library
npm run assets:build
npm run audio:build

# Run Multiplayer WebSocket server (default port 8787)
npm run server

# Run automated QA suites
npm test          # Vitest unit tests
npm run test:mp   # Live WebSocket multiplayer server integration tests
npm run test:e2e  # Headless Chromium WebGL2 visual & gameplay E2E tests

# Build Android APK & AAB
npm run android:sync
cd android && ./gradlew assembleDebug assembleRelease bundleRelease
```

---

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Engine selection evaluation & system architecture
- [ASSET_INVENTORY.md](./ASSET_INVENTORY.md) — Complete 3D model, texture, and audio inventory + CC0 licensing
- [GAMEPLAY_FEATURES.md](./GAMEPLAY_FEATURES.md) — Combat mechanics, weapons, entrances, career & multiplayer features
- [MATCH_MODES.md](./MATCH_MODES.md) — All 21 playable match types & rules specification
- [TEST_REPORT.md](./TEST_REPORT.md) — Automated QA, visual verification & PASS/FAIL/NOT TESTED matrix
- [BUILD_REPORT.md](./BUILD_REPORT.md) — Android 12–16 APK/AAB build sizes, SHA256 checksums & signing status
