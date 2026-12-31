# GAMEPLAY FEATURES — IRON CROWN: WRESTLING REVOLUTION (v2.0.0)
### CREATED BY SARDAR MOBEEN • MOBEEN DIGITAL SOLUTIONS

## 1. Roster & Character Customization
- **22 Original Playable Superstars** (14 Men's Division + 8 Women's Division, including Men's & Women's Tag Teams, Heavyweight Champions, Technical Specialists, High-Flyers, Submission Experts, Legends, and Rising Stars) + **6 Show Officials** (Referee, Ring Announcer, Ringside Manager, Security, Male & Female Stage Cheerleaders).
- **Zero Unauthorized IP:** 100% original fictional names, likenesses, themes, brand logos, and event titles (verified via automated trademark scan in `tests/unit/engine.test.ts`).
- **4 Selectable Outfits per Wrestler (88 total looks):** Default Ring Gear, Grand Crown PPV Gear, Street Hardcore Gear, and Entrance Jacket/Robe — visibly applied in Locker Room, Entrances, and Matches, and persisted between sessions.
- **Create-A-Wrestler (CAW) Studio:** Custom name, nickname, gender/division, anatomical head/body rig, attire style, height, weight, gear color, wrestling style, entrance style, signature/finisher names, and stat sliders.

## 2. Combat Mechanics (27+ Playable Moves)
- **Strikes & Combos:** Quick Jab, Heavy Hook, Roundhouse Kick, Forearm Smash, Knee Lift, Elbow Strike, Big Boot, Running Clothesline, Running Dropkick.
- **Context Grapples & Throws:** Vertical Suplex, German Suplex, Powerbomb, Body Slam, DDT, Neckbreaker, Chokeslam, Spinebuster, Irish Whip (with rope rebound & corner turnbuckle stun).
- **Aerial & Rope Attacks:** Top-Rope Elbow Drop, Diving Crossbody, Springboard Forearm.
- **Submissions & Pinfalls:** Sleeper/Sharpshooter/Armbar submission mini-game, sliding referee pinfall count (1-2-3), 2.9 near-fall dramatic camera zoom, kick-out resistance mini-game.
- **Defense, Momentum & Finishers:** Timing-based Reversal/Counter flash window, Stamina & dynamic sweat sheen, Signature moves (75% momentum), Unique Finishers (100% momentum) with **Slow-Mo Finisher Instant Replay** and hit-stop freeze frames.
- **Tag-Team Mechanics:** Partner hot tags (`Q` / `TAG`), AI teammate pin breakups, and Double-Team Doomsday finishers.

## 3. Interactive Ringside & 5 Weapon Types
- **Steel Chairs, Breakable Wooden Tables, Climbable Ladders (suspended title grab mini-game), Kendo Sticks (splinter VFX), and Heavy Sledgehammers**, plus Breakable Announce Table, Steel Ring Steps, Ring Posts, Turnbuckles, and Barricade slams.
- Weapons obey match DQ rules (`disqualification: true` triggers referee warnings & DQ; No-DQ/Hardcore/TLC/Weapons matches allow full weapon usage).

## 4. Continuous Entrances & Broadcast Presentation
- **6 Distinct Entrance Styles** (`champion`, `heavyweight`, `high_energy`, `technical`, `female_superstar`, `tag_team`) with zero teleportation: Stage Pyro → Continuous Ramp Walk with Tracking Camera → Steel Steps Climb → Duck/Step Through Ropes → Corner Taunt.
- **7 Arenas:** Iron Pulse Weekly Arena (TV flagship), Grand Crown Stadium (mega outdoor stadium), Iron Crown Championship Arena, Steel Cage Enclosure, Iron Hell Cell Arena, Women's Revolution Gala, and Underground Hardcore Pit.
- **Living Stadium Crowd:** Seated & standing low-poly humanoid spectators with distinct heads, shoulders, hair, and raising cheering arms + camera flashes + cheering waves (ZERO capsule primitives).
- **Stage Cheerleaders & Championships:** Toggleable pompom stage performers, 6 Championships with physical 3D entrance belts, victory celebrations, post-match interviews, and **Iron Case Briefcase Cash-In** after title bouts.

## 5. 7-Channel Heavy Low-End Audio Engine (v2.0.0)
- **49 Mastered MP3 Assets** across 5 distinct entrance genres (`heavy_rock`, `dark_organ`, `hiphop_808`, `epic_brass`, `arena_synth`), deep low-end punch/kick/slam/mat/chair/table/ladder/pyro SFX, bronze ring bell, warm layered stadium crowd ambience/cheers/boos/chants, and authentic mat-slap ref cadence + broadcast brass stingers.
- **Robotic `espeak-ng` TTS disabled by default** (`announcerVoice: 'stinger_only'`).
- **7 Independent Volume Sliders:** Entrance Music, Background & Menu Music, Wrestling SFX, Ring Announcer & Referee, Stadium Crowd, Broadcast Stingers, and Menu UI.

## 6. Clean Console Navigation & Controls
- **5-Card Main Menu:** `PLAY` (4-Step Match Wizard), `MULTIPLAYER`, `CAREER & MODES` (Career, Live Shows & PPV, Journeys, Sovereign 8-Star Tournament, Training Academy), `LOCKER ROOM` (Gear Studio, CAW, 6 Titles, 4K Poster Gallery, 6 SHA256 HD Asset Packs), and `SETTINGS`.
- **Desktop vs Mobile Touch Controls:** Touch controls auto-hide on desktop/laptop (toggleable in Settings & Pause). Mobile/Touch HUD uses compact semi-transparent dark-glass outer-corner controls with true simultaneous multi-touch and customizable button positions.
