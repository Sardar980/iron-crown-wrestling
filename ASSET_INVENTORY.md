# ASSET INVENTORY — IRON CROWN: WRESTLING REVOLUTION
### Genuine 3D Models, PBR Textures & Original Audio Library (Zero Padding / Zero Unauthorized IP)

All human character meshes derive from **CC0 1.0 Public Domain** MakeHuman/MPFB2 anatomical assets (`tools/mpfb_cache/LICENSE.ASSETS.md`). All wrestler identities, attire textures, arena graphics, entrance music tracks, sound effects, and voice callouts are 100% original creations by **Mobeen Digital Solutions**.

---

## 1. Rigged 3D Human Character Models (`public/assets/models/*.glb`)

Every `.glb` contains a uniquely morphed anatomical human body mesh (26,756 tris) + sculpted 3D hair mesh (672 tris) = **27,428 triangles**, **23 skeletal bones**, embedded **1024×1024 PBR Albedo** and **512×512 PBR MetallicRoughness** maps (~1.2 MB per character, **30.98 MB total** for 26 characters).

### Male Wrestling Roster (14 Original Superstars)
| # | File | Name | Nickname | Division / Archetype | Style |
| :- | :--- | :--- | :--- | :--- | :--- |
| 1 | `vektor-kron.glb` | Vektor Kron | The Iron Sovereign | Heavyweight Champion | Powerhouse |
| 2 | `marcus-vance.glb` | Marcus Vance | Titan | Heavyweight Powerhouse | Powerhouse |
| 3 | `darius-cole.glb` | Darius Cole | The Wrecking Ball | Heavyweight Brawler | Powerhouse |
| 4 | `bram-lindqvist.glb` | Bram Lindqvist | The Mountain | Legendary Icon (Unlockable) | Powerhouse |
| 5 | `julian-mercer.glb` | Julian Mercer | The Surgeon | Intercontinental Champion | Technical |
| 6 | `kenji-takahashi.glb` | Kenji Takahashi | Black Lotus | Technical Striker | Technical |
| 7 | `rafael-delgado.glb` | Rafael Delgado | El Maestro | Submission Specialist | Submission |
| 8 | `zane-morales.glb` | Zane Morales | Aero | High-Flyer | High-Flyer |
| 9 | `devon-carter.glb` | Devon Carter | Flashpoint | Rising Star | High-Flyer |
| 10 | `tariq-al-mansoor.glb` | Tariq Al-Mansoor | Scorpion | Rising Star | Technical |
| 11 | `jax-holloway.glb` | Jax Holloway | Thunder | Tag Team (*Iron Syndicate*) | Powerhouse |
| 12 | `rico-vega.glb` | Rico Vega | Lightning | Tag Team (*Iron Syndicate*) | High-Flyer |
| 13 | `callum-macleod.glb` | Callum MacLeod | Grim | Tag Team (*Highland Guard*) | Powerhouse |
| 14 | `owen-macleod.glb` | Owen MacLeod | Ironclad | Tag Team (*Highland Guard*) | Technical |

### Complete Female Wrestling Division (8 Original Superstars)
| # | File | Name | Nickname | Division / Archetype | Style |
| :- | :--- | :--- | :--- | :--- | :--- |
| 15 | `valeria-sterling.glb` | Valeria Sterling | The Empress | Women's World Champion | Technical |
| 16 | `nadia-volkov.glb` | Nadia Volkov | Valkyrie | Female Powerhouse | Powerhouse |
| 17 | `sora-hayashi.glb` | Sora Hayashi | Neon Blade | Female High-Flyer | High-Flyer |
| 18 | `camila-reyes.glb` | Camila Reyes | La Reina | Female Submission Master | Submission |
| 19 | `brianna-brooks.glb` | Brianna Brooks | Apex | Women's Tag (*Crown Queens*) | Technical |
| 20 | `tessa-brooks.glb` | Tessa Brooks | Tempest | Women's Tag (*Crown Queens*) | High-Flyer |
| 21 | `amara-okafor.glb` | Amara Okafor | Obsidian | Women's Tag (*Shadow Valkyries*) | Powerhouse |
| 22 | `elena-novak.glb` | Elena Novak | Frost | Women's Tag (*Shadow Valkyries*, Unlockable) | Submission |

### Official Show Personnel (4 Rigged Models)
| # | File | Name | Role |
| :- | :--- | :--- | :--- |
| 23 | `ref-callahan.glb` | Mike Callahan | Ring Referee (Striped uniform) |
| 24 | `announcer-claire.glb` | Claire Sinclair | Ring Announcer (Formal attire) |
| 25 | `performer-stage-f.glb` | Stage Performer | Optional Entrance Stage Dancer/Performer |
| 26 | `manager-suit.glb` | Victor Hale | Ringside Manager / Personality |

---

## 2. Arena PBR Textures (`public/assets/textures/`)
- `ring_canvas.jpg` (1024×1024 woven wrestling canvas with Iron Crown center medallion & boot scuff wear)
- `ring_apron.jpg` (1024×256 gold/crimson Iron Crown broadcast ring apron banner)
- `ringside_mat.jpg` (512×512 tiled protective ringside rubber mat)
- Procedural runtime canvas textures for animated LED Titantron walls, stadium crowd signs, and Steel Cage / Iron Hell Cell steel mesh.

---

## 3. Original Audio Library (`public/assets/audio/*.mp3` — 49 Tracks, 5.50 MB)
- **19 Original Entrance & Menu Themes**: `theme_sovereign`, `theme_titan`, `theme_brawler`, `theme_legend`, `theme_technical`, `theme_lotus`, `theme_maestro`, `theme_aero`, `theme_flashpoint`, `theme_scorpion`, `theme_syndicate`, `theme_highland`, `theme_empress`, `theme_valkyrie`, `theme_neon`, `theme_reina`, `theme_queens`, `theme_shadows`, `menu_theme`, plus `victory_fanfare`.
- **4 Dynamic Crowd Layers**: `crowd_ambience`, `crowd_cheer`, `crowd_boo`, `crowd_nearfall`.
- **14 Physical Wrestling & UI SFX**: `bell_ring`, `punch_hit`, `kick_hit`, `body_slam`, `mat_thud`, `rope_bounce`, `chair_hit`, `table_break`, `ladder_hit`, `finisher_impact`, `reversal_whoosh`, `pyro_boom`, `ui_click`, `ui_confirm`.
- **11 Broadcast Voice Callouts**: Referee counts (`ref_1`, `ref_2`, `ref_3`), Ring Announcer (`announcer_intro`, `announcer_champion`, `announcer_winner`), Commentary (`comm_big_move`, `comm_finisher`, `comm_nearfall`, `comm_weapon`, `comm_reversal`).

---

## 4. Size Transparency & Optional Content Pack Architecture
Zero duplicate files, zero empty assets, and zero artificial padding are used anywhere in this project. All 26 high-detail anatomical `.glb` rigs, PBR textures, and 49 compressed MP3 audio tracks total **~37.3 MB** uncompressed in `dist/`, resulting in a lean, fast-installing Android APK/AAB with clean support for optional external HD texture/audio packs without bloating the base store download.
