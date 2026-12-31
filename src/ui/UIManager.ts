import type { CombatHudSnapshot } from '../combat/CombatEngine';
import { ARENAS, MATCH_TYPES } from '../data/matchTypes';
import { ACHIEVEMENTS } from '../engine/CareerSystem';
import type { EngineMode, GameEngine } from '../engine/GameEngine';
import { MultiplayerClient, type MpRoomInfo } from '../multiplayer/MultiplayerClient';
import type { EntranceBannerState } from '../presentation/EntranceSystem';
import {
  buildIronCaseCashInMatch,
  buildLiveEventMatch,
  LIVE_SHOW_EVENTS,
  OFFICIAL_POSTERS,
} from '../presentation/EventsSystem';
import type {
  ArenaId,
  DifficultyLevel,
  EntranceStyle,
  GraphicsQuality,
  MatchResultSummary,
  MatchSetupConfig,
  MatchTypeId,
  MatchUiGroup,
  OutfitVariant,
  WrestlerProfile,
  WrestlingStyle,
} from '../types/game';

type ScreenId =
  | 'splash'
  | 'main'
  | 'match_setup'
  | 'career_modes'
  | 'locker_room'
  | 'multiplayer'
  | 'settings'
  | 'entrance'
  | 'hud'
  | 'pause'
  | 'victory';

const OUTFIT_LABELS: Record<OutfitVariant, string> = {
  default: 'Default Ring Gear',
  ppv_grand_crown: 'Grand Crown PPV Gear',
  street_hardcore: 'Street Hardcore Gear',
  entrance_jacket: 'Entrance Jacket / Robe',
};

const OUTFIT_ORDER: OutfitVariant[] = ['default', 'ppv_grand_crown', 'street_hardcore', 'entrance_jacket'];

const MATCH_CATEGORIES: {
  id: MatchUiGroup;
  title: string;
  tag: string;
  accent: string;
  description: string;
}[] = [
  {
    id: 'standard',
    title: 'STANDARD',
    tag: '1v1 • TAG • MULTI-STAR',
    accent: '#d4af37',
    description: 'Classic One-on-One, 2v2 & Mixed Tag Team, 3v3 Six-Person Tag, Triple Threat, Fatal 4-Way, 5-Person & Handicap bouts.',
  },
  {
    id: 'weapons',
    title: 'WEAPONS',
    tag: 'LADDERS • TABLES • TLC',
    accent: '#f59e0b',
    description: 'High-stakes object matches: Climbable Ladder Matches, Breakable Tables Matches, and Tables, Ladders & Chairs (TLC).',
  },
  {
    id: 'hardcore',
    title: 'HARDCORE',
    tag: 'NO DQ • FALLS ANYWHERE • LMS',
    accent: '#ef4444',
    description: 'Anything-goes brutality with steel chairs, kendo sticks, sledgehammers, announce table breaks, and 10-count knockouts.',
  },
  {
    id: 'cage',
    title: 'CAGE & ENCLOSURE',
    tag: 'STEEL CAGE • IRON HELL CELL',
    accent: '#38bdf8',
    description: 'Unforgiving steel enclosures with cage wall slams, top-of-cage escape battles, and the massive Iron Hell Cell.',
  },
  {
    id: 'special',
    title: 'SPECIAL & TITLE',
    tag: 'RUMBLE • IRON MAN • CHAMPIONSHIP',
    accent: '#a855f7',
    description: 'Signature stipulation matches: Royal Rumble, Battle Royal, Submission, Iron Man, Elimination & Championship Title Bouts.',
  },
];

function formatMB(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export class UIManager {
  private root: HTMLElement;
  private touchRoot: HTMLElement;
  private engine: GameEngine;
  private screen: ScreenId = 'splash';

  // 4-Step Match Selection Wizard state
  private wizardStep: 1 | 2 | 3 | 4 = 1;
  private selectedCategory: MatchUiGroup = 'standard';
  private selectedMatchType: MatchTypeId = 'one_on_one';
  private selectedArena: ArenaId = 'iron_pulse_weekly';
  private rosterFilter: 'all' | 'male' | 'female' | 'tag' | 'custom' = 'all';
  private selectedPlayerId = 'vektor-kron';
  private selectedOpponentId = 'marcus-vance';
  private selectedEntranceOverride: EntranceStyle | 'default' = 'default';
  private customRules = { dq: true, countOut: true, weapons: true, entrances: true };
  private local2PEnabled = false;
  private closeUpFaceInspect = false;

  // Consolidated Hub Tabs
  private careerModesTab: 'career' | 'events' | 'journeys' | 'tournaments' | 'training' = 'career';
  private lockerRoomTab: 'gear' | 'create' | 'championships' | 'posters' | 'packs' = 'gear';
  private settingsTab: 'graphics' | 'audio' | 'controls' | 'saves' = 'graphics';
  private lightboxPosterId: string | null = null;
  private packStorageText = 'Calculating storage...';

  // Multiplayer Lobby state
  private mpStatusText = 'Disconnected (LAN/Local Ready • Online Server Not Hosted)';
  private mpServerUrl = 'ws://localhost:8787';
  private mpMatchType: MatchTypeId = 'tag_team_2v2';
  private mpRoom: MpRoomInfo | null = null;
  private mpJoinCode = '';

  // CAW draft state
  private cawDraft = {
    name: 'Aiden Steel',
    nickname: 'The Vanguard',
    gender: 'male' as 'male' | 'female',
    baseModelId: 'tariq-al-mansoor',
    style: 'Technical' as WrestlingStyle,
    heightCm: 188,
    weightLbs: 230,
    primaryHex: '#1d4ed8',
    outfit: 'default' as OutfitVariant,
    entranceStyle: 'high_energy' as EntranceStyle,
    themeTrack: 'theme_scorpion',
    signatureName: 'Vanguard Suplex',
    finisherName: 'Iron Vanguard Bomb',
    power: 84,
    speed: 86,
    technical: 88,
    stamina: 85,
  };

  // Live Match states
  private lastHud: CombatHudSnapshot | null = null;
  private lastBanner: EntranceBannerState | null = null;
  private lastMatchResult: { result: MatchResultSummary; unlocked: string[] } | null = null;
  private lastLaunchedSetup: MatchSetupConfig | null = null;
  private hudEditActive = false;

  constructor(root: HTMLElement, touchRoot: HTMLElement, engine: GameEngine) {
    this.root = root;
    this.touchRoot = touchRoot;
    this.engine = engine;
    this.engine.controls.mount(touchRoot);

    this.engine.mp = new MultiplayerClient({
      onStatusChange: (_st, detail) => {
        this.mpStatusText = detail || _st;
        if (this.screen === 'multiplayer') this.render();
      },
      onRoomUpdate: (room) => {
        this.mpRoom = room;
        if (this.screen === 'multiplayer') this.render();
      },
      onMatchStart: (room) => {
        this.mpRoom = room;
        this.launchMultiplayerMatch(room);
      },
      onRemoteInput: (peerId, input) => {
        this.engine.setRemoteInput(peerId, input);
      },
      onStateSync: (fighters) => {
        this.engine.applyNetworkStateSync(fighters);
      },
    });

    this.render();
  }

  private syncTouchVisibility(): void {
    const visible = this.screen === 'hud' && this.engine.controls.shouldShowTouchOverlay();
    this.touchRoot.classList.toggle('hidden', !visible && !this.hudEditActive);
  }

  public onModeChange(mode: EngineMode): void {
    if (mode === 'entrance') {
      this.screen = 'entrance';
      this.touchRoot.classList.add('hidden');
      this.render();
    } else if (mode === 'match') {
      this.screen = 'hud';
      this.syncTouchVisibility();
      this.render();
    } else if (mode === 'victory') {
      this.screen = 'victory';
      this.touchRoot.classList.add('hidden');
      this.render();
    }
  }

  public onEntranceBanner(banner: EntranceBannerState): void {
    this.lastBanner = banner;
    if (this.screen === 'entrance') this.render();
  }

  public onHudUpdate(snap: CombatHudSnapshot): void {
    this.lastHud = snap;
    if (this.screen === 'hud') this.patchHudDom(snap);
  }

  public onMatchEnd(result: MatchResultSummary, unlocked: string[]): void {
    this.lastMatchResult = { result, unlocked };
    this.screen = 'victory';
    this.touchRoot.classList.add('hidden');
    this.render();
  }

  public showScreen(screen: ScreenId): void {
    this.engine.audio.playUI('click');
    this.screen = screen;
    if (screen !== 'hud') {
      this.hudEditActive = false;
      this.engine.controls.setEditMode(false);
      this.touchRoot.classList.add('hidden');
    } else {
      this.syncTouchVisibility();
    }
    if (screen === 'match_setup') {
      this.wizardStep = 1;
    }
    if (screen === 'locker_room' && this.lockerRoomTab === 'packs') {
      void this.refreshPackStorage();
    }
    if (screen === 'main' && this.closeUpFaceInspect) {
      this.closeUpFaceInspect = false;
      void this.engine.showMenuShowcase(this.selectedPlayerId, this.selectedArena, undefined, false);
    }
    this.render();
  }

  private async refreshPackStorage(): Promise<void> {
    await this.engine.packs.loadManifest();
    const est = await this.engine.packs.getStorageEstimate();
    const inst = formatMB(this.engine.packs.getInstalledBytes());
    const quota = est.quotaBytes > 0 ? ` / ${formatMB(est.quotaBytes)} browser quota` : '';
    this.packStorageText = `Installed Optional Packs: ${inst}${quota}`;
    if (this.screen === 'locker_room' && this.lockerRoomTab === 'packs') this.render();
  }

  private render(): void {
    switch (this.screen) {
      case 'splash':
        this.renderSplash();
        break;
      case 'main':
        this.renderMainMenu();
        break;
      case 'match_setup':
        this.renderMatchSetupWizard();
        break;
      case 'career_modes':
        this.renderCareerModes();
        break;
      case 'locker_room':
        this.renderLockerRoom();
        break;
      case 'multiplayer':
        this.renderMultiplayer();
        break;
      case 'settings':
        this.renderSettings();
        break;
      case 'entrance':
        this.renderEntranceOverlay();
        break;
      case 'hud':
        this.renderHudShell();
        break;
      case 'pause':
        this.renderPauseOverlay();
        break;
      case 'victory':
        this.renderVictory();
        break;
    }
  }

  private renderSplash(): void {
    this.root.innerHTML = `
      <div class="splash-screen">
        <img src="./assets/brand/iron-crown-logo-primary.png" alt="IRON CROWN: WRESTLING REVOLUTION" class="brand-logo-primary"/>
        <div class="brand-credit">CREATED BY <strong>SARDAR MOBEEN</strong> &bull; <strong>MOBEEN DIGITAL SOLUTIONS</strong></div>
        <button id="btn-enter-game" class="btn btn-primary btn-lg">ENTER ARENA &#9654;</button>
        <p style="margin-top:14px;font-size:11px;color:#94a3b8;">
          v2.0.0 AAA Overhaul &bull; 22 Unique 3D Superstars &bull; 22 Playable Match Types (incl. TLC) &bull; Humanoid Stadium Crowd &bull; Heavy Low-End Audio
        </p>
      </div>
    `;
    this.root.querySelector('#btn-enter-game')?.addEventListener('click', () => {
      this.engine.audio.unlock();
      this.engine.audio.playUI('confirm');
      void this.engine.audio.playMusic('menu_theme', true, 0.55);
      this.showScreen('main');
    });
  }

  /**
   * v2.0.0 Console-Style Main Menu: ONLY 5 bold, uncluttered navigation cards over the live 3D arena showcase.
   */
  private renderMainMenu(): void {
    const p = this.engine.career.profile;
    const featured = this.engine.career.getWrestlerById(this.selectedPlayerId);
    const rosters = this.engine.career.getAllWrestlers();
    const curOutfit = featured.selectedOutfit ?? 'default';

    this.root.innerHTML = `
      <div class="main-menu">
        <div class="top-bar">
          <div class="logo-lockup">
            <img src="./assets/brand/iron-crown-logo-horizontal.png" alt="IRON CROWN" class="brand-logo-horizontal"/>
            <div>
              <small>CREATED BY SARDAR MOBEEN &bull; MOBEEN DIGITAL SOLUTIONS</small>
            </div>
          </div>
          <div class="profile-pill">
            <span><strong>${p.displayName}</strong> (${p.tag})</span>
            <span class="badge">${p.totalWins}W / ${p.totalMatches}M</span>
            ${p.ironCase.available ? '<span class="badge badge-green">IRON CASE READY</span>' : ''}
          </div>
        </div>

        <div class="menu-body">
          <div class="nav-stack" role="navigation" aria-label="Main Menu">
            <button class="nav-card nav-featured" data-nav="match_setup" id="nav-play">
              <div><strong>PLAY</strong><span>4-Step Match Wizard &bull; 22 Match Types &bull; 7 Arenas</span></div>
              <span class="nav-arrow">&#9654;</span>
            </button>
            <button class="nav-card" data-nav="multiplayer" id="nav-multiplayer">
              <div><strong>MULTIPLAYER</strong><span>Offline 2v2 / 3v3 &bull; Local 2P &bull; Wi-Fi / LAN Rooms</span></div>
              <span class="nav-arrow">&#9654;</span>
            </button>
            <button class="nav-card" data-nav="career_modes" id="nav-career">
              <div><strong>CAREER &amp; MODES</strong><span>Career, Live Shows, Journeys, Tournament &amp; Training</span></div>
              <span class="nav-arrow">&#9654;</span>
            </button>
            <button class="nav-card" data-nav="locker_room" id="nav-locker">
              <div><strong>LOCKER ROOM</strong><span>Gear Studio, CAW, 6 Titles, 4K Posters &amp; HD Packs</span></div>
              <span class="nav-arrow">&#9654;</span>
            </button>
            <button class="nav-card" data-nav="settings" id="nav-settings">
              <div><strong>SETTINGS</strong><span>Graphics, 7-Channel Audio Mixer, Controls &amp; Saves</span></div>
              <span class="nav-arrow">&#9654;</span>
            </button>
          </div>

          <div class="showcase-info">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;">
              <span class="badge ${featured.gender === 'female' ? 'badge-female' : ''}">${featured.archetype}</span>
              <div style="display:flex;gap:4px;">
                <button class="btn btn-sm" id="btn-face-zoom" title="Inspect realistic face close-up">${this.closeUpFaceInspect ? 'FULL' : 'FACE'}</button>
                <button class="btn btn-sm" id="btn-cycle-showcase">STAR &#8635;</button>
              </div>
            </div>
            <h3>${featured.name}</h3>
            <div class="meta">"${featured.nickname}" &bull; ${featured.hometown} &bull; ${featured.weightLbs} lbs</div>
            ${featured.championship ? `<div class="badge" style="margin-bottom:6px;">&#127942; ${featured.championship}</div>` : ''}
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:10px;color:#cbd5e1;">
              <span>Gear: <strong style="color:#7dd3fc;">${OUTFIT_LABELS[curOutfit]}</strong></span>
              <button class="btn btn-sm" id="btn-cycle-outfit" style="padding:3px 7px;font-size:9px;">SWAP GEAR</button>
            </div>
            <div class="stat-mini-grid">
              <div class="stat-mini">PWR<b>${featured.stats.power}</b></div>
              <div class="stat-mini">SPD<b>${featured.stats.speed}</b></div>
              <div class="stat-mini">TEC<b>${featured.stats.technical}</b></div>
            </div>
            <div style="margin-top:6px;font-size:10px;color:#cbd5e1;">
              Finisher: <strong style="color:#facc15;">${featured.finisherName}</strong>
            </div>
          </div>
        </div>

        <div class="footer-bar">
          <span>Controls: WASD / Multi-Touch Joystick &bull; J Strike &bull; U Heavy &bull; K Grapple &bull; L Reverse &bull; F Finisher &bull; P Pin/Sub &bull; E Action &bull; Q Tag</span>
          <span>v2.0.0 Android 12&ndash;16 &bull; ${this.engine.settings.graphics.toUpperCase()} PBR &bull; ${this.engine.settings.fpsCap} FPS Cap</span>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLElement>('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => this.showScreen(el.dataset.nav as ScreenId));
    });
    this.root.querySelector('#btn-cycle-showcase')?.addEventListener('click', () => {
      const idx = rosters.findIndex((w) => w.id === this.selectedPlayerId);
      const next = rosters[(idx + 1) % rosters.length];
      this.selectedPlayerId = next.id;
      this.engine.audio.playUI('click');
      void this.engine.showMenuShowcase(next.id, this.selectedArena, next.selectedOutfit, this.closeUpFaceInspect);
      this.render();
    });
    this.root.querySelector('#btn-cycle-outfit')?.addEventListener('click', () => {
      const nextIdx = (OUTFIT_ORDER.indexOf(curOutfit) + 1) % OUTFIT_ORDER.length;
      const nextOutfit = OUTFIT_ORDER[nextIdx];
      this.engine.career.setWrestlerOutfit(featured.id, nextOutfit);
      this.engine.audio.playUI('confirm');
      void this.engine.showMenuShowcase(featured.id, this.selectedArena, nextOutfit, this.closeUpFaceInspect);
      this.render();
    });
    this.root.querySelector('#btn-face-zoom')?.addEventListener('click', () => {
      this.closeUpFaceInspect = !this.closeUpFaceInspect;
      this.engine.audio.playUI('click');
      void this.engine.showMenuShowcase(featured.id, this.selectedArena, featured.selectedOutfit, this.closeUpFaceInspect);
      this.render();
    });
  }

  /**
   * v2.0.0 Clean 4-Step Match Selection Wizard:
   * Step 1 Category -> Step 2 Match Type -> Step 3 Wrestler Select -> Step 4 Arena & Rules -> START MATCH
   */
  private renderMatchSetupWizard(): void {
    const allMatchTypes = Object.values(MATCH_TYPES);
    const mt = MATCH_TYPES[this.selectedMatchType];
    const allWrestlers = this.engine.career.getAllWrestlers();
    const p1 = this.engine.career.getWrestlerById(this.selectedPlayerId);
    const opp = this.engine.career.getWrestlerById(this.selectedOpponentId);
    const curArena = ARENAS[this.selectedArena];

    const categoryMatches = allMatchTypes.filter((m) => m.uiGroup === this.selectedCategory);
    const filteredRoster = allWrestlers.filter((w) => {
      if (this.rosterFilter === 'male') return w.gender === 'male';
      if (this.rosterFilter === 'female') return w.gender === 'female';
      if (this.rosterFilter === 'tag') return Boolean(w.tagTeam);
      if (this.rosterFilter === 'custom') return Boolean(w.isCustom);
      return true;
    });

    const stepLabels: [1 | 2 | 3 | 4, string][] = [
      [1, 'Category'],
      [2, 'Match Type'],
      [3, 'Wrestlers'],
      [4, 'Arena & Rules'],
    ];

    let stepBody = '';
    if (this.wizardStep === 1) {
      stepBody = `
        <h3 style="margin:2px 0 8px;font-size:15px;color:#e2e8f0;letter-spacing:0.06em;">STEP 1: CHOOSE MATCH CATEGORY</h3>
        <div class="wizard-cat-grid">
          ${MATCH_CATEGORIES.map((cat) => {
            const count = allMatchTypes.filter((m) => m.uiGroup === cat.id).length;
            return `
              <button class="wizard-cat-card ${this.selectedCategory === cat.id ? 'selected' : ''}" data-wiz-cat="${cat.id}" style="border-top-color:${cat.accent};">
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
                    <span class="badge">${cat.tag}</span>
                    <span style="font-size:11px;font-weight:800;color:${cat.accent};">${count} MODES</span>
                  </div>
                  <h3>${cat.title}</h3>
                  <p style="margin-top:6px;">${cat.description}</p>
                </div>
                <div style="font-size:11px;font-weight:800;color:#facc15;letter-spacing:0.08em;">SELECT CATEGORY &#9654;</div>
              </button>`;
          }).join('')}
        </div>
      `;
    } else if (this.wizardStep === 2) {
      const catInfo = MATCH_CATEGORIES.find((c) => c.id === this.selectedCategory)!;
      stepBody = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <h3 style="margin:0;font-size:15px;color:#e2e8f0;letter-spacing:0.06em;">STEP 2: CHOOSE ${catInfo.title} MATCH (${categoryMatches.length} PLAYABLE)</h3>
          <div class="tabs" style="margin:0;">
            ${MATCH_CATEGORIES.map(
              (c) => `<button class="tab-btn ${c.id === this.selectedCategory ? 'active' : ''}" data-switch-cat="${c.id}">${c.title}</button>`
            ).join('')}
          </div>
        </div>
        <div class="grid-3">
          ${categoryMatches
            .map(
              (m) => `
            <div class="card ${m.id === this.selectedMatchType ? 'selected' : ''}" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px;cursor:pointer;" data-wiz-mt="${m.id}">
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:6px;">
                  <span class="badge">${m.defaultParticipants}P ${m.teamMode.toUpperCase()}</span>
                  ${!m.rules.disqualification ? '<span class="badge badge-red">NO DQ</span>' : '<span class="badge badge-cyan">DQ ON</span>'}
                </div>
                <h4 style="font-size:15px;color:#facc15;">${m.name}</h4>
                <p style="margin-top:4px;color:#cbd5e1;">${m.description}</p>
              </div>
              <button class="btn btn-sm ${m.id === this.selectedMatchType ? 'btn-primary' : ''}" style="width:100%;">SELECT MATCH &#9654;</button>
            </div>`
            )
            .join('')}
        </div>
      `;
    } else if (this.wizardStep === 3) {
      stepBody = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div>
            <h3 style="margin:0;font-size:15px;color:#e2e8f0;letter-spacing:0.06em;">STEP 3: SELECT SUPERSTARS (${mt.name.toUpperCase()})</h3>
            <p style="margin:3px 0 0;font-size:12px;color:#cbd5e1;">
              <strong>P1:</strong> <span style="color:#facc15;">${p1.name}</span> &nbsp;VS&nbsp; <strong>OPPONENT:</strong> <span style="color:#fca5a5;">${opp.name}</span>
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select id="sel-p1-outfit" style="background:#0f172a;color:#f8fafc;border:1px solid rgba(212,175,55,0.45);border-radius:6px;padding:6px 10px;font-size:11px;">
              ${OUTFIT_ORDER.map(
                (o) => `<option value="${o}" ${(p1.selectedOutfit ?? 'default') === o ? 'selected' : ''}>P1 Gear: ${OUTFIT_LABELS[o]}</option>`
              ).join('')}
            </select>
            <div class="tabs" style="margin:0;">
              ${(['all', 'male', 'female', 'tag', 'custom'] as const)
                .map((f) => `<button class="tab-btn ${this.rosterFilter === f ? 'active' : ''}" data-rf="${f}">${f.toUpperCase()}</button>`)
                .join('')}
            </div>
          </div>
        </div>
        <div class="wizard-roster-grid">
          ${filteredRoster
            .map((w) => {
              const isP1 = w.id === this.selectedPlayerId;
              const isOpp = w.id === this.selectedOpponentId;
              return `
              <div class="card ${isP1 ? 'selected' : ''}" style="opacity:${w.unlocked ? 1 : 0.55};">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:5px;">
                  <span class="badge ${w.gender === 'female' ? 'badge-female' : ''}">${w.style}</span>
                  ${w.championship ? '<span class="badge">&#127942; CHAMP</span>' : ''}
                  ${!w.unlocked ? '<span class="badge badge-red">LOCKED</span>' : ''}
                </div>
                <h4 style="font-size:15px;color:${isP1 ? '#facc15' : '#f8fafc'};">${w.name}</h4>
                <p>"${w.nickname}" &bull; ${w.weightLbs} lbs${w.tagTeam ? ` &bull; ${w.tagTeam}` : ''}</p>
                <p style="margin-top:4px;color:#facc15;">Finisher: ${w.finisherName}</p>
                <div class="stat-mini-grid" style="margin-top:6px;">
                  <div class="stat-mini">PWR<b>${w.stats.power}</b></div>
                  <div class="stat-mini">SPD<b>${w.stats.speed}</b></div>
                  <div class="stat-mini">TEC<b>${w.stats.technical}</b></div>
                </div>
                ${
                  w.unlocked
                    ? `<div style="display:flex;gap:6px;margin-top:8px;">
                         <button class="btn btn-sm ${isP1 ? 'btn-primary' : ''}" data-pick-p1="${w.id}" style="flex:1;">${isP1 ? 'P1 SELECTED' : 'PICK P1'}</button>
                         <button class="btn btn-sm ${isOpp ? 'btn-crimson' : ''}" data-pick-opp="${w.id}">${isOpp ? 'OPPONENT' : 'VS OPP'}</button>
                       </div>`
                    : `<p style="margin-top:6px;color:#fca5a5;">${w.unlockRequirement || 'Unlock in Career Mode'}</p>`
                }
              </div>`;
            })
            .join('')}
        </div>
      `;
    } else {
      stepBody = `
        <h3 style="margin:2px 0 10px;font-size:15px;color:#e2e8f0;letter-spacing:0.06em;">STEP 4: SELECT ARENA &amp; MATCH RULES</h3>
        <div class="grid-3" style="margin-bottom:14px;">
          ${Object.values(ARENAS)
            .map(
              (a) => `
            <div class="card ${a.id === this.selectedArena ? 'selected' : ''}" data-pick-arena="${a.id}" style="cursor:pointer;">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">
                <span class="badge ${a.id === 'grand_crown_stadium' ? 'badge-red' : a.id === 'womens_gala_arena' ? 'badge-female' : ''}">${a.capacity}</span>
                ${a.id === this.selectedArena ? '<span class="badge badge-green">SELECTED</span>' : ''}
              </div>
              <h4 style="font-size:14px;color:#facc15;">${a.name}</h4>
              <p>${a.showBrand} &bull; ${a.location}</p>
            </div>`
            )
            .join('')}
        </div>

        <div class="grid-2">
          <div class="card">
            <h4>MATCH PRESENTATION &amp; RULES</h4>
            <div class="form-row" style="margin-top:8px;">
              <label>Entrance Presentation</label>
              <select id="sel-entrance">
                <option value="default" ${this.selectedEntranceOverride === 'default' ? 'selected' : ''}>Wrestler Signature Entrance</option>
                <option value="champion" ${this.selectedEntranceOverride === 'champion' ? 'selected' : ''}>Champion Entrance</option>
                <option value="heavyweight" ${this.selectedEntranceOverride === 'heavyweight' ? 'selected' : ''}>Intimidating Heavyweight</option>
                <option value="high_energy" ${this.selectedEntranceOverride === 'high_energy' ? 'selected' : ''}>High-Energy Entrance</option>
                <option value="technical" ${this.selectedEntranceOverride === 'technical' ? 'selected' : ''}>Technical Master</option>
                <option value="female_superstar" ${this.selectedEntranceOverride === 'female_superstar' ? 'selected' : ''}>Superstar Spotlight</option>
                <option value="tag_team" ${this.selectedEntranceOverride === 'tag_team' ? 'selected' : ''}>Synchronized Tag-Team</option>
              </select>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:12px;margin-top:8px;">
              <label><input type="checkbox" id="chk-ent" ${this.customRules.entrances ? 'checked' : ''}/> Watch Entrances</label>
              <label><input type="checkbox" id="chk-dq" ${this.customRules.dq ? 'checked' : ''}/> Disqualification</label>
              <label><input type="checkbox" id="chk-weap" ${this.customRules.weapons ? 'checked' : ''}/> Interactive Weapons</label>
              <label><input type="checkbox" id="chk-2p" ${this.local2PEnabled ? 'checked' : ''}/> Local 2-Player</label>
            </div>
          </div>

          <div class="card selected">
            <h4>FINAL MATCH CARD SUMMARY</h4>
            <p style="margin-top:6px;font-size:13px;color:#f8fafc;">
              <strong style="color:#facc15;">${mt.name}</strong> at <strong style="color:#7dd3fc;">${curArena.name}</strong>
            </p>
            <p style="margin-top:6px;font-size:13px;color:#cbd5e1;">
              <strong>${p1.name}</strong> (${OUTFIT_LABELS[p1.selectedOutfit ?? 'default']}) &nbsp;VS&nbsp; <strong style="color:#fca5a5;">${opp.name}</strong>
            </p>
            <p style="margin-top:6px;color:#94a3b8;">${mt.description}</p>
          </div>
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>MATCH WIZARD &bull; ${mt.name.toUpperCase()}</h2>
          <div style="display:flex;gap:8px;">
            <button class="btn" id="btn-back-main">MAIN MENU</button>
            ${this.wizardStep === 4 ? '<button class="btn btn-primary" id="btn-start-match">START MATCH &#9654;</button>' : ''}
          </div>
        </div>

        <div class="wizard-stepper">
          ${stepLabels
            .map(
              ([num, label]) => `
            <button class="wizard-step-pill ${this.wizardStep === num ? 'active' : this.wizardStep > num ? 'done' : ''}" data-wiz-step="${num}">
              <span class="ws-num">${this.wizardStep > num ? '&#10003;' : num}</span>
              <span>${label}</span>
            </button>`
            )
            .join('')}
        </div>

        <div class="screen-content">${stepBody}</div>

        <div class="wizard-footer">
          <button class="btn" id="btn-wiz-prev">${this.wizardStep === 1 ? '&#8592; MAIN MENU' : '&#8592; PREVIOUS STEP'}</button>
          <span style="font-size:11px;color:#94a3b8;">
            ${mt.name} &bull; ${p1.name} vs ${opp.name} &bull; ${curArena.name}
          </span>
          ${
            this.wizardStep < 4
              ? `<button class="btn btn-primary" id="btn-wiz-next">NEXT STEP &#8594;</button>`
              : `<button class="btn btn-primary" id="btn-wiz-launch">START MATCH &#9654;</button>`
          }
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back-main')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelector('#btn-wiz-prev')?.addEventListener('click', () => {
      if (this.wizardStep === 1) {
        this.showScreen('main');
      } else {
        this.wizardStep = (this.wizardStep - 1) as 1 | 2 | 3 | 4;
        this.engine.audio.playUI('click');
        this.render();
      }
    });
    this.root.querySelector('#btn-wiz-next')?.addEventListener('click', () => {
      this.wizardStep = Math.min(4, this.wizardStep + 1) as 1 | 2 | 3 | 4;
      this.engine.audio.playUI('click');
      this.render();
    });
    this.root.querySelector('#btn-wiz-launch')?.addEventListener('click', () => this.launchConfiguredMatch());
    this.root.querySelector('#btn-start-match')?.addEventListener('click', () => this.launchConfiguredMatch());

    this.root.querySelectorAll<HTMLElement>('[data-wiz-step]').forEach((el) => {
      el.addEventListener('click', () => {
        this.wizardStep = Number(el.dataset.wizStep) as 1 | 2 | 3 | 4;
        this.engine.audio.playUI('click');
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-wiz-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedCategory = el.dataset.wizCat as MatchUiGroup;
        const firstInCat = allMatchTypes.find((m) => m.uiGroup === this.selectedCategory);
        if (firstInCat) {
          this.selectedMatchType = firstInCat.id;
          this.selectedArena = firstInCat.recommendedArena;
          this.customRules.dq = firstInCat.rules.disqualification;
          this.customRules.weapons = firstInCat.rules.weaponsEnabled;
        }
        this.wizardStep = 2;
        this.engine.audio.playUI('click');
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-switch-cat]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedCategory = el.dataset.switchCat as MatchUiGroup;
        this.engine.audio.playUI('click');
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-wiz-mt]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedMatchType = el.dataset.wizMt as MatchTypeId;
        const cfg = MATCH_TYPES[this.selectedMatchType];
        this.selectedArena = cfg.recommendedArena;
        this.customRules.dq = cfg.rules.disqualification;
        this.customRules.weapons = cfg.rules.weaponsEnabled;
        this.wizardStep = 3;
        this.engine.audio.playUI('click');
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-rf]').forEach((el) => {
      el.addEventListener('click', () => {
        this.rosterFilter = el.dataset.rf as typeof this.rosterFilter;
        this.render();
      });
    });
    this.root.querySelector('#sel-p1-outfit')?.addEventListener('change', (e) => {
      const outfit = (e.target as HTMLSelectElement).value as OutfitVariant;
      this.engine.career.setWrestlerOutfit(this.selectedPlayerId, outfit);
      void this.engine.showMenuShowcase(this.selectedPlayerId, this.selectedArena, outfit);
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>('[data-pick-p1]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedPlayerId = el.dataset.pickP1!;
        this.engine.audio.playUI('click');
        void this.engine.showMenuShowcase(this.selectedPlayerId, this.selectedArena);
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-pick-opp]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedOpponentId = el.dataset.pickOpp!;
        this.engine.audio.playUI('click');
        this.render();
      });
    });

    this.root.querySelectorAll<HTMLElement>('[data-pick-arena]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedArena = el.dataset.pickArena as ArenaId;
        this.engine.audio.playUI('click');
        this.render();
      });
    });
    this.root.querySelector('#sel-entrance')?.addEventListener('change', (e) => {
      this.selectedEntranceOverride = (e.target as HTMLSelectElement).value as EntranceStyle | 'default';
    });
    this.root.querySelector('#chk-ent')?.addEventListener('change', (e) => {
      this.customRules.entrances = (e.target as HTMLInputElement).checked;
    });
    this.root.querySelector('#chk-dq')?.addEventListener('change', (e) => {
      this.customRules.dq = (e.target as HTMLInputElement).checked;
    });
    this.root.querySelector('#chk-weap')?.addEventListener('change', (e) => {
      this.customRules.weapons = (e.target as HTMLInputElement).checked;
    });
    this.root.querySelector('#chk-2p')?.addEventListener('change', (e) => {
      this.local2PEnabled = (e.target as HTMLInputElement).checked;
    });
  }

  private launchConfiguredMatch(): void {
    const mt = MATCH_TYPES[this.selectedMatchType];
    const roster = this.engine.career.getAllWrestlers().filter((w) => w.unlocked);
    const p1 = this.engine.career.getWrestlerById(this.selectedPlayerId);
    const opp =
      this.selectedOpponentId === p1.id
        ? roster.find((w) => w.id !== p1.id) ?? roster[0]
        : this.engine.career.getWrestlerById(this.selectedOpponentId);

    const participants: MatchSetupConfig['participants'] = [];
    const entOverride = this.selectedEntranceOverride === 'default' ? undefined : this.selectedEntranceOverride;

    if (this.selectedMatchType === 'mixed_tag') {
      const males = roster.filter((w) => w.gender === 'male');
      const females = roster.filter((w) => w.gender === 'female');
      participants.push(
        { wrestlerId: p1.gender === 'male' ? p1.id : males[0].id, team: 0, control: 'player1', entranceOverride: entOverride, outfitOverride: p1.selectedOutfit },
        { wrestlerId: p1.gender === 'female' ? p1.id : females[0].id, team: 0, control: 'ai' },
        { wrestlerId: males[1]?.id ?? males[0].id, team: 1, control: this.local2PEnabled ? 'player2' : 'ai' },
        { wrestlerId: females[1]?.id ?? females[0].id, team: 1, control: 'ai' }
      );
    } else if (mt.rules.tagTeamRules) {
      const count = mt.defaultParticipants;
      const used = new Set([p1.id, opp.id]);
      const p1Partner = p1.tagPartnerId && !used.has(p1.tagPartnerId) ? p1.tagPartnerId : roster.find((w) => !used.has(w.id) && w.gender === p1.gender)?.id ?? roster[0].id;
      used.add(p1Partner);
      const oppPartner = opp.tagPartnerId && !used.has(opp.tagPartnerId) ? opp.tagPartnerId : roster.find((w) => !used.has(w.id) && w.gender === opp.gender)?.id ?? roster[1].id;
      used.add(oppPartner);

      participants.push(
        { wrestlerId: p1.id, team: 0, control: 'player1', entranceOverride: entOverride, outfitOverride: p1.selectedOutfit },
        { wrestlerId: p1Partner, team: 0, control: 'ai' },
        { wrestlerId: opp.id, team: 1, control: this.local2PEnabled ? 'player2' : 'ai' },
        { wrestlerId: oppPartner, team: 1, control: 'ai' }
      );
      while (participants.length < count) {
        const next = roster.find((w) => !used.has(w.id)) ?? roster[participants.length % roster.length];
        used.add(next.id);
        participants.push({ wrestlerId: next.id, team: participants.length % 2, control: 'ai' });
      }
    } else if (this.selectedMatchType === 'handicap') {
      const third = roster.find((w) => w.id !== p1.id && w.id !== opp.id) ?? roster[2];
      participants.push(
        { wrestlerId: p1.id, team: 0, control: 'player1', entranceOverride: entOverride, outfitOverride: p1.selectedOutfit },
        { wrestlerId: opp.id, team: 1, control: this.local2PEnabled ? 'player2' : 'ai' },
        { wrestlerId: third.id, team: 1, control: 'ai' }
      );
    } else {
      const count = mt.defaultParticipants;
      const used = new Set([p1.id, opp.id]);
      participants.push(
        { wrestlerId: p1.id, team: 0, control: 'player1', entranceOverride: entOverride, outfitOverride: p1.selectedOutfit },
        { wrestlerId: opp.id, team: 1, control: this.local2PEnabled ? 'player2' : 'ai' }
      );
      let teamIdx = 2;
      while (participants.length < count) {
        const next = roster.find((w) => !used.has(w.id)) ?? roster[participants.length % roster.length];
        used.add(next.id);
        participants.push({ wrestlerId: next.id, team: mt.teamMode === 'ffa' ? teamIdx++ : participants.length % 2, control: 'ai' });
      }
    }

    const setup: MatchSetupConfig = {
      matchType: this.selectedMatchType,
      arenaId: this.selectedArena,
      participants,
      rulesOverride: {
        disqualification: this.customRules.dq,
        weaponsEnabled: this.customRules.weapons,
      },
      championshipTitle:
        this.selectedMatchType === 'championship'
          ? p1.gender === 'female'
            ? "Iron Crown Women's World"
            : 'Iron Crown World Heavyweight'
          : undefined,
      modeContext: 'exhibition',
      skipEntrances: !this.customRules.entrances,
    };

    this.launchMatch(setup);
  }

  private launchMatch(setup: MatchSetupConfig): void {
    this.lastLaunchedSetup = setup;
    this.engine.audio.playUI('confirm');
    void this.engine.startMatch(setup);
  }

  /**
   * Consolidated CAREER & MODES hub: Career, Live Shows & PPV, Story Journeys, Sovereign Tournament, Training Academy.
   */
  private renderCareerModes(): void {
    const p = this.engine.career.profile;
    const c = p.career;
    const t = p.tournament;
    const rival = this.engine.career.getWrestlerById(c.rivalId);
    const history = p.eventHistory;

    let body = '';
    if (this.careerModesTab === 'career') {
      body = `
        <div class="grid-2">
          <div class="card">
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
              <span class="badge">${c.tier}</span>
              <span class="badge badge-cyan">${c.contractTier}</span>
            </div>
            <h4>${c.wrestlerName} &bull; WEEK ${c.week}</h4>
            <p style="margin-bottom:8px;">Record: <strong>${c.wins}W - ${c.losses}L</strong> (Streak: ${c.winStreak}) &bull; Reputation: <strong>${c.reputation}</strong> &bull; Fans: <strong>${c.fans.toLocaleString()}</strong></p>
            <p style="color:#facc15;margin-bottom:8px;">Objective: ${c.currentObjective}</p>
            <p style="color:#fca5a5;margin-bottom:12px;">Active Rivalry: <strong>${rival.name}</strong> (Heat: ${c.rivalHeat}%)</p>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              <button class="btn btn-primary" id="btn-career-play">PLAY NEXT CAREER EVENT &#9654;</button>
              <button class="btn btn-sm" id="btn-career-new-m">NEW MEN'S CAREER</button>
              <button class="btn btn-sm" id="btn-career-new-f">NEW WOMEN'S CAREER</button>
              <button class="btn btn-sm" id="btn-career-new-tag">NEW TAG CAREER</button>
            </div>
          </div>

          <div class="card">
            <h4>TRAINING GYM &bull; ATTRIBUTE UPGRADES</h4>
            <p style="margin-bottom:10px;">Available Training Points: <strong style="color:#facc15;font-size:15px;">${c.trainingPoints}</strong></p>
            ${(['power', 'speed', 'technical', 'stamina', 'toughness', 'charisma'] as const)
              .map(
                (st) => `
              <div class="form-row">
                <span style="text-transform:uppercase;">${st} (+${c.attributeBonuses[st]})</span>
                <button class="btn btn-sm" data-train="${st}" ${c.trainingPoints <= 0 ? 'disabled' : ''}>TRAIN +2 (1 PT)</button>
              </div>`
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (this.careerModesTab === 'events') {
      body = `
        <div class="grid-3" style="margin-bottom:14px;">
          ${LIVE_SHOW_EVENTS.map(
            (ev) => `
            <div class="card">
              <img src="./assets/posters/${ev.posterId}.jpg" alt="${ev.title}" class="poster-thumb"/>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;">
                <span class="badge ${ev.cadence === 'Annual Mega-Event' ? 'badge-red' : ev.cadence === 'Weekly TV' ? 'badge-cyan' : ''}">${ev.cadence}</span>
                <span style="font-size:10px;color:#94a3b8;">${ARENAS[ev.arenaId].name}</span>
              </div>
              <h4>${ev.title}</h4>
              <p style="color:#facc15;margin-bottom:5px;">${ev.featuredCard}</p>
              <p style="font-style:italic;background:rgba(255,255,255,0.04);padding:5px 7px;border-left:2px solid #d4af37;margin-bottom:8px;">
                ${ev.backstagePromo}
              </p>
              <button class="btn btn-primary btn-sm" data-launch-ev="${ev.id}" style="width:100%;">LAUNCH LIVE SHOW &#9654;</button>
            </div>`
          ).join('')}
        </div>
        <div class="card">
          <h4>RECENT EVENT RESULTS HISTORY (${history.length})</h4>
          ${
            history.length === 0
              ? '<p style="margin-top:6px;">Complete any Live Show, Weekly TV Episode, or Grand Crown PPV to record official event history here.</p>'
              : `<div class="grid-3" style="margin-top:8px;">
                  ${history
                    .slice(0, 9)
                    .map(
                      (h) => `
                    <div class="card">
                      <span class="badge">${h.date}</span>
                      <h4 style="margin-top:4px;">${h.eventName}</h4>
                      <p>Winner: <strong style="color:#facc15;">${h.winnerName}</strong> &bull; Rating: ${h.rating.toFixed(1)}&#9733;</p>
                    </div>`
                    )
                    .join('')}
                </div>`
          }
        </div>
      `;
    } else if (this.careerModesTab === 'journeys') {
      body = `
        <div class="grid-3">
          <div class="card">
            <span class="badge">MEN'S STORY</span>
            <h4 style="margin-top:6px;">CHAMPIONSHIP JOURNEY</h4>
            <p>Climb 5 intense stages from Iron Pulse Weekly through Steel Cage to Grand Crown Stadium vs Vektor Kron.</p>
            <p style="margin:8px 0;color:#facc15;">Current Stage: ${Math.min(5, p.championshipJourneyStage + 1)} / 5</p>
            <button class="btn btn-primary btn-sm" id="btn-j-champ">CONTINUE JOURNEY &#9654;</button>
          </div>
          <div class="card">
            <span class="badge badge-female">WOMEN'S DIVISION</span>
            <h4 style="margin-top:6px;">WOMEN'S CHAMPIONSHIP JOURNEY</h4>
            <p>Battle through the Women's Revolution Gala against Sora Hayashi, Nadia Volkov, and Valeria Sterling.</p>
            <p style="margin:8px 0;color:#f0abfc;">Current Stage: ${Math.min(4, p.womensJourneyStage + 1)} / 4</p>
            <button class="btn btn-primary btn-sm" id="btn-j-women">PLAY WOMEN'S JOURNEY &#9654;</button>
          </div>
          <div class="card">
            <span class="badge">2v2 &amp; 3v3 TAG DIVISION</span>
            <h4 style="margin-top:6px;">TAG TEAM CAREER</h4>
            <p>Lead the Iron Syndicate through 2v2 and 3v3 Six-Person Tag bouts with hot tags and double-team finishers.</p>
            <p style="margin:8px 0;color:#38bdf8;">Current Stage: ${p.tagCareerStage + 1}</p>
            <button class="btn btn-primary btn-sm" id="btn-j-tag">PLAY TAG CAREER &#9654;</button>
          </div>
        </div>
      `;
    } else if (this.careerModesTab === 'tournaments') {
      body = `
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <h4>${t.name} (8-SUPERSTAR KNOCKOUT BRACKET)</h4>
              <p>Win 3 consecutive elimination rounds (Quarterfinal &rarr; Semifinal &rarr; Grand Crown Final) to be crowned Sovereign!</p>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="btn btn-sm" id="btn-new-tourney">START NEW 8-STAR BRACKET</button>
              ${t.active ? `<button class="btn btn-primary btn-sm" id="btn-play-tourney">PLAY ROUND ${t.round + 1} MATCH &#9654;</button>` : ''}
            </div>
          </div>
          <div class="grid-2" style="margin-top:12px;">
            ${
              t.bracket.length === 0
                ? '<p>Click "Start New 8-Star Bracket" to generate a live tournament with your selected wrestler.</p>'
                : t.bracket
                    .map(
                      (b) => `
                <div class="card">
                  <strong>${b.id}</strong>: ${this.engine.career.getWrestlerById(b.p1).name} vs ${this.engine.career.getWrestlerById(b.p2).name}
                  <div style="color:#facc15;font-size:11px;margin-top:4px;">${b.winner ? `Winner: ${this.engine.career.getWrestlerById(b.winner).name}` : 'Upcoming'}</div>
                </div>`
                    )
                    .join('')
            }
          </div>
        </div>
      `;
    } else {
      body = `
        <div class="grid-2">
          <div class="card">
            <span class="badge">INTERACTIVE TUTORIAL</span>
            <h4 style="margin-top:6px;">IRON CROWN TRAINING ACADEMY</h4>
            <p>Live in-ring coaching: Strike combos, Grapple throws, Reversals &amp; Taunts, and Pinfall 3-count mastery.</p>
            <button class="btn btn-primary" style="margin-top:12px;" id="btn-start-academy">LAUNCH TRAINING ACADEMY &#9654;</button>
          </div>
          <div class="card">
            <span class="badge">FREE SANDBOX</span>
            <h4 style="margin-top:6px;">PRACTICE MODE (FULL FINISHER + ALL 5 WEAPONS)</h4>
            <p>Starts with 100% Momentum so you can test Slow-Mo Finishers, Chairs, Tables, Ladders, Kendo Sticks &amp; Sledgehammers.</p>
            <button class="btn btn-primary" style="margin-top:12px;" id="btn-start-practice">LAUNCH PRACTICE RING &#9654;</button>
          </div>
        </div>
        <div class="card" style="margin-top:12px;">
          <h4>COMPLETE COMBAT CONTROLS REFERENCE (MULTI-TOUCH &amp; KEYBOARD)</h4>
          <div class="grid-3" style="margin-top:8px;font-size:12px;">
            <div><strong>Movement:</strong> Multi-Touch Joystick / WASD</div>
            <div><strong>Strikes / Combo:</strong> HIT (J) / HVY (U)</div>
            <div><strong>Context Grapples:</strong> GRP (K) + Direction</div>
            <div><strong>Reversal / Block:</strong> REV (L) on Flash</div>
            <div><strong>Signature / Finisher:</strong> FIN (F / Space)</div>
            <div><strong>Pinfall / Submission:</strong> PIN (P)</div>
            <div><strong>Weapons / Top Rope / Irish Whip:</strong> ACT (E)</div>
            <div><strong>Taunt (+Momentum):</strong> TNT (T)</div>
            <div><strong>Hot Tag / Switch Target:</strong> TAG (Q)</div>
          </div>
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>CAREER &amp; GAME MODES</h2>
          <button class="btn" id="btn-back">MAIN MENU</button>
        </div>
        <div class="tabs">
          <button class="tab-btn ${this.careerModesTab === 'career' ? 'active' : ''}" data-cmt="career">CAREER MODE</button>
          <button class="tab-btn ${this.careerModesTab === 'events' ? 'active' : ''}" data-cmt="events">LIVE SHOWS &amp; PPV</button>
          <button class="tab-btn ${this.careerModesTab === 'journeys' ? 'active' : ''}" data-cmt="journeys">STORY JOURNEYS</button>
          <button class="tab-btn ${this.careerModesTab === 'tournaments' ? 'active' : ''}" data-cmt="tournaments">SOVEREIGN TOURNAMENT</button>
          <button class="tab-btn ${this.careerModesTab === 'training' ? 'active' : ''}" data-cmt="training">TRAINING ACADEMY</button>
        </div>
        <div class="screen-content">${body}</div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelectorAll<HTMLElement>('[data-cmt]').forEach((el) => {
      el.addEventListener('click', () => {
        this.careerModesTab = el.dataset.cmt as typeof this.careerModesTab;
        this.engine.audio.playUI('click');
        this.render();
      });
    });

    this.root.querySelector('#btn-career-play')?.addEventListener('click', () => {
      this.launchMatch(this.engine.career.buildNextCareerMatch());
    });
    this.root.querySelector('#btn-career-new-m')?.addEventListener('click', () => {
      this.engine.career.startNewCareer(this.selectedPlayerId, 'mens');
      this.render();
    });
    this.root.querySelector('#btn-career-new-f')?.addEventListener('click', () => {
      const f = this.engine.career.getAllWrestlers().find((w) => w.gender === 'female')!;
      this.engine.career.startNewCareer(f.id, 'womens');
      this.render();
    });
    this.root.querySelector('#btn-career-new-tag')?.addEventListener('click', () => {
      this.engine.career.startNewCareer('jax-holloway', 'tag');
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>('[data-train]').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.career.trainAttribute(el.dataset.train as keyof WrestlerProfile['stats']);
        this.engine.audio.playUI('confirm');
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-launch-ev]').forEach((el) => {
      el.addEventListener('click', () => {
        const ev = LIVE_SHOW_EVENTS.find((x) => x.id === el.dataset.launchEv);
        if (ev) this.launchMatch(buildLiveEventMatch(ev));
      });
    });
    this.root.querySelector('#btn-j-champ')?.addEventListener('click', () => {
      this.launchMatch(this.engine.career.buildJourneyMatch('championship_journey'));
    });
    this.root.querySelector('#btn-j-women')?.addEventListener('click', () => {
      this.launchMatch(this.engine.career.buildJourneyMatch('womens_journey'));
    });
    this.root.querySelector('#btn-j-tag')?.addEventListener('click', () => {
      this.launchMatch(this.engine.career.buildJourneyMatch('tag_career'));
    });
    this.root.querySelector('#btn-new-tourney')?.addEventListener('click', () => {
      this.engine.career.startTournament(this.selectedPlayerId, 'sovereign_ring');
      this.render();
    });
    this.root.querySelector('#btn-play-tourney')?.addEventListener('click', () => {
      const m = this.engine.career.buildNextTournamentMatch();
      if (m) this.launchMatch(m);
    });
    this.root.querySelector('#btn-start-academy')?.addEventListener('click', () => {
      this.launchMatch({
        matchType: 'one_on_one',
        arenaId: 'iron_pulse_weekly',
        modeContext: 'training',
        skipEntrances: true,
        participants: [
          { wrestlerId: this.selectedPlayerId, team: 0, control: 'player1' },
          { wrestlerId: 'devon-carter', team: 1, control: 'ai' },
        ],
      });
    });
    this.root.querySelector('#btn-start-practice')?.addEventListener('click', () => {
      this.launchMatch({
        matchType: 'no_dq',
        arenaId: 'grand_crown_stadium',
        modeContext: 'practice',
        skipEntrances: true,
        participants: [
          { wrestlerId: this.selectedPlayerId, team: 0, control: 'player1' },
          { wrestlerId: 'marcus-vance', team: 1, control: 'ai' },
        ],
      });
    });
  }

  /**
   * Consolidated LOCKER ROOM hub: Gear & Face Studio, Create-A-Wrestler, 6 Championships & Iron Case, 4K Posters, HD Packs.
   */
  private renderLockerRoom(): void {
    const p = this.engine.career.profile;
    const d = this.cawDraft;
    const allWrestlers = this.engine.career.getAllWrestlers().filter((w) => w.unlocked);
    const activeW = this.engine.career.getWrestlerById(this.selectedPlayerId);
    const curOutfit = activeW.selectedOutfit ?? 'default';
    const baseOptions = this.engine.career.getAllWrestlers().filter((w) => !w.isCustom && w.gender === d.gender);
    const lb = this.lightboxPosterId ? OFFICIAL_POSTERS.find((x) => x.id === this.lightboxPosterId) : null;
    const manifest = this.engine.packs.manifest;
    const totalOptional = manifest ? formatMB(manifest.totalOptionalBytes) : 'Loading...';

    let body = '';
    if (this.lockerRoomTab === 'gear') {
      body = `
        <div style="max-width:450px;">
          <div class="card">
            <span class="badge">LIVE 3D PREVIEW ON RIGHT</span>
            <h4 style="margin-top:6px;">${activeW.name} &mdash; "${activeW.nickname}"</h4>
            <p style="margin-bottom:10px;">Select any superstar and equip realistic selectable attire. Every outfit visibly renders in entrances &amp; matches and persists between sessions.</p>
            <div class="form-row">
              <label>Superstar</label>
              <select id="gear-wrestler">
                ${allWrestlers.map((w) => `<option value="${w.id}" ${w.id === activeW.id ? 'selected' : ''}>${w.name} (${w.gender === 'female' ? 'W' : 'M'})</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>Camera Angle</label>
              <button class="btn btn-sm ${this.closeUpFaceInspect ? 'btn-primary' : ''}" id="btn-studio-closeup">
                ${this.closeUpFaceInspect ? 'CLOSE-UP FACE ACTIVE' : 'INSPECT FACE CLOSE-UP'}
              </button>
            </div>
            <h4 style="margin-top:10px;">SELECTABLE ATTIRE &amp; SKINS (4 VARIANTS)</h4>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
              ${OUTFIT_ORDER.map(
                (o) => `
                <button class="btn btn-sm ${curOutfit === o ? 'btn-primary' : ''}" data-set-outfit="${o}">
                  ${OUTFIT_LABELS[o]}
                </button>`
              ).join('')}
            </div>
            <p style="margin-top:10px;color:#7dd3fc;">
              Active Anatomy: ${activeW.heightCm} cm &bull; ${activeW.weightLbs} lbs &bull; Facial Rig: 29 Bones + 4 FACS Morph Targets
            </p>
          </div>
        </div>
      `;
    } else if (this.lockerRoomTab === 'create') {
      body = `
        <div class="grid-2">
          <div class="card">
            <h4>IDENTITY, PHYSIQUE &amp; ATTIRE</h4>
            <div class="form-row"><label>Superstar Name</label><input type="text" id="caw-name" value="${d.name}"/></div>
            <div class="form-row"><label>Ring Nickname</label><input type="text" id="caw-nick" value="${d.nickname}"/></div>
            <div class="form-row">
              <label>Division / Gender</label>
              <select id="caw-gender">
                <option value="male" ${d.gender === 'male' ? 'selected' : ''}>Men's Division</option>
                <option value="female" ${d.gender === 'female' ? 'selected' : ''}>Women's Division</option>
              </select>
            </div>
            <div class="form-row">
              <label>Anatomical Head &amp; Body Rig</label>
              <select id="caw-base">
                ${baseOptions.map((b) => `<option value="${b.id}" ${b.id === d.baseModelId ? 'selected' : ''}>${b.name} (${b.archetype})</option>`).join('')}
              </select>
            </div>
            <div class="form-row">
              <label>Attire Style</label>
              <select id="caw-outfit">
                ${OUTFIT_ORDER.map((o) => `<option value="${o}" ${d.outfit === o ? 'selected' : ''}>${OUTFIT_LABELS[o]}</option>`).join('')}
              </select>
            </div>
            <div class="form-row"><label>Height (${d.heightCm} cm)</label><input type="range" id="caw-height" min="162" max="206" value="${d.heightCm}"/></div>
            <div class="form-row"><label>Weight (${d.weightLbs} lbs)</label><input type="range" id="caw-weight" min="120" max="315" value="${d.weightLbs}"/></div>
            <div class="form-row"><label>Gear Accent Color</label><input type="color" id="caw-color" value="${d.primaryHex}"/></div>
          </div>

          <div class="card">
            <h4>STYLE, MOVESET &amp; ENTRANCE</h4>
            <div class="form-row">
              <label>Wrestling Style</label>
              <select id="caw-style">
                ${(['Powerhouse', 'Technical', 'High-Flyer', 'Submission'] as WrestlingStyle[])
                  .map((s) => `<option value="${s}" ${d.style === s ? 'selected' : ''}>${s}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-row">
              <label>Entrance Style</label>
              <select id="caw-ent">
                ${(['champion', 'heavyweight', 'high_energy', 'technical', 'female_superstar', 'tag_team'] as EntranceStyle[])
                  .map((e) => `<option value="${e}" ${d.entranceStyle === e ? 'selected' : ''}>${e.toUpperCase()}</option>`)
                  .join('')}
              </select>
            </div>
            <div class="form-row"><label>Signature Move Name</label><input type="text" id="caw-sig" value="${d.signatureName}"/></div>
            <div class="form-row"><label>Finisher Move Name</label><input type="text" id="caw-fin" value="${d.finisherName}"/></div>
            <div class="form-row"><label>Power (${d.power})</label><input type="range" id="caw-pwr" min="65" max="98" value="${d.power}"/></div>
            <div class="form-row"><label>Speed (${d.speed})</label><input type="range" id="caw-spd" min="65" max="98" value="${d.speed}"/></div>
            <div class="form-row"><label>Technical (${d.technical})</label><input type="range" id="caw-tec" min="65" max="98" value="${d.technical}"/></div>
            <p style="margin-top:8px;color:#38bdf8;">Saved Custom Superstars: <strong>${this.engine.career.profile.customWrestlers.length}</strong></p>
          </div>
        </div>
      `;
    } else if (this.lockerRoomTab === 'championships') {
      body = `
        <div class="card selected" style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <span class="badge ${p.ironCase.available ? 'badge-green' : 'badge-red'}">${p.ironCase.available ? 'IRON CASE CONTRACT ACTIVE' : 'IRON CASE CASHED IN'}</span>
              <h4 style="margin-top:5px;">IRON CASE BRIEFCASE HOLDER: ${p.ironCase.holderName}</h4>
              <p>After any Championship Match concludes, tap "CASH IN IRON CASE BRIEFCASE" on the victory screen to force an immediate impromptu title match!</p>
            </div>
            <span style="font-size:12px;color:#facc15;font-weight:800;">Cash-Ins Used: ${p.ironCase.cashedInCount}</span>
          </div>
        </div>

        <div class="grid-3" style="margin-bottom:14px;">
          ${p.titleHistory
            .map(
              (t) => `
            <div class="card" style="border-top:3px solid ${t.beltAccentHex || '#d4af37'};">
              <span class="badge">&#127942; OFFICIAL 3D BELT</span>
              <h4 style="margin-top:6px;color:#facc15;">${t.titleName}</h4>
              <p>Current Champion: <strong style="color:#fff;">${t.holderName}</strong></p>
              <p>${t.defenses} Defenses &bull; Won ${t.wonDate}</p>
              <p style="margin-top:4px;">Former: ${t.previousHolders.join(', ') || 'Inaugural Reign'}</p>
            </div>`
            )
            .join('')}
        </div>

        <div class="card">
          <h4>ACHIEVEMENTS (${p.achievements.length} / ${ACHIEVEMENTS.length})</h4>
          <div class="grid-3" style="margin-top:8px;">
            ${ACHIEVEMENTS.map((a) => {
              const got = p.achievements.includes(a.id);
              return `
                <div class="card ${got ? 'selected' : ''}" style="opacity:${got ? 1 : 0.55};">
                  <span class="badge ${got ? 'badge-green' : ''}">${got ? 'UNLOCKED' : 'LOCKED'}</span>
                  <h4 style="margin-top:4px;">${a.title}</h4>
                  <p>${a.description}</p>
                </div>`;
            }).join('')}
          </div>
        </div>
      `;
    } else if (this.lockerRoomTab === 'posters') {
      body = `
        <div class="card" style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
            <div>
              <h4>IRON CROWN OFFICIAL METALLIC BRAND KIT (PNG + SVG)</h4>
              <p>Original 3D Metallic Crown Emblem &bull; Created by Sardar Mobeen &bull; Mobeen Digital Solutions</p>
            </div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <img src="./assets/brand/iron-crown-logo-primary.png" alt="Primary Logo" style="height:54px;background:#06080f;padding:4px;border-radius:6px;border:1px solid rgba(212,175,55,0.4);"/>
              <img src="./assets/brand/iron-crown-logo-horizontal.png" alt="Horizontal Logo" style="height:44px;background:#06080f;padding:4px;border-radius:6px;border:1px solid rgba(212,175,55,0.4);"/>
              <img src="./assets/brand/iron-crown-app-icon.png" alt="App Icon" style="height:52px;border-radius:10px;border:1px solid rgba(212,175,55,0.5);"/>
              <img src="./assets/brand/iron-crown-logo-mono.png" alt="Monochrome Logo" style="height:48px;background:#06080f;padding:4px;border-radius:6px;border:1px solid rgba(255,255,255,0.25);"/>
            </div>
          </div>
        </div>

        <div class="grid-3">
          ${OFFICIAL_POSTERS.map(
            (po) => `
            <div class="card">
              <img src="./assets/posters/${po.id}.jpg" alt="${po.title}" class="poster-thumb" style="cursor:pointer;" data-open-poster="${po.id}"/>
              <h4>${po.title}</h4>
              <p>${po.subtitle}</p>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-top:7px;">
                <span class="badge">4K + WALLPAPER PACK</span>
                <button class="btn btn-sm" data-open-poster="${po.id}">VIEW FULL</button>
              </div>
            </div>`
          ).join('')}
        </div>
      `;
    } else {
      body = `
        <div class="card" style="margin-bottom:12px;border-color:rgba(56,189,248,0.45);">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <h4>MODULAR CONTENT ARCHITECTURE (ZERO FAKE PADDING)</h4>
              <p style="color:#7dd3fc;">${this.packStorageText} &bull; Total Available Optional Packs: <strong>${totalOptional}</strong></p>
              <p style="margin-top:4px;color:#cbd5e1;">${manifest?.honestyNotice ?? 'Every pack is SHA256-verified and contains real textures, arenas, audio, choreography, or 4K posters — never dummy bytes.'}</p>
            </div>
            <span class="badge badge-cyan">SHA256 VERIFIED</span>
          </div>
        </div>
        <div class="grid-2">
          ${
            manifest
              ? manifest.packs
                  .map((pk) => {
                    const prog = this.engine.packs.getProgress(pk.id);
                    const installed = this.engine.packs.isInstalled(pk.id);
                    return `
                    <div class="card ${installed ? 'selected' : ''}">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                        <span class="badge ${installed ? 'badge-green' : ''}">${installed ? 'INSTALLED' : `v${pk.version}`}</span>
                        <span style="font-size:11px;font-weight:800;color:#facc15;">${formatMB(pk.totalBytes)} (${pk.fileCount} files)</span>
                      </div>
                      <h4>${pk.title}</h4>
                      <p style="margin-bottom:6px;">${pk.description}</p>
                      <p style="font-family:monospace;font-size:10px;color:#94a3b8;margin-bottom:6px;">SHA256: ${pk.sha256.slice(0, 20)}&hellip;</p>
                      ${
                        prog.state === 'downloading' || prog.state === 'verifying'
                          ? `<div class="bar-track" style="height:8px;margin-bottom:6px;"><div class="bar-mom ready" style="width:${prog.progressPct}%;"></div></div>
                             <p style="color:#7dd3fc;margin-bottom:6px;">${prog.detail ?? prog.state}</p>`
                          : prog.detail
                            ? `<p style="color:#6ee7b7;margin-bottom:6px;">${prog.detail}</p>`
                            : ''
                      }
                      <div style="display:flex;gap:8px;">
                        ${
                          installed
                            ? `<button class="btn btn-crimson btn-sm" data-uninstall-pack="${pk.id}">UNINSTALL PACK</button>`
                            : `<button class="btn btn-primary btn-sm" data-install-pack="${pk.id}" ${prog.state === 'downloading' || prog.state === 'verifying' ? 'disabled' : ''}>DOWNLOAD &amp; VERIFY</button>`
                        }
                      </div>
                    </div>`;
                  })
                  .join('')
              : '<div class="card"><p>Loading packs-manifest.json...</p></div>'
          }
        </div>
      `;
    }

    this.root.innerHTML = `
      <div class="screen-overlay ${this.lockerRoomTab === 'gear' ? 'transparent-peek' : ''}">
        <div class="screen-header">
          <h2>LOCKER ROOM &bull; GEAR, TITLES, POSTERS &amp; PACKS</h2>
          <div style="display:flex;gap:8px;">
            <button class="btn" id="btn-back">MAIN MENU</button>
            ${this.lockerRoomTab === 'create' ? '<button class="btn btn-primary" id="btn-save-caw">SAVE SUPERSTAR</button>' : ''}
          </div>
        </div>
        <div class="tabs">
          <button class="tab-btn ${this.lockerRoomTab === 'gear' ? 'active' : ''}" data-lrt="gear">GEAR &amp; FACE STUDIO</button>
          <button class="tab-btn ${this.lockerRoomTab === 'create' ? 'active' : ''}" data-lrt="create">CREATE SUPERSTAR (CAW)</button>
          <button class="tab-btn ${this.lockerRoomTab === 'championships' ? 'active' : ''}" data-lrt="championships">6 CHAMPIONSHIPS &amp; IRON CASE</button>
          <button class="tab-btn ${this.lockerRoomTab === 'posters' ? 'active' : ''}" data-lrt="posters">4K POSTER GALLERY</button>
          <button class="tab-btn ${this.lockerRoomTab === 'packs' ? 'active' : ''}" data-lrt="packs">HD ASSET PACKS</button>
        </div>
        <div class="screen-content">${body}</div>
      </div>
      ${
        lb
          ? `
        <div class="poster-lightbox" id="poster-lightbox">
          <img src="./assets/posters/${lb.id}.jpg" alt="${lb.title}"/>
          <h3 style="margin:12px 0 4px;color:#facc15;">${lb.title}</h3>
          <p style="margin:0 0 12px;font-size:12px;color:#cbd5e1;">${lb.subtitle} &bull; Full 4K Landscape, Portrait, Square &amp; Mobile Wallpaper included in Event &amp; Poster Pack</p>
          <button class="btn btn-primary" id="btn-close-lb">CLOSE PREVIEW</button>
        </div>`
          : ''
      }
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelectorAll<HTMLElement>('[data-lrt]').forEach((el) => {
      el.addEventListener('click', () => {
        this.lockerRoomTab = el.dataset.lrt as typeof this.lockerRoomTab;
        this.engine.audio.playUI('click');
        if (this.lockerRoomTab === 'packs') void this.refreshPackStorage();
        this.render();
      });
    });

    this.root.querySelector('#gear-wrestler')?.addEventListener('change', (e) => {
      this.selectedPlayerId = (e.target as HTMLSelectElement).value;
      const w = this.engine.career.getWrestlerById(this.selectedPlayerId);
      void this.engine.showMenuShowcase(w.id, this.selectedArena, w.selectedOutfit, this.closeUpFaceInspect);
      this.render();
    });
    this.root.querySelector('#btn-studio-closeup')?.addEventListener('click', () => {
      this.closeUpFaceInspect = !this.closeUpFaceInspect;
      void this.engine.showMenuShowcase(activeW.id, this.selectedArena, activeW.selectedOutfit, this.closeUpFaceInspect);
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>('[data-set-outfit]').forEach((el) => {
      el.addEventListener('click', () => {
        const outfit = el.dataset.setOutfit as OutfitVariant;
        this.engine.career.setWrestlerOutfit(activeW.id, outfit);
        this.engine.audio.playUI('confirm');
        void this.engine.showMenuShowcase(activeW.id, this.selectedArena, outfit, this.closeUpFaceInspect);
        this.render();
      });
    });

    this.root.querySelector('#caw-gender')?.addEventListener('change', (e) => {
      d.gender = (e.target as HTMLSelectElement).value as 'male' | 'female';
      const first = this.engine.career.getAllWrestlers().find((w) => !w.isCustom && w.gender === d.gender);
      if (first) d.baseModelId = first.id;
      this.render();
    });
    this.root.querySelector('#btn-save-caw')?.addEventListener('click', () => {
      d.name = (this.root.querySelector('#caw-name') as HTMLInputElement).value.trim() || 'Custom Star';
      d.nickname = (this.root.querySelector('#caw-nick') as HTMLInputElement).value.trim() || 'The Contender';
      d.baseModelId = (this.root.querySelector('#caw-base') as HTMLSelectElement).value;
      d.outfit = (this.root.querySelector('#caw-outfit') as HTMLSelectElement).value as OutfitVariant;
      d.heightCm = Number((this.root.querySelector('#caw-height') as HTMLInputElement).value);
      d.weightLbs = Number((this.root.querySelector('#caw-weight') as HTMLInputElement).value);
      d.primaryHex = (this.root.querySelector('#caw-color') as HTMLInputElement).value;
      d.style = (this.root.querySelector('#caw-style') as HTMLSelectElement).value as WrestlingStyle;
      d.entranceStyle = (this.root.querySelector('#caw-ent') as HTMLSelectElement).value as EntranceStyle;
      d.signatureName = (this.root.querySelector('#caw-sig') as HTMLInputElement).value.trim() || 'Signature Slam';
      d.finisherName = (this.root.querySelector('#caw-fin') as HTMLInputElement).value.trim() || 'Crown Finisher';
      d.power = Number((this.root.querySelector('#caw-pwr') as HTMLInputElement).value);
      d.speed = Number((this.root.querySelector('#caw-spd') as HTMLInputElement).value);
      d.technical = Number((this.root.querySelector('#caw-tec') as HTMLInputElement).value);

      const base = this.engine.career.getWrestlerById(d.baseModelId);
      const r = parseInt(d.primaryHex.slice(1, 3), 16);
      const g = parseInt(d.primaryHex.slice(3, 5), 16);
      const b = parseInt(d.primaryHex.slice(5, 7), 16);
      const id = `caw_${Date.now().toString(36)}`;
      const custom: WrestlerProfile = {
        ...base,
        id,
        name: d.name,
        nickname: d.nickname,
        gender: d.gender,
        division: d.gender === 'female' ? 'womens' : 'custom',
        archetype: 'Custom Superstar',
        style: d.style,
        heightCm: d.heightCm,
        weightLbs: d.weightLbs,
        hometown: 'Custom Training Center',
        championship: null,
        unlocked: true,
        entranceStyle: d.entranceStyle,
        entranceColors: [d.primaryHex, '#d4af37'],
        signatureName: d.signatureName,
        finisherName: d.finisherName,
        selectedOutfit: d.outfit,
        stats: {
          power: d.power,
          speed: d.speed,
          technical: d.technical,
          stamina: d.stamina,
          toughness: 86,
          charisma: 90,
        },
        appearance: { ...base.appearance, primaryColor: [r, g, b] },
        isCustom: true,
        baseModelId: d.baseModelId,
      };
      this.engine.career.saveCustomWrestler(custom);
      this.engine.career.setWrestlerOutfit(custom.id, d.outfit);
      this.selectedPlayerId = custom.id;
      this.engine.audio.playUI('confirm');
      void this.engine.showMenuShowcase(custom.id, this.selectedArena, d.outfit);
      this.showScreen('match_setup');
    });

    this.root.querySelectorAll<HTMLElement>('[data-open-poster]').forEach((el) => {
      el.addEventListener('click', () => {
        this.lightboxPosterId = el.dataset.openPoster!;
        this.render();
      });
    });
    this.root.querySelector('#btn-close-lb')?.addEventListener('click', () => {
      this.lightboxPosterId = null;
      this.render();
    });
    this.root.querySelectorAll<HTMLElement>('[data-install-pack]').forEach((el) => {
      el.addEventListener('click', async () => {
        const id = el.dataset.installPack!;
        await this.engine.packs.installPack(id, () => {
          if (this.screen === 'locker_room' && this.lockerRoomTab === 'packs') this.render();
        });
        await this.refreshPackStorage();
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-uninstall-pack]').forEach((el) => {
      el.addEventListener('click', async () => {
        await this.engine.packs.uninstallPack(el.dataset.uninstallPack!);
        await this.refreshPackStorage();
      });
    });
  }

  private renderMultiplayer(): void {
    const mp = this.engine.mp!;
    const room = this.mpRoom;
    const roster = this.engine.career.getAllWrestlers().filter((w) => w.unlocked);

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>MULTIPLAYER ARENA &bull; 1v1, 2v2 &amp; 3v3 TEAM ROOMS</h2>
          <button class="btn" id="btn-back">MAIN MENU</button>
        </div>
        <div class="screen-content">
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <span class="badge badge-green">OFFLINE AI TEAMS &amp; LOCAL 2P: VERIFIED</span>
            <span class="badge badge-green">WI-FI / LAN (2&ndash;6 PLAYERS): VERIFIED</span>
            <span class="badge badge-red">ONLINE PUBLIC SERVER: NOT READY (Local/LAN verified only)</span>
          </div>

          <div class="grid-2">
            <div class="card">
              <span class="badge badge-green">OFFLINE &amp; LOCAL MULTIPLAYER</span>
              <h4 style="margin-top:6px;">INSTANT 2P VERSUS, 2v2 TAG &amp; 3v3 SIX-PERSON TAG</h4>
              <p style="margin-bottom:8px;">Player 1: WASD / Touch / Gamepad 1. Player 2: Arrows / Gamepad 2. AI teammates automatically perform hot tags, pin breakups, and double-team finishers.</p>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button class="btn btn-primary btn-sm" id="btn-mp-local2p">LOCAL 2P (1v1) &#9654;</button>
                <button class="btn btn-sm" id="btn-mp-offline-2v2">OFFLINE 2v2 TAG &#9654;</button>
                <button class="btn btn-sm" id="btn-mp-offline-3v3">OFFLINE 3v3 TAG &#9654;</button>
              </div>
            </div>

            <div class="card">
              <span class="badge badge-cyan">WI-FI / LAN &amp; SELF-HOSTED SERVER (2&ndash;6 PLAYERS)</span>
              <h4 style="margin-top:6px;">AUTHORITATIVE WEBSOCKET MULTIPLAYER SERVER</h4>
              <p style="margin-bottom:6px;">Status: <strong style="color:${mp.status === 'connected' ? '#10b981' : '#facc15'};">${this.mpStatusText}</strong></p>
              <div class="form-row">
                <label>Server URL (LAN ws:// or Hosted wss://)</label>
                <input type="text" id="mp-url" value="${this.mpServerUrl}"/>
              </div>
              <div class="form-row">
                <label>Room Match Type</label>
                <select id="mp-match-type">
                  <option value="one_on_one" ${this.mpMatchType === 'one_on_one' ? 'selected' : ''}>1v1 One-on-One (2P)</option>
                  <option value="tag_team_2v2" ${this.mpMatchType === 'tag_team_2v2' ? 'selected' : ''}>2v2 Tag Team (4P)</option>
                  <option value="six_person" ${this.mpMatchType === 'six_person' ? 'selected' : ''}>3v3 Six-Person Tag (6P)</option>
                  <option value="mixed_tag" ${this.mpMatchType === 'mixed_tag' ? 'selected' : ''}>Mixed Tag Team (4P)</option>
                  <option value="triple_threat" ${this.mpMatchType === 'triple_threat' ? 'selected' : ''}>Triple Threat (3P)</option>
                  <option value="fatal_four_way" ${this.mpMatchType === 'fatal_four_way' ? 'selected' : ''}>Fatal Four-Way (4P)</option>
                </select>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button class="btn btn-primary btn-sm" id="btn-mp-connect">CONNECT SERVER</button>
                <button class="btn btn-sm" id="btn-mp-create-lan" ${mp.status !== 'connected' ? 'disabled' : ''}>HOST LAN ROOM</button>
                <button class="btn btn-sm" id="btn-mp-create-on" ${mp.status !== 'connected' ? 'disabled' : ''}>PRIVATE CODE ROOM</button>
                <button class="btn btn-sm" id="btn-mp-quick" ${mp.status !== 'connected' ? 'disabled' : ''}>QUICK MATCH</button>
              </div>
              <div class="form-row" style="margin-top:8px;">
                <input type="text" id="mp-code-in" placeholder="6-CHAR ROOM CODE" value="${this.mpJoinCode}" style="text-transform:uppercase;"/>
                <button class="btn btn-sm" id="btn-mp-join" ${mp.status !== 'connected' ? 'disabled' : ''}>JOIN ROOM</button>
              </div>
            </div>
          </div>

          ${
            room
              ? `
            <div class="card selected" style="margin-top:12px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div>
                  <span class="badge">${room.mode.toUpperCase()} ROOM</span>
                  <h4 style="margin-top:4px;">ROOM CODE: <span style="color:#facc15;font-size:18px;letter-spacing:0.16em;">${room.code}</span></h4>
                  <p>Players: ${room.players.length}/${room.maxPlayers} &bull; Mode: ${room.matchType} &bull; Arena: ${room.arenaId}</p>
                </div>
                <div style="display:flex;gap:8px;">
                  <button class="btn btn-sm" id="btn-mp-team">SWITCH TEAM</button>
                  <button class="btn btn-sm" id="btn-mp-ready">TOGGLE READY</button>
                  ${mp.isHost() ? `<button class="btn btn-primary btn-sm" id="btn-mp-start">START SYNCED MATCH &#9654;</button>` : ''}
                  <button class="btn btn-crimson btn-sm" id="btn-mp-leave">LEAVE</button>
                </div>
              </div>
              <div class="form-row" style="margin-top:8px;">
                <label>Your Superstar</label>
                <select id="mp-wrestler">
                  ${roster.map((w) => `<option value="${w.id}" ${w.id === this.selectedPlayerId ? 'selected' : ''}>${w.name}</option>`).join('')}
                </select>
              </div>
              <div class="grid-3" style="margin-top:8px;">
                ${room.players
                  .map(
                    (pl) => `
                  <div class="card" style="border-top:3px solid ${pl.team === 0 ? '#d4af37' : '#dc2626'};">
                    <strong>${pl.name}</strong> ${pl.peerId === room.hostPeerId ? '<span class="badge">HOST</span>' : ''}
                    <p>Team ${pl.team === 0 ? 'GOLD (A)' : 'CRIMSON (B)'} &bull; ${this.engine.career.getWrestlerById(pl.wrestlerId).name}</p>
                    <p>${pl.ready ? '<span style="color:#10b981;font-weight:700;">READY</span>' : 'NOT READY'}</p>
                  </div>`
                  )
                  .join('')}
              </div>
            </div>
          `
              : ''
          }
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelector('#btn-mp-local2p')?.addEventListener('click', () => {
      this.local2PEnabled = true;
      this.launchMatch({
        matchType: 'one_on_one',
        arenaId: this.selectedArena,
        modeContext: 'multiplayer',
        participants: [
          { wrestlerId: this.selectedPlayerId, team: 0, control: 'player1' },
          { wrestlerId: this.selectedOpponentId, team: 1, control: 'player2' },
        ],
      });
    });
    this.root.querySelector('#btn-mp-offline-2v2')?.addEventListener('click', () => {
      this.launchMatch({
        matchType: 'tag_team_2v2',
        arenaId: 'iron_pulse_weekly',
        modeContext: 'multiplayer',
        eventTitle: 'IRON PULSE 2v2 TAG SHOWDOWN',
        participants: [
          { wrestlerId: 'jax-holloway', team: 0, control: 'player1' },
          { wrestlerId: 'rico-vega', team: 0, control: 'ai' },
          { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
          { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
        ],
      });
    });
    this.root.querySelector('#btn-mp-offline-3v3')?.addEventListener('click', () => {
      this.launchMatch({
        matchType: 'six_person',
        arenaId: 'grand_crown_stadium',
        modeContext: 'multiplayer',
        eventTitle: 'GRAND CROWN 3v3 SIX-PERSON TAG',
        participants: [
          { wrestlerId: 'jax-holloway', team: 0, control: 'player1' },
          { wrestlerId: 'rico-vega', team: 0, control: 'ai' },
          { wrestlerId: 'darius-cole', team: 0, control: 'ai' },
          { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
          { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
          { wrestlerId: 'vektor-kron', team: 1, control: 'ai' },
        ],
      });
    });
    this.root.querySelector('#mp-match-type')?.addEventListener('change', (e) => {
      this.mpMatchType = (e.target as HTMLSelectElement).value as MatchTypeId;
    });
    this.root.querySelector('#btn-mp-connect')?.addEventListener('click', async () => {
      this.mpServerUrl = (this.root.querySelector('#mp-url') as HTMLInputElement).value.trim() || 'ws://localhost:8787';
      await mp.connect(this.mpServerUrl);
      this.render();
    });
    this.root.querySelector('#btn-mp-create-lan')?.addEventListener('click', () => {
      const maxP = this.mpMatchType === 'six_person' ? 6 : this.mpMatchType === 'one_on_one' ? 2 : 4;
      mp.createRoom('lan', this.engine.career.profile.displayName, this.selectedPlayerId, this.mpMatchType, this.selectedArena, maxP);
    });
    this.root.querySelector('#btn-mp-create-on')?.addEventListener('click', () => {
      const maxP = this.mpMatchType === 'six_person' ? 6 : this.mpMatchType === 'one_on_one' ? 2 : 4;
      mp.createRoom('online', this.engine.career.profile.displayName, this.selectedPlayerId, this.mpMatchType, this.selectedArena, maxP);
    });
    this.root.querySelector('#btn-mp-quick')?.addEventListener('click', () => {
      mp.quickMatch(this.engine.career.profile.displayName, this.selectedPlayerId);
      this.mpStatusText = 'Searching Quick Matchmaking...';
      this.render();
    });
    this.root.querySelector('#btn-mp-join')?.addEventListener('click', () => {
      this.mpJoinCode = (this.root.querySelector('#mp-code-in') as HTMLInputElement).value.trim().toUpperCase();
      if (this.mpJoinCode) mp.joinRoom(this.mpJoinCode, this.engine.career.profile.displayName, this.selectedPlayerId);
    });
    this.root.querySelector('#btn-mp-team')?.addEventListener('click', () => {
      const me = room?.players.find((x) => x.peerId === mp.peerId);
      mp.updatePlayer({ team: me?.team === 0 ? 1 : 0 });
    });
    this.root.querySelector('#btn-mp-ready')?.addEventListener('click', () => {
      const me = room?.players.find((x) => x.peerId === mp.peerId);
      mp.updatePlayer({ ready: !me?.ready });
    });
    this.root.querySelector('#mp-wrestler')?.addEventListener('change', (e) => {
      this.selectedPlayerId = (e.target as HTMLSelectElement).value;
      const w = this.engine.career.getWrestlerById(this.selectedPlayerId);
      mp.updatePlayer({ wrestlerId: this.selectedPlayerId, outfit: w.selectedOutfit });
    });
    this.root.querySelector('#btn-mp-start')?.addEventListener('click', () => mp.startMatch());
    this.root.querySelector('#btn-mp-leave')?.addEventListener('click', () => mp.leaveRoom());
  }

  private launchMultiplayerMatch(room: MpRoomInfo): void {
    const mp = this.engine.mp!;
    const participants: MatchSetupConfig['participants'] = room.players.map((pl) => ({
      wrestlerId: pl.wrestlerId,
      team: pl.team,
      control: pl.peerId === mp.peerId ? 'player1' : 'remote',
      remotePeerId: pl.peerId,
      outfitOverride: (pl.outfit as OutfitVariant) || undefined,
    }));
    this.launchMatch({
      matchType: (room.matchType as MatchTypeId) || 'tag_team_2v2',
      arenaId: (room.arenaId as ArenaId) || 'iron_pulse_weekly',
      modeContext: 'multiplayer',
      participants,
      skipEntrances: true,
    });
  }

  private renderSettings(): void {
    const s = this.engine.settings;
    const slots = this.engine.save.listSlots();

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>SETTINGS, 7-CHANNEL AUDIO MIXER &amp; SAVES</h2>
          <button class="btn" id="btn-back">MAIN MENU</button>
        </div>
        <div class="tabs">
          <button class="tab-btn ${this.settingsTab === 'graphics' ? 'active' : ''}" data-st="graphics">GRAPHICS &amp; ANDROID PERF</button>
          <button class="tab-btn ${this.settingsTab === 'audio' ? 'active' : ''}" data-st="audio">AUDIO MIXER (7 CHANNELS)</button>
          <button class="tab-btn ${this.settingsTab === 'controls' ? 'active' : ''}" data-st="controls">CONTROLS &amp; TOUCH HUD</button>
          <button class="tab-btn ${this.settingsTab === 'saves' ? 'active' : ''}" data-st="saves">SAVE / LOAD SLOTS</button>
        </div>
        <div class="screen-content">
          ${
            this.settingsTab === 'graphics'
              ? `
            <div class="card">
              <div class="form-row">
                <label>Graphics Quality Preset (Auto-Detected on First Launch)</label>
                <select id="set-gfx">
                  ${(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[])
                    .map((q) => `<option value="${q}" ${s.graphics === q ? 'selected' : ''}>${q.toUpperCase()}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-row">
                <label>Frame Rate Cap (Mid-Range Android Thermal Mode)</label>
                <select id="set-fps">
                  <option value="30" ${s.fpsCap === 30 ? 'selected' : ''}>30 FPS (Battery &amp; Thermal Saver)</option>
                  <option value="60" ${s.fpsCap === 60 ? 'selected' : ''}>60 FPS (Smooth Broadcast)</option>
                </select>
              </div>
              <div class="form-row"><label>Dynamic Resolution Scaling (Mali / Mid-Range GPUs)</label><input type="checkbox" id="set-dynres" ${s.dynamicResolution ? 'checked' : ''}/></div>
              <div class="form-row">
                <label>AI Difficulty</label>
                <select id="set-diff">
                  ${(['rookie', 'pro', 'champion', 'legend'] as DifficultyLevel[])
                    .map((d) => `<option value="${d}" ${s.difficulty === d ? 'selected' : ''}>${d.toUpperCase()}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-row"><label>Cinematic Wrestler Entrances</label><input type="checkbox" id="set-ent" ${s.entrancesEnabled ? 'checked' : ''}/></div>
              <div class="form-row"><label>Stage Cheerleaders &amp; Dancers (Pompom Routines)</label><input type="checkbox" id="set-cheer" ${s.cheerleadersEnabled ? 'checked' : ''}/></div>
              <div class="form-row"><label>Slow-Motion Finisher Instant Replay</label><input type="checkbox" id="set-slowmo" ${s.slowMoReplayEnabled ? 'checked' : ''}/></div>
            </div>
          `
              : this.settingsTab === 'audio'
                ? `
            <div class="card">
              <div style="background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.45);padding:8px 10px;border-radius:6px;margin-bottom:10px;font-size:11px;color:#a7f3d0;">
                <strong>v2.0.0 Heavy Low-End Audio Engine:</strong> Deep bass mat slams, bronze ring bells, reverberant chair/table impacts, 5 distinct entrance genres (Heavy Rock, Dark Organ, 808 Hip-Hop, Epic Brass, Arena Synth), and authentic mat-slap ref cadence. Robotic espeak-ng TTS is disabled by default.
              </div>
              <div class="form-row">
                <label>Announcer &amp; Referee Audio Mode</label>
                <select id="set-voice">
                  <option value="stinger_only" ${s.audio.announcerVoice === 'stinger_only' ? 'selected' : ''}>Broadcast Stingers &amp; Mat-Slap Cadence (Recommended — Zero Robotic TTS)</option>
                  <option value="female_synth" ${s.audio.announcerVoice === 'female_synth' ? 'selected' : ''}>Broadcast Stingers (Female Arena Profile)</option>
                  <option value="male_synth" ${s.audio.announcerVoice === 'male_synth' ? 'selected' : ''}>Broadcast Stingers (Male Arena Profile)</option>
                </select>
              </div>
              ${(
                [
                  ['entranceMusic', 'Entrance Music (5 Distinct Genres)'],
                  ['music', 'Background & Menu Music'],
                  ['sfx', 'Wrestling Impacts, Mat & Weapons SFX'],
                  ['announcer', 'Ring Announcer & Referee Cadence'],
                  ['crowd', 'Stadium Crowd Ambience & Chants'],
                  ['commentary', 'Broadcast Commentary Stingers'],
                  ['menu', 'Menu & Interface Sounds'],
                ] as const
              )
                .map(
                  ([key, label]) => `
                <div class="form-row">
                  <label>${label} (<span data-vol-val="${key}">${Math.round(s.audio[key] * 100)}%</span>)</label>
                  <input type="range" data-vol="${key}" min="0" max="100" value="${Math.round(s.audio[key] * 100)}"/>
                </div>`
                )
                .join('')}
            </div>
          `
                : this.settingsTab === 'controls'
                  ? `
            <div class="card">
              <div class="form-row">
                <label>Show On-Screen Touch Controls on Desktop / Laptop (Auto-Shown on Mobile)</label>
                <input type="checkbox" id="set-touch-desktop" ${s.controls.showTouchControlsOnDesktop ? 'checked' : ''}/>
              </div>
              <div class="form-row">
                <label>Virtual Joystick Sensitivity (${s.controls.joystickSensitivity.toFixed(2)}x)</label>
                <input type="range" id="set-sens" min="60" max="160" value="${Math.round(s.controls.joystickSensitivity * 100)}"/>
              </div>
              <div class="form-row"><label>Android Haptic Feedback</label><input type="checkbox" id="set-hap" ${s.controls.hapticsEnabled ? 'checked' : ''}/></div>
              <div class="form-row"><label>Auto Landscape Orientation Lock</label><input type="checkbox" id="set-land" ${s.controls.autoLandscape ? 'checked' : ''}/></div>
              <p style="margin:10px 0;">Touch controls are compact semi-transparent dark-glass overlays tucked strictly into the outer bottom-left and bottom-right corners, keeping the ring center 100% unobstructed.</p>
            </div>
          `
                  : `
            <div class="grid-3">
              ${slots
                .map(
                  (sl) => `
                <div class="card">
                  <h4>SAVE SLOT ${sl.slot}</h4>
                  <p>${sl.exists ? `${sl.displayName} &bull; Week ${sl.careerWeek} &bull; ${sl.wins} Wins<br/>Saved: ${sl.savedAt?.slice(0, 16).replace('T', ' ')}` : 'Empty Slot'}</p>
                  <div style="display:flex;gap:6px;margin-top:10px;">
                    <button class="btn btn-primary btn-sm" data-save-slot="${sl.slot}">SAVE</button>
                    <button class="btn btn-sm" data-load-slot="${sl.slot}" ${sl.exists ? '' : 'disabled'}>LOAD</button>
                    <button class="btn btn-crimson btn-sm" data-del-slot="${sl.slot}" ${sl.exists ? '' : 'disabled'}>DELETE</button>
                  </div>
                </div>`
                )
                .join('')}
            </div>
          `
          }
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelectorAll<HTMLElement>('[data-st]').forEach((el) => {
      el.addEventListener('click', () => {
        this.settingsTab = el.dataset.st as typeof this.settingsTab;
        this.render();
      });
    });

    this.root.querySelector('#set-gfx')?.addEventListener('change', (e) => {
      this.engine.applyGraphicsQuality((e.target as HTMLSelectElement).value as GraphicsQuality);
    });
    this.root.querySelector('#set-fps')?.addEventListener('change', (e) => {
      s.fpsCap = Number((e.target as HTMLSelectElement).value) === 30 ? 30 : 60;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-dynres')?.addEventListener('change', (e) => {
      s.dynamicResolution = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-diff')?.addEventListener('change', (e) => {
      s.difficulty = (e.target as HTMLSelectElement).value as DifficultyLevel;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-ent')?.addEventListener('change', (e) => {
      s.entrancesEnabled = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-cheer')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      s.cheerleadersEnabled = checked;
      s.stagePerformersEnabled = checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-slowmo')?.addEventListener('change', (e) => {
      s.slowMoReplayEnabled = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-voice')?.addEventListener('change', (e) => {
      s.audio.announcerVoice = (e.target as HTMLSelectElement).value as 'stinger_only' | 'female_synth' | 'male_synth';
      this.engine.save.saveSettings(s);
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((el) => {
      el.addEventListener('input', () => {
        const key = el.dataset.vol as Exclude<keyof typeof s.audio, 'announcerVoice'>;
        s.audio[key] = Number(el.value) / 100;
        const lbl = this.root.querySelector(`[data-vol-val="${key}"]`);
        if (lbl) lbl.textContent = `${el.value}%`;
        this.engine.audio.setSettings(s.audio);
        this.engine.save.saveSettings(s);
      });
    });
    this.root.querySelector('#set-touch-desktop')?.addEventListener('change', (e) => {
      s.controls.showTouchControlsOnDesktop = (e.target as HTMLInputElement).checked;
      this.engine.controls.updateSettings(s.controls);
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-sens')?.addEventListener('input', (e) => {
      s.controls.joystickSensitivity = Number((e.target as HTMLInputElement).value) / 100;
      this.engine.controls.updateSettings(s.controls);
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-hap')?.addEventListener('change', (e) => {
      s.controls.hapticsEnabled = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-land')?.addEventListener('change', (e) => {
      s.controls.autoLandscape = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });

    this.root.querySelectorAll<HTMLElement>('[data-save-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.save.saveSlot(Number(el.dataset.saveSlot), this.engine.career.profile);
        this.engine.audio.playUI('confirm');
        this.render();
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-load-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        const loaded = this.engine.save.loadSlot(Number(el.dataset.loadSlot));
        if (loaded) {
          this.engine.career.profile = loaded;
          this.engine.audio.playUI('confirm');
          this.render();
        }
      });
    });
    this.root.querySelectorAll<HTMLElement>('[data-del-slot]').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.save.deleteSlot(Number(el.dataset.delSlot));
        this.render();
      });
    });
  }

  private renderEntranceOverlay(): void {
    const b = this.lastBanner;
    this.root.innerHTML = `
      <div class="entrance-overlay">
        <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
          ${b?.eventBanner ? `<span class="badge badge-red" style="font-size:11px;padding:4px 10px;">LIVE: ${b.eventBanner}</span>` : '<span></span>'}
          <button class="btn btn-primary btn-sm" id="btn-skip-entrance">SKIP ENTRANCE &#9197;</button>
        </div>
        ${
          b && b.active
            ? `
          <div class="entrance-plate" style="border-left-color:${b.colors[0]};">
            <div class="ent-style">${b.styleLabel}</div>
            <div class="ent-name">${b.name}</div>
            <div class="ent-meta">"${b.nickname}" &bull; ${b.hometown} &bull; ${b.weightLbs} lbs</div>
            ${b.championship ? `<div class="badge" style="margin-top:6px;">&#127942; ${b.championship}</div>` : ''}
          </div>`
            : '<div></div>'
        }
      </div>
    `;
    this.root.querySelector('#btn-skip-entrance')?.addEventListener('click', () => {
      this.engine.skipEntrance();
    });
  }

  private renderHudShell(): void {
    this.root.innerHTML = `
      <div class="match-hud" id="ic-match-hud">
        <div class="hud-top">
          <div class="hud-fighters-bar" id="hud-fighters"></div>
          <div class="hud-center-info">
            <div id="hud-event-title" style="font-size:8px;letter-spacing:0.12em;color:#fca5a5;">IRON CROWN LIVE</div>
            <div id="hud-match-name" style="font-size:10px;font-weight:800;color:#facc15;">MATCH</div>
            <div id="hud-clock" style="font-size:14px;font-weight:900;">00:00</div>
            <div id="hud-extra" style="font-size:9px;color:#38bdf8;"></div>
            <button class="btn btn-sm" id="btn-pause-match" style="margin-top:3px;padding:2px 9px;">PAUSE</button>
          </div>
        </div>
        <div id="hud-center-alerts" style="display:flex;flex-direction:column;gap:6px;align-items:center;margin-top:6px;margin-bottom:auto;"></div>
        <div id="hud-bottom-hints" style="display:flex;flex-direction:column;align-items:center;margin-bottom:4px;"></div>
      </div>
    `;
    this.root.querySelector('#btn-pause-match')?.addEventListener('click', () => {
      this.engine.setPaused(true);
      this.showScreen('pause');
    });
    if (this.lastHud) this.patchHudDom(this.lastHud);
  }

  private patchHudDom(s: CombatHudSnapshot): void {
    const fightersEl = this.root.querySelector('#hud-fighters');
    const eventEl = this.root.querySelector('#hud-event-title');
    const nameEl = this.root.querySelector('#hud-match-name');
    const clockEl = this.root.querySelector('#hud-clock');
    const extraEl = this.root.querySelector('#hud-extra');
    const alertsEl = this.root.querySelector('#hud-center-alerts');
    const hintsEl = this.root.querySelector('#hud-bottom-hints');
    if (!fightersEl || !eventEl || !nameEl || !clockEl || !extraEl || !alertsEl || !hintsEl) return;

    eventEl.textContent = (s.eventTitle || 'IRON CROWN LIVE').toUpperCase();
    nameEl.textContent = s.matchName.toUpperCase();
    const displaySec = s.ironManRemainingSec > 0 ? s.ironManRemainingSec : s.elapsedSec;
    const mins = Math.floor(displaySec / 60).toString().padStart(2, '0');
    const secs = Math.floor(displaySec % 60).toString().padStart(2, '0');
    clockEl.textContent = `${mins}:${secs}`;

    const extras: string[] = [];
    if (s.ironManRemainingSec > 0) extras.push(`SCORE ${s.ironManScores[0] ?? 0} - ${s.ironManScores[1] ?? 0}`);
    if (s.rumbleRemaining > 0) extras.push(`NEXT ENTRANTS: ${s.rumbleRemaining}`);
    extraEl.textContent = extras.join(' • ');

    const isSix = s.fighters.length > 4;
    fightersEl.innerHTML = s.fighters
      .slice(0, 6)
      .map((f) => {
        const hpPct = Math.max(0, Math.min(100, Math.round((f.hp / Math.max(1, f.maxHp)) * 100)));
        const momLabel = f.momentum >= 100 ? `FIN: ${f.finisherName}` : f.momentum >= 75 ? `SIG: ${f.signatureName}` : `MOM ${f.momentum}%`;
        return `
        <div class="fighter-plate ${isSix ? 'compact' : ''} team-${f.team % 2} ${f.eliminated ? 'eliminated' : ''}">
          <div class="fp-head">
            <span>${f.name}${!f.legal ? ' (TAG)' : ''}</span>
            <span>${f.hp}/${f.maxHp}</span>
          </div>
          <div class="bar-track"><div class="bar-hp" style="width:${hpPct}%;"></div></div>
          <div class="bar-track" style="height:4px;"><div class="bar-stam" style="width:${f.stamina}%;"></div></div>
          <div class="bar-track" style="height:5px;"><div class="bar-mom ${f.momentum >= 75 ? 'ready' : ''}" style="width:${f.momentum}%;"></div></div>
          <div style="font-size:8px;color:${f.momentum >= 100 ? '#facc15' : '#94a3b8'};display:flex;justify-content:space-between;">
            <span>${momLabel}</span>
            ${f.beltProgress > 0 ? `<span style="color:#facc15;">OBJ ${f.beltProgress}%</span>` : f.ringOutCount > 0 ? `<span style="color:#fca5a5;">OUT ${f.ringOutCount}/10</span>` : ''}
          </div>
        </div>`;
      })
      .join('');

    let alertsHtml = '';
    if (s.slowMoReplayActive) {
      alertsHtml += `<div class="slowmo-badge">&#9679; FINISHER SLOW-MO INSTANT REPLAY</div>`;
    }
    if (s.nearFallZoomActive) {
      alertsHtml += `<div class="reversal-flash" style="background:#ef4444;color:#fff;">2.9 NEAR FALL DRAMA!</div>`;
    }
    if (s.trainingStepText) {
      alertsHtml += `<div class="context-pill" style="border-color:#facc15;color:#fef08a;">ACADEMY OBJECTIVE: ${s.trainingStepText}</div>`;
    }
    if (s.bannerText) {
      alertsHtml += `<div class="hud-banner">${s.bannerText}</div>`;
    }
    if (s.reversalPrompt) {
      alertsHtml += `<div class="reversal-flash">PRESS REVERSE (L) NOW!</div>`;
    }
    if (s.pinState?.active) {
      alertsHtml += `
        <div class="hud-minigame">
          <div style="font-size:12px;color:#facc15;font-weight:800;">PINFALL COUNT: ${s.pinState.count} / 3</div>
          <div style="font-size:11px;margin:4px 0;">${s.pinState.pinnerName} pinning ${s.pinState.pinnedName}</div>
          <div class="bar-track" style="height:10px;"><div class="bar-mom ready" style="width:${s.pinState.kickoutMeter}%;"></div></div>
          <div style="font-size:10px;color:#cbd5e1;">${s.pinState.isPlayerPinned ? 'MASH STRIKE / REVERSE TO KICK OUT!' : 'KICKOUT RESISTANCE'}</div>
        </div>`;
    }
    if (s.submissionState?.active) {
      alertsHtml += `
        <div class="hud-minigame">
          <div style="font-size:12px;color:#ef4444;font-weight:800;">SUBMISSION HOLD!</div>
          <div style="font-size:11px;margin:4px 0;">${s.submissionState.attackerName} vs ${s.submissionState.victimName}</div>
          <div class="bar-track" style="height:10px;"><div class="bar-hp" style="width:${s.submissionState.progress}%;"></div></div>
          <div style="font-size:10px;color:#cbd5e1;">${s.submissionState.isPlayerVictim ? 'MASH STRIKE / REVERSE TO BREAK FREE!' : 'TAP-OUT PRESSURE'}</div>
        </div>`;
    }
    if (s.lmsCount?.active) {
      alertsHtml += `<div class="hud-minigame"><div style="font-size:18px;font-weight:900;color:#facc15;">LAST MAN STANDING: ${s.lmsCount.count} / 10</div></div>`;
    }
    alertsEl.innerHTML = alertsHtml;
    hintsEl.innerHTML = s.contextHint ? `<div class="context-pill">${s.contextHint}</div>` : '';
  }

  private renderPauseOverlay(): void {
    const touchOn = this.engine.controls.shouldShowTouchOverlay();
    this.root.innerHTML = `
      <div class="screen-overlay" style="justify-content:center;align-items:center;">
        <div class="victory-card" style="max-width:420px;">
          <h2 style="margin-top:0;color:#facc15;">MATCH PAUSED</h2>
          <p style="font-size:12px;color:#94a3b8;">FPS: ${this.engine.getAverageFps()} &bull; Quality: ${this.engine.settings.graphics.toUpperCase()} &bull; Cap: ${this.engine.settings.fpsCap} FPS</p>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">
            <button class="btn btn-primary" id="btn-resume">RESUME MATCH</button>
            <button class="btn" id="btn-toggle-touch">${touchOn ? 'HIDE TOUCH OVERLAY (DESKTOP)' : 'SHOW TOUCH OVERLAY (MOBILE HUD)'}</button>
            <button class="btn" id="btn-edit-hud">${this.hudEditActive ? 'FINISH TOUCH HUD EDIT' : 'CUSTOMIZE TOUCH BUTTON POSITIONS'}</button>
            <button class="btn" id="btn-restart">RESTART MATCH</button>
            <button class="btn btn-crimson" id="btn-exit-menu">EXIT TO MAIN MENU</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-resume')?.addEventListener('click', () => {
      this.hudEditActive = false;
      this.engine.controls.setEditMode(false);
      this.engine.setPaused(false);
      this.screen = 'hud';
      this.syncTouchVisibility();
      this.render();
    });
    this.root.querySelector('#btn-toggle-touch')?.addEventListener('click', () => {
      this.engine.settings.controls.showTouchControlsOnDesktop = !this.engine.settings.controls.showTouchControlsOnDesktop;
      this.engine.controls.updateSettings(this.engine.settings.controls);
      this.engine.save.saveSettings(this.engine.settings);
      this.render();
    });
    this.root.querySelector('#btn-edit-hud')?.addEventListener('click', () => {
      this.hudEditActive = !this.hudEditActive;
      this.engine.controls.setEditMode(this.hudEditActive);
      this.touchRoot.classList.toggle('hidden', !this.hudEditActive);
      this.render();
    });
    this.root.querySelector('#btn-restart')?.addEventListener('click', () => {
      this.engine.setPaused(false);
      if (this.lastLaunchedSetup) this.launchMatch(this.lastLaunchedSetup);
    });
    this.root.querySelector('#btn-exit-menu')?.addEventListener('click', () => {
      this.engine.setPaused(false);
      void this.engine.showMenuShowcase(this.selectedPlayerId, this.selectedArena);
      void this.engine.audio.playMusic('menu_theme', true, 0.55);
      this.showScreen('main');
    });
  }

  private renderVictory(): void {
    const data = this.lastMatchResult;
    if (!data) {
      this.showScreen('main');
      return;
    }
    const { result, unlocked } = data;
    const starCount = Math.round(result.matchRating);
    const stars = '★'.repeat(starCount) + '☆'.repeat(Math.max(0, 5 - starCount));
    const ironCase = this.engine.career.profile.ironCase;
    const showCashIn = Boolean(
      result.canCashInIronCase &&
        ironCase.available &&
        result.championshipTitle &&
        result.winnerIds[0] &&
        result.winnerIds[0] !== ironCase.holderId
    );

    this.root.innerHTML = `
      <div class="screen-overlay" style="justify-content:center;align-items:center;">
        <div class="victory-card">
          <span class="badge">OFFICIAL MATCH DECISION</span>
          <h2 style="margin:8px 0 2px;color:#facc15;font-size:25px;">${result.winnerNames.join(' & ')}</h2>
          <p style="margin:0;color:#cbd5e1;font-size:13px;">VICTORY BY ${result.method.toUpperCase()}</p>
          <div class="stars">${stars} <span style="font-size:13px;color:#94a3b8;">(${result.matchRating.toFixed(1)}/5.0)</span></div>
          ${result.titleChanged ? `<div class="badge" style="margin:6px 0;font-size:12px;">&#127942; CHAMPIONSHIP REIGN UPDATED: ${result.newChampionName}</div>` : ''}
          <div class="stat-mini-grid" style="margin:10px 0;">
            <div class="stat-mini">DURATION<b>${result.durationSec}s</b></div>
            <div class="stat-mini">BIG MOVES<b>${result.bigMoves}</b></div>
            <div class="stat-mini">NEAR FALLS<b>${result.nearFalls}</b></div>
          </div>
          <div style="background:rgba(255,255,255,0.05);border-left:3px solid #d4af37;padding:8px 12px;text-align:left;font-style:italic;font-size:12px;color:#e2e8f0;margin-bottom:10px;">
            Post-Match Interview: ${result.postMatchQuote}
          </div>
          ${
            unlocked.length > 0
              ? `<div style="margin-bottom:10px;color:#10b981;font-size:12px;font-weight:700;">UNLOCKED: ${unlocked.join(' • ')}</div>`
              : ''
          }
          ${
            showCashIn
              ? `<div style="margin-bottom:10px;">
                   <button class="btn btn-emerald" id="btn-cash-in" style="width:100%;">
                     &#128188; CASH IN IRON CASE BRIEFCASE (${ironCase.holderName} vs ${result.winnerNames[0]})!
                   </button>
                 </div>`
              : ''
          }
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" id="btn-rematch">REMATCH &#8635;</button>
            <button class="btn" id="btn-vic-menu">MAIN MENU</button>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-cash-in')?.addEventListener('click', () => {
      const cashSetup = buildIronCaseCashInMatch(
        ironCase.holderId,
        result.winnerIds[0],
        result.championshipTitle || 'Iron Crown World Heavyweight',
        this.lastLaunchedSetup?.arenaId || 'grand_crown_stadium'
      );
      this.launchMatch(cashSetup);
    });
    this.root.querySelector('#btn-rematch')?.addEventListener('click', () => {
      if (this.lastLaunchedSetup) this.launchMatch(this.lastLaunchedSetup);
    });
    this.root.querySelector('#btn-vic-menu')?.addEventListener('click', () => {
      void this.engine.showMenuShowcase(this.selectedPlayerId, this.selectedArena);
      void this.engine.audio.playMusic('menu_theme', true, 0.55);
      this.showScreen('main');
    });
  }
}
