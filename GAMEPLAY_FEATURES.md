# GAMEPLAY FEATURES — IRON CROWN: WRESTLING REVOLUTION v1.1.0

## 1. Realistic Human Roster & Character Customization Studio
- **22 Original Playable Superstars** (14 Men's Division + 8 Women's Division, including 4 Tag Teams) + **6 Show Officials** (Referee, Ring Announcer, Ringside Manager, Arena Security, Female & Male Stage Cheerleaders).
- **Zero Cloned/Plastic Faces:** Sculpted from CC0 MakeHuman/MPFB2 anatomical meshes using 65 distinct facial/head/jaw/cheek/nose/brow/expression morph targets, unique eye colors, battle scars, jawline-contoured facial hair, layered hair, and tangent-space skin normal maps.
- **Live Facial Expressions (4 Real glTF 2.0 Morph Targets):** `roar_angry` (finishers/taunts), `pain_sell` (taking heavy strikes/submissions), `blink` (idle life), and `victory_smile` (celebrations/cheerleaders).
- **Dynamic Sweat Sheen:** Skin PBR roughness dynamically drops as wrestler stamina drains during long matches.
- **4 Selectable Realistic Outfits per Superstar:**
  1. `default` — Default Ring Gear
  2. `ppv_grand_crown` — Grand Crown Stadium / Championship PPV Gear
  3. `street_hardcore` — Street Fight / Hardcore Gear
  4. `entrance_jacket` — Championship Entrance Jacket / Robe (automatically swaps to ring gear when stepping inside the ring!)
- **Customization & Gear Studio (`UIManager.ts`):** Live 3D outfit switcher with **Close-Up Face Inspect** camera + full Create-A-Wrestler (CAW) creator persisted across sessions.

---

## 2. Deep Wrestling Combat Engine (`src/combat/`)
- **Full Wrestling Moveset (27+ distinct moves):** Light/heavy punch & kick combos, context grapples (suplex, vertical/German suplex, powerbomb, body slam, DDT, neckbreaker, chokeslam, spinebuster), dropkick, clothesline, knee/elbow strikes, Irish whip + rope rebound, corner & top-rope diving attacks, springboard moves, submission holds, pinfall + kick-out mini-game, timed reversal counter window, signatures, unique per-wrestler finishers, and **2v2/3v3 Double-Team Doomsday Finisher**.
- **Cinematic Impact Feel:** Hit-stop freeze frames (`hitStopMs`), camera shake scaled by impact, **Slow-Motion Finisher Instant Replay** (with HUD indicator and toggle in Settings), **2.9 Near-Fall Dramatic Zoom**, and sliding referee 1-2-3 pinfall count + victory hand-raise.
- **2v2 & 3v3 Team Logic:** Legal/corner partner tracking, manual & AI hot tags (`Q` / `TAG/TGT`), automatic partner pin breakups, and double-team finishers when near an allied corner.

---

## 3. Interactive Ringside Weapons & Rules
- **5 Fully Interactive Weapons:** Steel Chairs, Breakable Tables, Climbable Ladders (suspended belt grab mini-game), **Kendo Stick** (bamboo splinter particle VFX), and **Heavy Sledgehammer** (high damage + KO risk).
- **Ringside Environment:** Breakable Announce Table, Ring Steps, Barricade slams, Turnbuckles, Ring Ropes.
- **Match Rule Enforcement:** Standard matches issue referee warnings and Disqualification for illegal weapon strikes (instant DQ on Sledgehammer); No-DQ, Tables, Ladder, Hardcore, and Cage/Cell matches allow unrestricted weapon use.

---

## 4. Grand Show Presentation, Championships & Iron Case
- **Live Shows & Event Calendar (`EventsSystem.ts`):** 6 playable scheduled shows (`Iron Pulse Weekly Show`, `Grand Crown: The Biggest Night`, `Women's Revolution`, `Hardcore Domination`, `Championship Night`, `Royal Crown Rumble`) with official event posters, pre-show match cards, backstage promo quotes, and persistent Event Results History.
- **6 Physical 3D Championships:** World Heavyweight, Intercontinental, Tag Team, Women's World, Women's Tag Team, and **Iron Crown Hardcore Championship**. Champions wear physical 3D metallic belts during entrances and raise them in victory celebrations with fireworks and confetti.
- **Original "Iron Case" Briefcase Cash-In:** After any Championship Match concludes, if the Iron Case contract is available, players can trigger an immediate impromptu championship cash-in match directly from the Victory Screen.
- **Stage Cheerleaders & Dancers:** Up to 4 animated male & female stage cheerleaders holding colored pompoms perform coordinated routines during entrances and matches (toggleable in Settings).

---

## 5. Audio System Transparency
- 6 independent volume sliders: Music, Crowd, Commentary, Announcer, Wrestling SFX, Menu UI.
- **Honest Disclosure:** Original entrance themes, crowd ambience, and wrestling impact SFX are custom-synthesized MP3 assets. Commentary and ring announcer voice packs (Female / Male selectable) are **generated synthesized placeholder voice packs (`espeak-ng` TTS)** and are explicitly labeled as such in the Settings UI and documentation — not recorded human voice actors.
