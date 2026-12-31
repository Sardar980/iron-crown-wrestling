# IRON CROWN: WRESTLING REVOLUTION (v2.0.0)
### CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS

**IRON CROWN: WRESTLING REVOLUTION** is an original, realistic 3D professional wrestling game built for **Android 12–16** (API 31–36) and **WebGL2**, featuring 22 anatomically distinct rigged human superstars, 22 playable match types (including TLC, Steel Cage, Iron Hell Cell, Royal Rumble, 2v2/3v3 Tag), 7 dramatic arenas, a 5-card console main menu, a 4-step match wizard, continuous ramp-to-ring entrances, humanoid stadium crowds, and a heavy low-end 7-channel audio system.

- **Live Web Build (Vercel):** https://iron-crown-wrestling.vercel.app
- **GitHub Repository:** https://github.com/Sardar980/iron-crown-wrestling
- **Release Tag:** `v2.0.0` (with preserved backups `backup/v1.0.0`, `v1.0.0`, `backup/v1.1.0`, `v1.1.0`)
- **Android Package ID:** `com.mobeendigitalsolutions.ironcrownwrestling` (`versionCode 3`, `versionName "2.0.0"`, `minSdk 31`, `targetSdk 36`, `sensorLandscape`)

---

## What's New in v2.0.0 (Strict Visual, UI, Crowd, Entrance & Audio Overhaul)

1. **Uncluttered Console UI & 4-Step Match Wizard:**
   - **5-Card Console Main Menu:** Only 5 bold cards (`PLAY`, `MULTIPLAYER`, `CAREER & MODES`, `LOCKER ROOM`, `SETTINGS`) over a dramatic live 3D arena showcase.
   - **4-Step Match Selection Wizard:** Step 1 Category (`Standard` / `Weapons` / `Hardcore` / `Cage & Enclosure` / `Special & Title`) → Step 2 Match Type (22 playable modes, now including **TLC: Tables, Ladders & Chairs**) → Step 3 Wrestler Select (large cards + live gear swap) → Step 4 Arena & Rules → `START MATCH`.
   - **Clean In-Match Ring & Compact Outer HUD:** Touch controls are automatically **hidden on desktop/laptop** (toggleable in Settings or Pause). When active on mobile or toggled on, compact semi-transparent dark-glass buttons sit strictly in the outer bottom-left (virtual joystick) and outer bottom-right corners — keeping the center ring **100% unobstructed**.
2. **Zero Capsule/Pill Crowd Primitives:**
   - Deleted all `CapsuleGeometry` crowd primitives in `src/arenas/ArenaSystem.ts`.
   - Replaced with 5 synchronized `InstancedMesh` layers of seated & standing humanoid spectators (distinct torso/shoulders, head/neck, hair, raising cheering arms) in dark stadium lighting with camera-flash cards, cheering waves, and atmospheric arena haze.
3. **Natural Stances & Continuous Ramp-to-Ring Entrances:**
   - Fixed MakeHuman forearm bone orientation math in `src/characters/AnimationSystem.ts` so every wrestler holds a natural relaxed `menu_idle` stance and tucked boxing/grappling `guard` (eliminating stiff A-poses).
   - Replaced entrance teleportation in `src/presentation/EntranceSystem.ts` with a continuous 6-stage `8.8s` waypoint path: Stage Spawn & Pyro → Walk/Jog Down Ramp with Heroic Tracking Camera → Approach Steel Steps → Climb Steps onto Apron → Duck & Step Through Ropes (with rope bounce SFX) → Walk to Corner & Taunt.
4. **Heavy Low-End Wrestling Audio & 7-Channel Mixer:**
   - Rebuilt all 49 MP3 assets via FFT lowpass/bandpass DSP + `ffmpeg` mastering: meaty low-end punches, deep springboard mat slams, multi-partial bronze ring bells, reverberant steel chair clangs, splintering wooden tables, pyro booms, warm stadium crowd roars/chants, and 5 distinct entrance genres (`heavy_rock`, `dark_organ`, `hiphop_808`, `epic_brass`, `arena_synth`).
   - Disabled robotic `espeak-ng` TTS by default (`announcerVoice: 'stinger_only'`), replacing with authentic mat-slap ref cadence and broadcast brass stingers.
   - Added **7 independent volume sliders** in Settings: Entrance Music, Background Music, Wrestling SFX, Ring Announcer & Referee, Stadium Crowd, Broadcast Stingers, and Menu UI.
5. **Dramatic Arena Lighting & Matte Skin PBR:**
   - Focused overhead ring `SpotLight`, dark upper rafters roof, warm/cool shoulder rim lighting, `FogExp2` haze, and less glossy skin roughness (`0.66 → 0.48`).

---

## Measured Sizes & Strict Engineering Honesty (Zero Fake Padding)

| Metric | Measured Value |
|---|---|
| **Debug APK (sideloadable, v2 signed)** | `42,463,546 bytes` (**40.50 MiB**) |
| **Release APK (unsigned)** | `40,603,979 bytes` (**38.72 MiB**) |
| **Release AAB (unsigned)** | `35,645,090 bytes` (**33.99 MiB**) |
| **Play/APK Download Size (`apkanalyzer`)** | `35,298,981 bytes` (**33.66 MiB** release) / `35,689,080 bytes` (**34.04 MiB** debug) |
| **Installed Base App Size (`dist/` + DEX/res)** | `67,113,628 bytes` (**64.00 MiB** web assets) + ~5.5 MiB DEX/res ≈ **~69.5 MiB** |
| **6 Optional SHA256 HD Content Packs** | `141,524,928 bytes` (**134.97 MiB**, 154 real files) |
| **Total Real Game-Content Footprint** | **~204.5 MiB** (honestly reported; zero dummy files or artificial padding) |
| **16 KB ELF `.so` Alignment** | **NOT APPLICABLE** (`0` `.so` native libraries inside APK) |
| **Online Public Multiplayer** | **NOT READY** (Offline 1v1/2v2/3v3 + Local 2P + Local/LAN WebSocket server verified; no public cloud host provisioned from this VM) |
| **Physical Android Handset Install Test** | **NOT TESTED** (no USB handset/emulator attached in this VM) |

---

## Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) — Engine architecture, modular directories, rendering & networking design
- [ASSET_INVENTORY.md](ASSET_INVENTORY.md) — Per-character vertex/triangle/bone/morph metrics, audio catalog, brand kit, 6 packs & licenses
- [GAMEPLAY_FEATURES.md](GAMEPLAY_FEATURES.md) — Complete moveset, weapons, entrances, career, customization & 7-channel audio
- [MATCH_MODES.md](MATCH_MODES.md) — All 22 playable match modes across 5 categories (including TLC)
- [BUILD_REPORT.md](BUILD_REPORT.md) — Android 12–16 binary audit (`apkanalyzer`, `zipalign`, `apksigner`, SHA256s, signing guide)
- [TEST_REPORT.md](TEST_REPORT.md) — Honest `PASS / FAIL / NOT TESTED / NOT READY` verification report & screenshots/video

---

## Quick Commands

```bash
npm install
npm run dev            # Vite dev server
npm run build          # TypeScript check + production web build
npm test               # Vitest unit test suite (9 tests)
npm run test:mp        # Authoritative WebSocket multiplayer test (1v1/2v2/3v3/reconnect/anti-cheat)
npm run test:e2e       # Playwright WebGL2 E2E + screenshots + gameplay_v2.webm
npm run server         # Run local/LAN multiplayer server on ws://0.0.0.0:8787
npm run android:apk    # Build Android 12-16 Debug & Release APKs
npm run android:aab    # Build Android 12-16 Release AAB
```
