import { ARENAS, MATCH_TYPES } from '../data/matchTypes';
import type { CombatHudSnapshot } from '../engine/CombatEngine';
import { ACHIEVEMENTS } from '../engine/CareerSystem';
import type { EntranceBannerState } from '../engine/EntranceSystem';
import type { EngineMode, GameEngine } from '../engine/GameEngine';
import { MultiplayerClient, type MpRoomInfo } from '../engine/MultiplayerClient';
import type {
  ArenaId,
  DifficultyLevel,
  EntranceStyle,
  GraphicsQuality,
  MatchResultSummary,
  MatchSetupConfig,
  MatchTypeId,
  WrestlerProfile,
  WrestlingStyle,
} from '../types/game';

type ScreenId =
  | 'splash'
  | 'main'
  | 'match_setup'
  | 'career'
  | 'training'
  | 'caw'
  | 'championships'
  | 'multiplayer'
  | 'settings'
  | 'entrance'
  | 'hud'
  | 'pause'
  | 'victory';

const CROWN_SVG = `<svg class="crown-emblem" viewBox="0 0 120 80" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 66L6 20L38 40L60 8L82 40L114 20L108 66H12Z" fill="url(#g1)" stroke="#FEF08A" stroke-width="3"/>
  <rect x="12" y="68" width="96" height="9" rx="3" fill="#B48519" stroke="#FEF08A" stroke-width="2"/>
  <circle cx="60" cy="8" r="5" fill="#EF4444"/>
  <defs><linearGradient id="g1" x1="60" y1="8" x2="60" y2="66" gradientUnits="userSpaceOnUse">
    <stop stop-color="#FEF08A"/><stop offset="0.55" stop-color="#D4AF37"/><stop offset="1" stop-color="#78350F"/>
  </linearGradient></defs>
</svg>`;

export class UIManager {
  private root: HTMLElement;
  private touchRoot: HTMLElement;
  private engine: GameEngine;
  private screen: ScreenId = 'splash';

  // Match setup wizard state
  private selectedMatchType: MatchTypeId = 'one_on_one';
  private selectedArena: ArenaId = 'iron_crown_grand';
  private rosterFilter: 'all' | 'male' | 'female' | 'tag' | 'custom' = 'all';
  private selectedPlayerId = 'vektor-kron';
  private selectedOpponentId = 'marcus-vance';
  private selectedEntranceOverride: EntranceStyle | 'default' = 'default';
  private customRules = { dq: true, countOut: true, weapons: true, entrances: true };
  private local2PEnabled = false;

  // Settings / Career / MP tabs
  private settingsTab: 'graphics' | 'audio' | 'controls' | 'saves' = 'graphics';
  private careerTab: 'career' | 'journeys' | 'tournaments' = 'career';
  private mpStatusText = 'Disconnected';
  private mpServerUrl = 'ws://localhost:8787';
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

  public onModeChange(mode: EngineMode): void {
    if (mode === 'entrance') {
      this.screen = 'entrance';
      this.touchRoot.classList.add('hidden');
      this.render();
    } else if (mode === 'match') {
      this.screen = 'hud';
      this.touchRoot.classList.remove('hidden');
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
      this.touchRoot.classList.add('hidden');
      this.hudEditActive = false;
      this.engine.controls.setEditMode(false);
    }
    this.render();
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
        this.renderMatchSetup();
        break;
      case 'career':
        this.renderCareer();
        break;
      case 'training':
        this.renderTraining();
        break;
      case 'caw':
        this.renderCAW();
        break;
      case 'championships':
        this.renderChampionships();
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
        ${CROWN_SVG}
        <h1 class="splash-title">IRON CROWN</h1>
        <div class="splash-sub">WRESTLING REVOLUTION</div>
        <div class="brand-credit">CREATED BY <strong>SARDAR MOBEEN</strong> &bull; <strong>MOBEEN DIGITAL SOLUTIONS</strong></div>
        <button id="btn-enter-game" class="btn btn-primary btn-lg">ENTER ARENA</button>
        <p style="margin-top:16px;font-size:11px;color:#94a3b8;">22 Photorealistic Wrestlers &bull; Complete Women's Division &bull; 21 Match Types &bull; Career &amp; Multiplayer</p>
      </div>
    `;
    this.root.querySelector('#btn-enter-game')?.addEventListener('click', () => {
      this.engine.audio.unlock();
      this.engine.audio.playUI('confirm');
      void this.engine.audio.playMusic('menu_theme', true, 0.55);
      this.showScreen('main');
    });
  }

  private renderMainMenu(): void {
    const p = this.engine.career.profile;
    const featured = this.engine.career.getWrestlerById(this.selectedPlayerId);
    const rosters = this.engine.career.getAllWrestlers();

    this.root.innerHTML = `
      <div class="main-menu">
        <div class="top-bar">
          <div class="logo-lockup">
            ${CROWN_SVG.replace('class="crown-emblem"', 'style="width:44px;height:32px;"')}
            <div>
              <h1>IRON CROWN: WRESTLING REVOLUTION</h1>
              <small>CREATED BY SARDAR MOBEEN &bull; MOBEEN DIGITAL SOLUTIONS</small>
            </div>
          </div>
          <div class="profile-pill">
            <span><strong>${p.displayName}</strong> (${p.tag})</span>
            <span class="badge">${p.totalWins}W / ${p.totalMatches}M</span>
            <button class="btn btn-sm" id="btn-top-settings">SETTINGS</button>
          </div>
        </div>

        <div class="menu-body">
          <div class="nav-stack">
            <button class="nav-card" data-nav="match_setup">
              <div><strong>PLAY MATCH &amp; EXHIBITION</strong><span>21 Standard &amp; Special Match Types &bull; Custom Rules</span></div>
              <span>&#9654;</span>
            </button>
            <button class="nav-card" data-nav="career">
              <div><strong>CAREER &amp; STORY MODES</strong><span>Career, Journeys, Women's Division &amp; Tournaments</span></div>
              <span>&#9654;</span>
            </button>
            <button class="nav-card" data-nav="multiplayer">
              <div><strong>MULTIPLAYER ARENA</strong><span>Local 2P, Wi-Fi/LAN Rooms &amp; Online Private Codes</span></div>
              <span>&#9654;</span>
            </button>
            <button class="nav-card" data-nav="caw">
              <div><strong>WRESTLER CREATION STUDIO</strong><span>Create Custom Superstars, Gear, Moves &amp; Entrances</span></div>
              <span>&#9654;</span>
            </button>
            <button class="nav-card" data-nav="training">
              <div><strong>TRAINING ACADEMY &amp; PRACTICE</strong><span>Master Strikes, Grapples, Reversals &amp; Finishers</span></div>
              <span>&#9654;</span>
            </button>
            <button class="nav-card" data-nav="championships">
              <div><strong>CHAMPIONSHIPS &amp; PROFILE</strong><span>5 Titles, Title History, Achievements &amp; Unlockables</span></div>
              <span>&#9654;</span>
            </button>
          </div>

          <div class="showcase-info">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
              <span class="badge">${featured.archetype}</span>
              <button class="btn btn-sm" id="btn-cycle-showcase">NEXT STAR &#8635;</button>
            </div>
            <h3>${featured.name}</h3>
            <div class="meta">"${featured.nickname}" &bull; ${featured.hometown} &bull; ${featured.weightLbs} lbs</div>
            ${featured.championship ? `<div class="badge" style="margin-bottom:6px;">&#127942; ${featured.championship}</div>` : ''}
            <div class="stat-mini-grid">
              <div class="stat-mini">PWR<b>${featured.stats.power}</b></div>
              <div class="stat-mini">SPD<b>${featured.stats.speed}</b></div>
              <div class="stat-mini">TEC<b>${featured.stats.technical}</b></div>
            </div>
            <div style="margin-top:8px;font-size:11px;color:#cbd5e1;">
              Finisher: <strong style="color:#facc15;">${featured.finisherName}</strong>
            </div>
          </div>
        </div>

        <div class="footer-bar">
          <span>Controls: WASD / Joystick Move &bull; J Strike &bull; U Heavy &bull; K Grapple &bull; L Reverse &bull; F Finisher &bull; P Pin/Sub &bull; E Action</span>
          <span>v1.0.0 Android 12&ndash;16 &bull; ${this.engine.settings.graphics.toUpperCase()} PBR</span>
        </div>
      </div>
    `;

    this.root.querySelectorAll<HTMLElement>('[data-nav]').forEach((el) => {
      el.addEventListener('click', () => this.showScreen(el.dataset.nav as ScreenId));
    });
    this.root.querySelector('#btn-top-settings')?.addEventListener('click', () => this.showScreen('settings'));
    this.root.querySelector('#btn-cycle-showcase')?.addEventListener('click', () => {
      const idx = rosters.findIndex((w) => w.id === this.selectedPlayerId);
      const next = rosters[(idx + 1) % rosters.length];
      this.selectedPlayerId = next.id;
      this.engine.audio.playUI('click');
      void this.engine.showMenuShowcase(next.id, this.selectedArena);
      this.render();
    });
  }

  private renderMatchSetup(): void {
    const allMatchTypes = Object.values(MATCH_TYPES);
    const mt = MATCH_TYPES[this.selectedMatchType];
    const allWrestlers = this.engine.career.getAllWrestlers();
    const filtered = allWrestlers.filter((w) => {
      if (this.rosterFilter === 'male') return w.gender === 'male';
      if (this.rosterFilter === 'female') return w.gender === 'female';
      if (this.rosterFilter === 'tag') return Boolean(w.tagTeam);
      if (this.rosterFilter === 'custom') return Boolean(w.isCustom);
      return true;
    });

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>MATCH BUILDER &bull; 21 PLAYABLE MATCH TYPES</h2>
          <div style="display:flex;gap:8px;">
            <button class="btn" id="btn-back">BACK</button>
            <button class="btn btn-primary" id="btn-start-match">START MATCH &#9654;</button>
          </div>
        </div>
        <div class="screen-content">
          <div class="grid-2" style="margin-bottom:14px;">
            <div class="card">
              <h4>1. MATCH TYPE (${allMatchTypes.length} PLAYABLE)</h4>
              <div style="max-height:200px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:6px;margin-top:8px;">
                ${allMatchTypes
                  .map(
                    (m) => `
                  <button class="btn btn-sm ${m.id === this.selectedMatchType ? 'btn-primary' : ''}" data-mt="${m.id}" style="justify-content:space-between;text-align:left;">
                    <span>${m.name}</span>
                    <small style="opacity:0.75;">${m.category === 'special' ? 'SPEC' : 'STD'}</small>
                  </button>`
                  )
                  .join('')}
              </div>
              <p style="margin-top:8px;color:#cbd5e1;">${mt.description}</p>
            </div>

            <div class="card">
              <h4>2. ARENA, ENTRANCE &amp; CUSTOM RULES</h4>
              <div class="form-row" style="margin-top:8px;">
                <label>Arena Venue</label>
                <select id="sel-arena">
                  ${Object.values(ARENAS)
                    .map((a) => `<option value="${a.id}" ${a.id === this.selectedArena ? 'selected' : ''}>${a.name} (${a.capacity})</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-row">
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
              <div style="display:flex;flex-wrap:wrap;gap:12px;font-size:12px;margin-top:6px;">
                <label><input type="checkbox" id="chk-ent" ${this.customRules.entrances ? 'checked' : ''}/> Watch Entrances</label>
                <label><input type="checkbox" id="chk-dq" ${this.customRules.dq ? 'checked' : ''}/> Disqualification</label>
                <label><input type="checkbox" id="chk-weap" ${this.customRules.weapons ? 'checked' : ''}/> Weapons Active</label>
                <label><input type="checkbox" id="chk-2p" ${this.local2PEnabled ? 'checked' : ''}/> Local 2-Player (P2 Keys/Pad)</label>
              </div>
              <div style="margin-top:10px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.1);font-size:12px;">
                <strong>P1:</strong> <span style="color:#facc15;">${this.engine.career.getWrestlerById(this.selectedPlayerId).name}</span>
                &nbsp;VS&nbsp;
                <strong>OPPONENT:</strong> <span style="color:#fca5a5;">${this.engine.career.getWrestlerById(this.selectedOpponentId).name}</span>
              </div>
            </div>
          </div>

          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
              <h4>3. SELECT WRESTLERS (CLICK = PLAYER 1 &bull; "VS" BUTTON = OPPONENT)</h4>
              <div class="tabs" style="margin:0;">
                ${(['all', 'male', 'female', 'tag', 'custom'] as const)
                  .map((f) => `<button class="tab-btn ${this.rosterFilter === f ? 'active' : ''}" data-rf="${f}">${f.toUpperCase()}</button>`)
                  .join('')}
              </div>
            </div>
            <div class="grid-3">
              ${filtered
                .map((w) => {
                  const isP1 = w.id === this.selectedPlayerId;
                  const isOpp = w.id === this.selectedOpponentId;
                  return `
                  <div class="card ${isP1 ? 'selected' : ''}" style="opacity:${w.unlocked ? 1 : 0.55};">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-bottom:4px;">
                      <span class="badge ${w.gender === 'female' ? 'badge-female' : ''}">${w.style}</span>
                      ${w.championship ? '<span class="badge">CHAMP</span>' : ''}
                      ${!w.unlocked ? '<span class="badge badge-red">LOCKED</span>' : ''}
                    </div>
                    <h4>${w.name}</h4>
                    <p>"${w.nickname}" &bull; ${w.weightLbs} lbs${w.tagTeam ? ` &bull; ${w.tagTeam}` : ''}</p>
                    <p style="margin-top:3px;color:#facc15;">Finisher: ${w.finisherName}</p>
                    ${
                      w.unlocked
                        ? `<div style="display:flex;gap:6px;margin-top:8px;">
                             <button class="btn btn-sm ${isP1 ? 'btn-primary' : ''}" data-pick-p1="${w.id}" style="flex:1;">${isP1 ? 'P1 SELECTED' : 'PICK P1'}</button>
                             <button class="btn btn-sm ${isOpp ? 'btn-crimson' : ''}" data-pick-opp="${w.id}">${isOpp ? 'OPP' : 'VS'}</button>
                           </div>`
                        : `<p style="margin-top:6px;color:#fca5a5;">${w.unlockRequirement || 'Unlock in Career Mode'}</p>`
                    }
                  </div>`;
                })
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelectorAll<HTMLElement>('[data-mt]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selectedMatchType = el.dataset.mt as MatchTypeId;
        const cfg = MATCH_TYPES[this.selectedMatchType];
        this.selectedArena = cfg.recommendedArena;
        this.customRules.dq = cfg.rules.disqualification;
        this.customRules.weapons = cfg.rules.weaponsEnabled;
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
    this.root.querySelector('#sel-arena')?.addEventListener('change', (e) => {
      this.selectedArena = (e.target as HTMLSelectElement).value as ArenaId;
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

    this.root.querySelector('#btn-start-match')?.addEventListener('click', () => {
      this.launchConfiguredMatch();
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
        { wrestlerId: p1.gender === 'male' ? p1.id : males[0].id, team: 0, control: 'player1', entranceOverride: entOverride },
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
        { wrestlerId: p1.id, team: 0, control: 'player1', entranceOverride: entOverride },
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
        { wrestlerId: p1.id, team: 0, control: 'player1', entranceOverride: entOverride },
        { wrestlerId: opp.id, team: 1, control: this.local2PEnabled ? 'player2' : 'ai' },
        { wrestlerId: third.id, team: 1, control: 'ai' }
      );
    } else {
      const count = mt.defaultParticipants;
      const used = new Set([p1.id, opp.id]);
      participants.push(
        { wrestlerId: p1.id, team: 0, control: 'player1', entranceOverride: entOverride },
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

  private renderCareer(): void {
    const p = this.engine.career.profile;
    const c = p.career;
    const t = p.tournament;
    const rival = this.engine.career.getWrestlerById(c.rivalId);

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>CAREER, STORY JOURNEYS &amp; TOURNAMENTS</h2>
          <button class="btn" id="btn-back">BACK</button>
        </div>
        <div class="tabs">
          <button class="tab-btn ${this.careerTab === 'career' ? 'active' : ''}" data-ct="career">CAREER MODE</button>
          <button class="tab-btn ${this.careerTab === 'journeys' ? 'active' : ''}" data-ct="journeys">CHAMPIONSHIP &amp; WOMEN'S JOURNEYS</button>
          <button class="tab-btn ${this.careerTab === 'tournaments' ? 'active' : ''}" data-ct="tournaments">SOVEREIGN OF THE RING TOURNAMENT</button>
        </div>
        <div class="screen-content">
          ${
            this.careerTab === 'career'
              ? `
            <div class="grid-2">
              <div class="card">
                <span class="badge">${c.tier}</span>
                <h4 style="margin-top:6px;">${c.wrestlerName} &bull; WEEK ${c.week}</h4>
                <p style="margin-bottom:8px;">Record: <strong>${c.wins}W - ${c.losses}L</strong> (Streak: ${c.winStreak}) &bull; Reputation: <strong>${c.reputation}</strong> &bull; Fans: <strong>${c.fans.toLocaleString()}</strong></p>
                <p style="color:#facc15;margin-bottom:10px;">Objective: ${c.currentObjective}</p>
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
          `
              : this.careerTab === 'journeys'
                ? `
            <div class="grid-3">
              <div class="card">
                <span class="badge">MEN'S STORY</span>
                <h4 style="margin-top:6px;">CHAMPIONSHIP JOURNEY</h4>
                <p>Climb 5 intense stages from rising contender through a Steel Cage qualifier to Vektor Kron's Iron Crown World Heavyweight Championship.</p>
                <p style="margin:8px 0;color:#facc15;">Current Stage: ${Math.min(5, p.championshipJourneyStage + 1)} / 5</p>
                <button class="btn btn-primary btn-sm" id="btn-j-champ">CONTINUE JOURNEY &#9654;</button>
              </div>
              <div class="card">
                <span class="badge badge-female">WOMEN'S DIVISION</span>
                <h4 style="margin-top:6px;">WOMEN'S CHAMPIONSHIP JOURNEY</h4>
                <p>Battle through the Women's Revolution Gala against Sora Hayashi, Nadia Volkov, and Valeria Sterling for the Iron Crown Women's World Title.</p>
                <p style="margin:8px 0;color:#f0abfc;">Current Stage: ${Math.min(4, p.womensJourneyStage + 1)} / 4</p>
                <button class="btn btn-primary btn-sm" id="btn-j-women">PLAY WOMEN'S JOURNEY &#9654;</button>
              </div>
              <div class="card">
                <span class="badge">TAG DIVISION</span>
                <h4 style="margin-top:6px;">TAG TEAM CAREER</h4>
                <p>Lead the Iron Syndicate through 2v2 tag bouts with synchronized entrances and corner tags to claim the Tag Team Championships.</p>
                <p style="margin:8px 0;color:#38bdf8;">Current Stage: ${p.tagCareerStage + 1}</p>
                <button class="btn btn-primary btn-sm" id="btn-j-tag">PLAY TAG CAREER &#9654;</button>
              </div>
            </div>
          `
                : `
            <div class="card">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div>
                  <h4>${t.name} (8-SUPERSTAR KNOCKOUT BRACKET)</h4>
                  <p>Win 3 consecutive elimination rounds (Quarterfinal &rarr; Semifinal &rarr; Final) to be crowned Sovereign of the Ring!</p>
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
          `
          }
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelectorAll<HTMLElement>('[data-ct]').forEach((el) => {
      el.addEventListener('click', () => {
        this.careerTab = el.dataset.ct as typeof this.careerTab;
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
  }

  private renderTraining(): void {
    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>TRAINING ACADEMY &amp; PRACTICE RING</h2>
          <button class="btn" id="btn-back">BACK</button>
        </div>
        <div class="screen-content">
          <div class="grid-2">
            <div class="card">
              <span class="badge">INTERACTIVE TUTORIAL</span>
              <h4 style="margin-top:6px;">IRON CROWN TRAINING ACADEMY</h4>
              <p>Step-by-step live in-ring coaching: Strike combos, Grapple throws, Reversals &amp; Taunts, and Pinfall 3-count mastery.</p>
              <button class="btn btn-primary" style="margin-top:12px;" id="btn-start-academy">LAUNCH TRAINING ACADEMY &#9654;</button>
            </div>
            <div class="card">
              <span class="badge">FREE SANDBOX</span>
              <h4 style="margin-top:6px;">PRACTICE MODE (FULL FINISHER + WEAPONS)</h4>
              <p>Starts with 100% Momentum and passive sparring opponent so you can test Finishers, Top-Rope Dives, Steel Chairs, Tables, and Ladders freely.</p>
              <button class="btn btn-primary" style="margin-top:12px;" id="btn-start-practice">LAUNCH PRACTICE RING &#9654;</button>
            </div>
          </div>
          <div class="card" style="margin-top:14px;">
            <h4>COMPLETE COMBAT CONTROLS REFERENCE</h4>
            <div class="grid-3" style="margin-top:8px;font-size:12px;">
              <div><strong>Movement:</strong> Virtual Joystick / WASD</div>
              <div><strong>Strikes / Combo:</strong> STRIKE (J) / HEAVY (U)</div>
              <div><strong>Context Grapples:</strong> GRAPPLE (K) + Direction</div>
              <div><strong>Reversal / Block:</strong> REVERSE (L) on Flash</div>
              <div><strong>Signature / Finisher:</strong> FINISHER (F / Space)</div>
              <div><strong>Pinfall / Submission:</strong> PIN/SUB (P)</div>
              <div><strong>Weapons / Top Rope / Irish Whip:</strong> ACT (E)</div>
              <div><strong>Taunt (+Momentum):</strong> TAUNT (T)</div>
              <div><strong>Tag Partner / Switch Target:</strong> TAG/TGT (Q)</div>
            </div>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelector('#btn-start-academy')?.addEventListener('click', () => {
      this.launchMatch({
        matchType: 'one_on_one',
        arenaId: 'iron_crown_grand',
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
        arenaId: 'iron_crown_grand',
        modeContext: 'practice',
        skipEntrances: true,
        participants: [
          { wrestlerId: this.selectedPlayerId, team: 0, control: 'player1' },
          { wrestlerId: 'marcus-vance', team: 1, control: 'ai' },
        ],
      });
    });
  }

  private renderCAW(): void {
    const d = this.cawDraft;
    const baseOptions = this.engine.career.getAllWrestlers().filter((w) => !w.isCustom && w.gender === d.gender);

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>WRESTLER CREATION STUDIO (CAW)</h2>
          <div style="display:flex;gap:8px;">
            <button class="btn" id="btn-back">BACK</button>
            <button class="btn btn-primary" id="btn-save-caw">SAVE SUPERSTAR TO ROSTER</button>
          </div>
        </div>
        <div class="screen-content">
          <div class="grid-2">
            <div class="card">
              <h4>IDENTITY &amp; PHYSIQUE</h4>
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
                <label>Anatomical Base Rig</label>
                <select id="caw-base">
                  ${baseOptions.map((b) => `<option value="${b.id}" ${b.id === d.baseModelId ? 'selected' : ''}>${b.name} (${b.archetype})</option>`).join('')}
                </select>
              </div>
              <div class="form-row">
                <label>Height (${d.heightCm} cm)</label>
                <input type="range" id="caw-height" min="162" max="206" value="${d.heightCm}"/>
              </div>
              <div class="form-row">
                <label>Weight (${d.weightLbs} lbs)</label>
                <input type="range" id="caw-weight" min="120" max="315" value="${d.weightLbs}"/>
              </div>
              <div class="form-row">
                <label>Gear Accent Color</label>
                <input type="color" id="caw-color" value="${d.primaryHex}"/>
              </div>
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
              <p style="margin-top:8px;color:#38bdf8;">Saved Custom Superstars: <strong>${this.engine.career.profile.customWrestlers.length}</strong> (usable in Exhibition, Career &amp; Multiplayer)</p>
            </div>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
    this.root.querySelector('#caw-gender')?.addEventListener('change', (e) => {
      d.gender = (e.target as HTMLSelectElement).value as 'male' | 'female';
      const first = this.engine.career.getAllWrestlers().find((w) => !w.isCustom && w.gender === d.gender);
      if (first) d.baseModelId = first.id;
      this.render();
    });
    const syncFields = () => {
      d.name = (this.root.querySelector('#caw-name') as HTMLInputElement).value.trim() || 'Custom Star';
      d.nickname = (this.root.querySelector('#caw-nick') as HTMLInputElement).value.trim() || 'The Contender';
      d.baseModelId = (this.root.querySelector('#caw-base') as HTMLSelectElement).value;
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
    };

    this.root.querySelector('#btn-save-caw')?.addEventListener('click', () => {
      syncFields();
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
      this.selectedPlayerId = custom.id;
      this.engine.audio.playUI('confirm');
      void this.engine.showMenuShowcase(custom.id, this.selectedArena);
      this.showScreen('match_setup');
    });
  }

  private renderChampionships(): void {
    const p = this.engine.career.profile;
    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>CHAMPIONSHIPS, TITLE HISTORY &amp; ACHIEVEMENTS</h2>
          <button class="btn" id="btn-back">BACK</button>
        </div>
        <div class="screen-content">
          <div class="grid-2" style="margin-bottom:14px;">
            ${p.titleHistory
              .map(
                (t) => `
              <div class="card">
                <span class="badge">&#127942; OFFICIAL TITLE</span>
                <h4 style="margin-top:6px;color:#facc15;">${t.titleName}</h4>
                <p>Current Champion: <strong style="color:#fff;">${t.holderName}</strong> (${t.defenses} Defenses &bull; Won ${t.wonDate})</p>
                <p style="margin-top:4px;">Former Champions: ${t.previousHolders.join(', ') || 'Inaugural Reign'}</p>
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
                    <span class="badge">${got ? 'UNLOCKED' : 'LOCKED'}</span>
                    <h4 style="margin-top:4px;">${a.title}</h4>
                    <p>${a.description}</p>
                  </div>`;
              }).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
    this.root.querySelector('#btn-back')?.addEventListener('click', () => this.showScreen('main'));
  }

  private renderMultiplayer(): void {
    const mp = this.engine.mp!;
    const room = this.mpRoom;
    const roster = this.engine.career.getAllWrestlers().filter((w) => w.unlocked);

    this.root.innerHTML = `
      <div class="screen-overlay">
        <div class="screen-header">
          <h2>MULTIPLAYER LOBBY &bull; OFFLINE 2P, WI-FI/LAN &amp; ONLINE</h2>
          <button class="btn" id="btn-back">BACK</button>
        </div>
        <div class="screen-content">
          <div class="grid-2">
            <div class="card">
              <span class="badge">OFFLINE LOCAL 2-PLAYER</span>
              <h4 style="margin-top:6px;">SAME-DEVICE / DUAL CONTROLLER VERSUS</h4>
              <p>Player 1 uses WASD / Gamepad 1 (J/U/K/L/F/P). Player 2 uses Arrow Keys / Gamepad 2 (Numpad 1/2/3/0/Enter).</p>
              <button class="btn btn-primary" style="margin-top:10px;" id="btn-mp-local2p">LAUNCH LOCAL 2P MATCH &#9654;</button>
            </div>

            <div class="card">
              <span class="badge">WI-FI / LAN &amp; ONLINE SERVER</span>
              <h4 style="margin-top:6px;">AUTHORITATIVE NETWORK MULTIPLAYER (2&ndash;4 PLAYERS)</h4>
              <p style="margin-bottom:8px;">Status: <strong style="color:${mp.status === 'connected' ? '#10b981' : '#facc15'};">${this.mpStatusText}</strong></p>
              <div class="form-row">
                <label>Server URL (LAN IP or Online)</label>
                <input type="text" id="mp-url" value="${this.mpServerUrl}"/>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <button class="btn btn-primary btn-sm" id="btn-mp-connect">CONNECT SERVER</button>
                <button class="btn btn-sm" id="btn-mp-create-lan" ${mp.status !== 'connected' ? 'disabled' : ''}>HOST LAN ROOM</button>
                <button class="btn btn-sm" id="btn-mp-create-on" ${mp.status !== 'connected' ? 'disabled' : ''}>CREATE PRIVATE CODE</button>
                <button class="btn btn-sm" id="btn-mp-quick" ${mp.status !== 'connected' ? 'disabled' : ''}>QUICK MATCHMAKING</button>
              </div>
              <div class="form-row" style="margin-top:10px;">
                <input type="text" id="mp-code-in" placeholder="6-CHAR ROOM CODE" value="${this.mpJoinCode}" style="text-transform:uppercase;"/>
                <button class="btn btn-sm" id="btn-mp-join" ${mp.status !== 'connected' ? 'disabled' : ''}>JOIN ROOM</button>
              </div>
            </div>
          </div>

          ${
            room
              ? `
            <div class="card selected" style="margin-top:14px;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <div>
                  <span class="badge">${room.mode.toUpperCase()} ROOM</span>
                  <h4 style="margin-top:4px;">PRIVATE INVITE CODE: <span style="color:#facc15;font-size:18px;letter-spacing:0.16em;">${room.code}</span></h4>
                  <p>Players: ${room.players.length}/${room.maxPlayers} &bull; Match: ${room.matchType}</p>
                </div>
                <div style="display:flex;gap:8px;">
                  <button class="btn btn-sm" id="btn-mp-ready">TOGGLE READY</button>
                  ${mp.isHost() ? `<button class="btn btn-primary btn-sm" id="btn-mp-start">START SYNCED MATCH &#9654;</button>` : ''}
                  <button class="btn btn-crimson btn-sm" id="btn-mp-leave">LEAVE</button>
                </div>
              </div>
              <div class="form-row" style="margin-top:10px;">
                <label>Your Wrestler</label>
                <select id="mp-wrestler">
                  ${roster.map((w) => `<option value="${w.id}" ${w.id === this.selectedPlayerId ? 'selected' : ''}>${w.name}</option>`).join('')}
                </select>
              </div>
              <div class="grid-2" style="margin-top:8px;">
                ${room.players
                  .map(
                    (pl) => `
                  <div class="card">
                    <strong>${pl.name}</strong> ${pl.peerId === room.hostPeerId ? '<span class="badge">HOST</span>' : ''}
                    <p>${this.engine.career.getWrestlerById(pl.wrestlerId).name} &bull; ${pl.ready ? '<span style="color:#10b981;">READY</span>' : 'NOT READY'}</p>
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

    this.root.querySelector('#btn-mp-connect')?.addEventListener('click', async () => {
      this.mpServerUrl = (this.root.querySelector('#mp-url') as HTMLInputElement).value.trim() || 'ws://localhost:8787';
      await mp.connect(this.mpServerUrl);
      this.render();
    });
    this.root.querySelector('#btn-mp-create-lan')?.addEventListener('click', () => {
      mp.createRoom('lan', this.engine.career.profile.displayName, this.selectedPlayerId, this.selectedMatchType, this.selectedArena);
    });
    this.root.querySelector('#btn-mp-create-on')?.addEventListener('click', () => {
      mp.createRoom('online', this.engine.career.profile.displayName, this.selectedPlayerId, this.selectedMatchType, this.selectedArena);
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
    this.root.querySelector('#btn-mp-ready')?.addEventListener('click', () => {
      const me = room?.players.find((x) => x.peerId === mp.peerId);
      mp.updatePlayer({ ready: !me?.ready });
    });
    this.root.querySelector('#mp-wrestler')?.addEventListener('change', (e) => {
      this.selectedPlayerId = (e.target as HTMLSelectElement).value;
      mp.updatePlayer({ wrestlerId: this.selectedPlayerId });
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
    }));
    this.launchMatch({
      matchType: (room.matchType as MatchTypeId) || 'one_on_one',
      arenaId: (room.arenaId as ArenaId) || 'iron_crown_grand',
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
          <h2>SETTINGS &amp; SAVE / LOAD MANAGER</h2>
          <button class="btn" id="btn-back">BACK</button>
        </div>
        <div class="tabs">
          <button class="tab-btn ${this.settingsTab === 'graphics' ? 'active' : ''}" data-st="graphics">GRAPHICS &amp; GAMEPLAY</button>
          <button class="tab-btn ${this.settingsTab === 'audio' ? 'active' : ''}" data-st="audio">AUDIO MIXER (6 CHANNELS)</button>
          <button class="tab-btn ${this.settingsTab === 'controls' ? 'active' : ''}" data-st="controls">TOUCH CONTROLS</button>
          <button class="tab-btn ${this.settingsTab === 'saves' ? 'active' : ''}" data-st="saves">SAVE / LOAD SLOTS</button>
        </div>
        <div class="screen-content">
          ${
            this.settingsTab === 'graphics'
              ? `
            <div class="card">
              <div class="form-row">
                <label>Graphics Quality Preset</label>
                <select id="set-gfx">
                  ${(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[])
                    .map((q) => `<option value="${q}" ${s.graphics === q ? 'selected' : ''}>${q.toUpperCase()}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-row">
                <label>AI Difficulty</label>
                <select id="set-diff">
                  ${(['rookie', 'pro', 'champion', 'legend'] as DifficultyLevel[])
                    .map((d) => `<option value="${d}" ${s.difficulty === d ? 'selected' : ''}>${d.toUpperCase()}</option>`)
                    .join('')}
                </select>
              </div>
              <div class="form-row"><label>Cinematic Wrestler Entrances</label><input type="checkbox" id="set-ent" ${s.entrancesEnabled ? 'checked' : ''}/></div>
              <div class="form-row"><label>Entrance Stage Performers</label><input type="checkbox" id="set-perf" ${s.stagePerformersEnabled ? 'checked' : ''}/></div>
            </div>
          `
              : this.settingsTab === 'audio'
                ? `
            <div class="card">
              ${(
                [
                  ['music', 'Entrance & Menu Music'],
                  ['crowd', 'Arena Crowd & Chants'],
                  ['commentary', 'Broadcast Commentary'],
                  ['announcer', 'Ring Announcer & Referee'],
                  ['sfx', 'Wrestling Impacts & Weapons'],
                  ['menu', 'Menu & Interface Sounds'],
                ] as const
              )
                .map(
                  ([key, label]) => `
                <div class="form-row">
                  <label>${label} (${Math.round(s.audio[key] * 100)}%)</label>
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
                <label>Virtual Joystick Sensitivity (${s.controls.joystickSensitivity.toFixed(2)}x)</label>
                <input type="range" id="set-sens" min="60" max="160" value="${Math.round(s.controls.joystickSensitivity * 100)}"/>
              </div>
              <div class="form-row"><label>Android Haptic Feedback</label><input type="checkbox" id="set-hap" ${s.controls.hapticsEnabled ? 'checked' : ''}/></div>
              <div class="form-row"><label>Auto Landscape Orientation Lock</label><input type="checkbox" id="set-land" ${s.controls.autoLandscape ? 'checked' : ''}/></div>
              <p style="margin:10px 0;">During any match, open Pause &rarr; "Customize Touch Button Positions" to drag every touch button freely across the screen.</p>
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
    this.root.querySelector('#set-diff')?.addEventListener('change', (e) => {
      s.difficulty = (e.target as HTMLSelectElement).value as DifficultyLevel;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-ent')?.addEventListener('change', (e) => {
      s.entrancesEnabled = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelector('#set-perf')?.addEventListener('change', (e) => {
      s.stagePerformersEnabled = (e.target as HTMLInputElement).checked;
      this.engine.save.saveSettings(s);
    });
    this.root.querySelectorAll<HTMLInputElement>('[data-vol]').forEach((el) => {
      el.addEventListener('input', () => {
        const key = el.dataset.vol as keyof typeof s.audio;
        s.audio[key] = Number(el.value) / 100;
        this.engine.audio.setSettings(s.audio);
        this.engine.save.saveSettings(s);
      });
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
        <button class="btn btn-primary btn-sm" id="btn-skip-entrance">SKIP ENTRANCE &#9197;</button>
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
            <div id="hud-match-name" style="font-size:10px;font-weight:800;color:#facc15;">MATCH</div>
            <div id="hud-clock" style="font-size:15px;font-weight:900;">00:00</div>
            <div id="hud-extra" style="font-size:10px;color:#38bdf8;"></div>
            <button class="btn btn-sm" id="btn-pause-match" style="margin-top:4px;padding:3px 10px;">PAUSE</button>
          </div>
        </div>
        <div id="hud-center-alerts" style="display:flex;flex-direction:column;gap:8px;align-items:center;"></div>
        <div id="hud-bottom-hints" style="display:flex;flex-direction:column;align-items:center;margin-bottom:8px;"></div>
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
    const nameEl = this.root.querySelector('#hud-match-name');
    const clockEl = this.root.querySelector('#hud-clock');
    const extraEl = this.root.querySelector('#hud-extra');
    const alertsEl = this.root.querySelector('#hud-center-alerts');
    const hintsEl = this.root.querySelector('#hud-bottom-hints');
    if (!fightersEl || !nameEl || !clockEl || !extraEl || !alertsEl || !hintsEl) return;

    nameEl.textContent = s.matchName.toUpperCase();
    const displaySec = s.ironManRemainingSec > 0 ? s.ironManRemainingSec : s.elapsedSec;
    const mins = Math.floor(displaySec / 60).toString().padStart(2, '0');
    const secs = Math.floor(displaySec % 60).toString().padStart(2, '0');
    clockEl.textContent = `${mins}:${secs}`;

    const extras: string[] = [];
    if (s.ironManRemainingSec > 0) extras.push(`SCORE ${s.ironManScores[0] ?? 0} - ${s.ironManScores[1] ?? 0}`);
    if (s.rumbleRemaining > 0) extras.push(`NEXT ENTRANTS: ${s.rumbleRemaining}`);
    extraEl.textContent = extras.join(' • ');

    fightersEl.innerHTML = s.fighters
      .slice(0, 4)
      .map((f) => {
        const hpPct = Math.max(0, Math.min(100, Math.round((f.hp / Math.max(1, f.maxHp)) * 100)));
        const momLabel = f.momentum >= 100 ? `FINISHER: ${f.finisherName}` : f.momentum >= 75 ? `SIG: ${f.signatureName}` : `MOMENTUM ${f.momentum}%`;
        return `
        <div class="fighter-plate team-${f.team % 2} ${f.eliminated ? 'eliminated' : ''}">
          <div class="fp-head">
            <span>${f.name}${!f.legal ? ' (CORNER)' : ''}</span>
            <span>${f.hp}/${f.maxHp}</span>
          </div>
          <div class="bar-track"><div class="bar-hp" style="width:${hpPct}%;"></div></div>
          <div class="bar-track" style="height:4px;"><div class="bar-stam" style="width:${f.stamina}%;"></div></div>
          <div class="bar-track" style="height:5px;"><div class="bar-mom ${f.momentum >= 75 ? 'ready' : ''}" style="width:${f.momentum}%;"></div></div>
          <div style="font-size:9px;color:${f.momentum >= 100 ? '#facc15' : '#94a3b8'};display:flex;justify-content:space-between;">
            <span>${momLabel}</span>
            ${f.beltProgress > 0 ? `<span style="color:#facc15;">OBJ ${f.beltProgress}%</span>` : f.ringOutCount > 0 ? `<span style="color:#fca5a5;">OUT ${f.ringOutCount}/10</span>` : ''}
          </div>
        </div>`;
      })
      .join('');

    let alertsHtml = '';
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
    this.root.innerHTML = `
      <div class="screen-overlay" style="justify-content:center;align-items:center;">
        <div class="victory-card" style="max-width:420px;">
          <h2 style="margin-top:0;color:#facc15;">MATCH PAUSED</h2>
          <p style="font-size:12px;color:#94a3b8;">FPS: ${this.engine.getAverageFps()} &bull; Quality: ${this.engine.settings.graphics.toUpperCase()}</p>
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:16px;">
            <button class="btn btn-primary" id="btn-resume">RESUME MATCH</button>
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
      this.touchRoot.classList.remove('hidden');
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

    this.root.innerHTML = `
      <div class="screen-overlay" style="justify-content:center;align-items:center;">
        <div class="victory-card">
          <span class="badge">OFFICIAL MATCH DECISION</span>
          <h2 style="margin:8px 0 2px;color:#facc15;font-size:26px;">${result.winnerNames.join(' & ')}</h2>
          <p style="margin:0;color:#cbd5e1;font-size:13px;">VICTORY BY ${result.method.toUpperCase()}</p>
          <div class="stars">${stars} <span style="font-size:13px;color:#94a3b8;">(${result.matchRating.toFixed(1)}/5.0)</span></div>
          ${result.titleChanged ? `<div class="badge" style="margin:6px 0;font-size:12px;">&#127942; CHAMPIONSHIP REIGN UPDATED: ${result.newChampionName}</div>` : ''}
          <div class="stat-mini-grid" style="margin:12px 0;">
            <div class="stat-mini">DURATION<b>${result.durationSec}s</b></div>
            <div class="stat-mini">BIG MOVES<b>${result.bigMoves}</b></div>
            <div class="stat-mini">REVERSALS<b>${result.reversals}</b></div>
          </div>
          <div style="background:rgba(255,255,255,0.05);border-left:3px solid #d4af37;padding:8px 12px;text-align:left;font-style:italic;font-size:12px;color:#e2e8f0;margin-bottom:12px;">
            Post-Match Interview: ${result.postMatchQuote}
          </div>
          ${
            unlocked.length > 0
              ? `<div style="margin-bottom:12px;color:#10b981;font-size:12px;font-weight:700;">UNLOCKED: ${unlocked.join(' • ')}</div>`
              : ''
          }
          <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" id="btn-rematch">REMATCH &#8635;</button>
            <button class="btn" id="btn-vic-menu">MAIN MENU</button>
          </div>
        </div>
      </div>
    `;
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
