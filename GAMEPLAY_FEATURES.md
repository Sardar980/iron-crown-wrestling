# GAMEPLAY FEATURES — IRON CROWN: WRESTLING REVOLUTION

---

## 1. Animation-Driven Wrestling Combat System
- **Striking Combos**: Punches (`jab_punch`), European forearm elbows (`forearm_elbow`), roundhouse kicks (`heavy_kick`), high knees (`knee_strike`), running clotheslines (`clothesline`), and missile dropkicks (`dropkick`).
- **Context & Directional Grapples**: Scoop body slam, delayed vertical suplex, bridging German suplex, snap DDT, tornado DDT, swinging neckbreaker, Double-A spinebuster, sit-out powerbomb, and thunder chokeslam — with **weight-ratio checks** preventing unrealistic lifts by light high-flyers against fresh super-heavyweights.
- **Ring Positioning & Aerial Offense**: Irish whip (`irish_whip`) with elastic rope rebound (`rope_rebound`), corner turnbuckle splashes (`corner_splash`), climbable top-rope diving attacks (`top_rope_elbow`), and high-flyer springboard attacks (`springboard_cutter`).
- **Pinfall, Kickout & Submission Mechanics**: Referee AI tracks active covers and delivers timed 1–2–3 counts with mat slaps; pinned athletes fight back via the live Kickout Meter; submission holds trigger an interactive Submission Tug-of-War meter.
- **Reversals & Counters**: Every move has an explicit `reversalWindow`; hitting Reverse during the golden flash counter-attacks the opponent, cancels incoming damage, grants +15 Momentum, and triggers commentary.
- **Signatures & Unique Finishers**: Building Momentum to 75% unlocks the wrestler's Signature Move; 100% unlocks their devastating unique Finisher with camera shake, crowd pop, and broadcast callout.
- **Stamina, Health & Visual Damage**: Sprinting and heavy slams consume stamina; progressive damage lowers toughness recovery and increases realistic skin sweat sheen + impact flash feedback.

## 2. Interactive Ringside & Weapons
- **Steel Chairs**: Pick up at ringside, carry into the ring, swing for heavy damage (`chair_shot`), track durability, and enforce DQ warnings/disqualifications in standard rules matches.
- **Wooden Tables**: Set up in-ring or at ringside; slamming or hitting a finisher near a standing table smashes it cleanly (`table_break`) and awards instant victory in Tables Matches.
- **Climbable Steel Ladders**: Stand up under the suspended Iron Crown Championship, climb rungs to the top, and unhook the championship belt to win Ladder Matches (opponents can knock climbers off!).
- **Barricades, Ring Steps & Breakable Announce Table**: Full ringside fighting; whipping or slamming opponents into barricades or the broadcast announce table triggers collision damage and smashes the announce table.

## 3. Cinematic Wrestler Entrances (6 Distinct Styles)
1. **Champion Entrance** (belt worn on waist, regal cadence, gold/custom spotlights & pyro)
2. **Intimidating Heavyweight Entrance** (heavy stomp, flame/red pyro)
3. **High-Energy Entrance** (athletic sprint/hops, cyan/gold sparks)
4. **Technical Master Entrance** (measured focus, laser sweep lighting)
5. **Female Superstar Entrance** (spotlight choreography, camera sweep)
6. **Tag-Team Synchronized Entrance** (both partners walk down ramp and pose simultaneously)
- Includes live animated LED Titantron, wrestler entrance themes, ring announcer callouts, optional stage dancers/performers, reactive crowd, and instant **Skip Entrance**.

## 4. Career, Story, Creation & Progression Modes
- **Career Mode**: Men's, Women's, or Tag Career with weekly cards, Attribute Training Gym (+Power/Speed/Technical/Stamina/Toughness/Charisma), Reputation, Fans, Rivalries with escalating Heat, Title Shots every 4th week, and tier progression (*Rookie Circuit* → *Iron Crown Legend*).
- **Championship Journey, Women's Championship Journey & Tag Team Career**: Multi-stage story ladders culminating in title matches.
- **Sovereign of the Ring Tournament**: 8-superstar knockout bracket (Quarterfinals → Semifinals → Final).
- **Training Academy & Practice Mode**: Live 4-step guided in-ring tutorial + full-finisher sandbox practice ring.
- **Wrestler Creation Studio (CAW)**: Custom name, nickname, division/gender, anatomical base rig, height, weight, gear accent color, wrestling style, entrance style, signature/finisher names, and stats saved persistently to the playable roster.
- **Title History, Achievements & Save/Load**: Persistent tracking across 5 official Iron Crown Championships, 8 Achievements, unlockable superstars (*Bram Lindqvist*, *Elena Novak*), Autosave, and 3 Manual Save Slots.

## 5. Offline, Local 2P, Wi-Fi/LAN & Online Multiplayer
- **Offline**: Single-player vs style-aware AI (4 difficulties: Rookie, Pro, Champion, Legend) + Local 2-Player (keyboard/dual gamepad).
- **LAN & Online (`server/src/index.mjs`)**: 2–4 player rooms, 6-character private invite codes, Quick Matchmaking queue, player wrestler/ready sync, session recovery via `reconnectToken`, and server-authoritative anti-cheat protections (rate limiting, movement clamping, unauthorized HP-jump rejection).
