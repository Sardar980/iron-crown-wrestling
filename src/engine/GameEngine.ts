import * as THREE from 'three';
import { ArenaSystem, RING_DECK_Y } from '../arenas/ArenaSystem';
import { AnimationSystem } from '../characters/AnimationSystem';
import { CharacterSystem, type CharacterInstance } from '../characters/CharacterSystem';
import { CombatEngine, type CombatHudSnapshot } from '../combat/CombatEngine';
import { ARENAS, MATCH_TYPES } from '../data/matchTypes';
import type { MultiplayerClient } from '../multiplayer/MultiplayerClient';
import { AssetPackManager } from '../packs/AssetPackManager';
import { EntranceSystem, type EntranceBannerState, type EntranceEntry } from '../presentation/EntranceSystem';
import type {
  ArenaId,
  GameSettings,
  GraphicsQuality,
  InputState,
  MatchResultSummary,
  MatchSetupConfig,
  OutfitVariant,
  WrestlerProfile,
} from '../types/game';
import { AudioSystem } from './AudioSystem';
import { CareerSystem } from './CareerSystem';
import { SaveSystem } from './SaveSystem';
import { TouchControls } from './TouchControls';

export type EngineMode = 'menu' | 'entrance' | 'match' | 'victory';

export interface EngineListeners {
  onHudUpdate: (snap: CombatHudSnapshot) => void;
  onEntranceBanner: (banner: EntranceBannerState) => void;
  onMatchEnd: (result: MatchResultSummary, unlocked: string[]) => void;
  onCommentaryBanner: (text: string) => void;
  onModeChange: (mode: EngineMode) => void;
}

export class GameEngine {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  public camera: THREE.PerspectiveCamera;

  public save = new SaveSystem();
  public settings: GameSettings;
  public career: CareerSystem;
  public audio: AudioSystem;
  public chars = new CharacterSystem();
  public anim = new AnimationSystem();
  public arena = new ArenaSystem();
  public entrances = new EntranceSystem();
  public combat: CombatEngine;
  public controls: TouchControls;
  public packs = new AssetPackManager();
  public mp: MultiplayerClient | null = null;

  public mode: EngineMode = 'menu';
  public paused = false;
  public webglContextLost = false;

  private canvas: HTMLCanvasElement;
  private listeners: EngineListeners;
  private rafId = 0;
  private lastTime = 0;
  private lastFrameRenderMs = 0;
  private elapsed = 0;
  private camShake = 0;
  private camPosTarget = new THREE.Vector3(0, 4.6, 8.8);
  private camLookTarget = new THREE.Vector3(0, 1.9, 0);

  private activeCharacters: CharacterInstance[] = [];
  private showcaseChar: CharacterInstance | null = null;
  private showcaseProfile: WrestlerProfile | null = null;
  private showcaseCloseUp = false;

  private officials: {
    referee: CharacterInstance | null;
    announcer: CharacterInstance | null;
    manager: CharacterInstance | null;
    security: CharacterInstance | null;
    cheerleaders: Array<{ inst: CharacterInstance; isFemale: boolean }>;
  } = { referee: null, announcer: null, manager: null, security: null, cheerleaders: [] };

  public activeSetup: MatchSetupConfig | null = null;
  private remoteInputs: Record<string, InputState> = {};
  private mpSyncTimer = 0;
  private fpsSamples: number[] = [];
  private dynResScale = 1.0;

  constructor(canvas: HTMLCanvasElement, listeners: EngineListeners) {
    this.canvas = canvas;
    this.listeners = listeners;
    this.settings = this.save.loadSettings();
    this.career = new CareerSystem(this.save);
    this.audio = new AudioSystem(this.settings.audio);
    this.controls = new TouchControls(this.settings.controls, (updatedCtrl) => {
      this.settings.controls = updatedCtrl;
      this.save.saveSettings(this.settings);
    });

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.settings.graphics !== 'low',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.applyGraphicsQuality(this.settings.graphics);

    // Android WebView WebGL Context Lost / Restored Hardening
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.webglContextLost = true;
      this.paused = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.webglContextLost = false;
      this.applyGraphicsQuality(this.settings.graphics);
      this.paused = false;
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050a);
    this.scene.fog = new THREE.FogExp2(0x04060d, 0.0185);
    this.scene.add(this.arena.group);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.15, 160);
    this.camera.position.set(0, 3.8, 8.2);

    this.combat = new CombatEngine({
      onHudUpdate: (snap) => this.listeners.onHudUpdate(snap),
      onCameraShake: (amt) => {
        this.camShake = Math.min(1.0, this.camShake + amt);
      },
      onCommentaryBanner: (txt) => this.listeners.onCommentaryBanner(txt),
      onMatchEnd: (result) => {
        this.mode = 'victory';
        this.listeners.onModeChange('victory');
        const unlocked = this.activeSetup ? this.career.recordMatchOutcome(this.activeSetup, result) : [];
        this.listeners.onMatchEnd(result, unlocked);
      },
    });

    window.addEventListener('resize', this.handleResize);
    this.handleResize();
  }

  public async init(): Promise<void> {
    void this.packs.loadManifest();
    await this.showMenuShowcase('vektor-kron', 'iron_pulse_weekly');
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public handleResize = (): void => {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  public applyGraphicsQuality(quality: GraphicsQuality): void {
    this.settings.graphics = quality;
    const dprCap = quality === 'low' ? 1.0 : quality === 'medium' ? 1.25 : quality === 'high' ? 1.6 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap) * this.dynResScale);
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = quality === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.arena.setQuality(quality);
    this.save.saveSettings(this.settings);
  }

  public async showMenuShowcase(
    wrestlerId: string,
    arenaId: ArenaId = 'iron_pulse_weekly',
    outfitOverride?: OutfitVariant,
    closeUpFace = false
  ): Promise<void> {
    this.clearMatchEntities();
    this.mode = 'menu';
    this.paused = false;
    this.showcaseCloseUp = closeUpFace;
    this.listeners.onModeChange('menu');

    const arenaCfg = ARENAS[arenaId] ?? ARENAS.iron_pulse_weekly;
    this.arena.build(arenaCfg, this.settings.graphics);
    const profile = this.career.getWrestlerById(wrestlerId);
    this.showcaseProfile = profile;
    this.arena.setTitantron(profile.name, profile.nickname, profile.entranceColors);

    const char = await this.chars.spawnCharacter(profile, {
      attachBelt: Boolean(profile.championship),
      outfitOverride: outfitOverride ?? profile.selectedOutfit,
    });
    char.root.position.set(0, RING_DECK_Y, 0.35);
    char.root.rotation.set(0, closeUpFace ? 0.0 : 0.16, 0);
    this.scene.add(char.root);
    this.showcaseChar = char;
    this.activeCharacters.push(char);
  }

  /**
   * Studio portrait mode used for capturing authentic in-game 3D wrestler renders for 4K posters.
   */
  public async renderStudioPortrait(wrestlerId: string, outfit: OutfitVariant = 'default'): Promise<void> {
    this.clearMatchEntities();
    this.mode = 'menu';
    this.paused = true;
    this.arena.clear();
    this.scene.background = new THREE.Color(0x05060a);

    const key = new THREE.DirectionalLight(0xfff6e5, 2.4);
    key.position.set(2.5, 4.5, 5.5);
    const rim = new THREE.DirectionalLight(0xfacc15, 1.5);
    rim.position.set(-3.5, 3.0, -3.0);
    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.75);
    this.arena.group.add(key, rim, hemi);

    const profile = this.career.getWrestlerById(wrestlerId);
    const char = await this.chars.spawnCharacter(profile, {
      attachBelt: Boolean(profile.championship),
      outfitOverride: outfit,
      castShadow: false,
    });
    char.root.position.set(0, 0, 0);
    char.root.rotation.set(0, 0.14, 0);
    this.scene.add(char.root);
    this.activeCharacters.push(char);
    this.anim.applyPose(char, 'menu_idle', 0.4, 0, 1.0, profile.gender === 'female');
    this.chars.setExpression(char, profile.alignment === 'heel' ? 'roar_angry' : 'victory_smile', 0.55);

    this.camera.position.set(0, 1.18, 2.55);
    this.camera.lookAt(0, 1.02, 0);
    this.renderer.render(this.scene, this.camera);
  }

  public async startMatch(setup: MatchSetupConfig): Promise<void> {
    this.audio.unlock();
    this.clearMatchEntities();
    this.activeSetup = setup;
    this.paused = false;

    const mt = MATCH_TYPES[setup.matchType];
    const arenaCfg = ARENAS[setup.arenaId] ?? ARENAS[mt.recommendedArena];
    const rules = { ...mt.rules, ...(setup.rulesOverride || {}) };

    const cageOverride = rules.enclosedCell ? 'hell_cell' : rules.cageEscape ? 'steel_cage' : arenaCfg.cageType;
    this.arena.build(arenaCfg, this.settings.graphics, {
      cageOverride,
      showSuspendedBelt: rules.ladderObjective,
    });

    // Spawn Official Show Personnel (Referee, Ring Announcer, Ringside Manager, Arena Security, Cheerleaders!)
    const refChar = await this.chars.spawnCharacter({ id: 'ref-callahan' }, { castShadow: true });
    refChar.root.position.set(0, RING_DECK_Y, -2.3);
    this.scene.add(refChar.root);
    this.officials.referee = refChar;
    this.activeCharacters.push(refChar);

    const annChar = await this.chars.spawnCharacter({ id: 'announcer-claire' }, { castShadow: false });
    annChar.root.position.set(5.5, 0, 2.4);
    annChar.root.rotation.y = -Math.PI / 2;
    this.scene.add(annChar.root);
    this.officials.announcer = annChar;
    this.activeCharacters.push(annChar);

    const mgrChar = await this.chars.spawnCharacter({ id: 'manager-suit' }, { castShadow: false });
    mgrChar.root.position.set(-4.8, 0, -2.6);
    mgrChar.root.rotation.y = Math.PI * 0.35;
    this.scene.add(mgrChar.root);
    this.officials.manager = mgrChar;
    this.activeCharacters.push(mgrChar);

    const secChar = await this.chars.spawnCharacter({ id: 'security-guard' }, { castShadow: false });
    secChar.root.position.set(-4.6, 0, 5.2);
    secChar.root.rotation.y = Math.PI * 0.75;
    this.scene.add(secChar.root);
    this.officials.security = secChar;
    this.activeCharacters.push(secChar);

    // Stage Cheerleaders & Dancers (Male & Female with Pompoms — toggleable in settings!)
    if (this.settings.cheerleadersEnabled && this.settings.stagePerformersEnabled && arenaCfg.hasStagePerformers) {
      const cheerCoords: Array<{ x: number; z: number; id: string; isFemale: boolean; pomHex: number }> = [
        { x: -4.2, z: -18.8, id: 'performer-stage-f', isFemale: true, pomHex: 0xfacc15 },
        { x: 4.2, z: -18.8, id: 'performer-stage-f', isFemale: true, pomHex: 0xef4444 },
        { x: -2.9, z: -18.0, id: 'performer-stage-m', isFemale: false, pomHex: 0x38bdf8 },
        { x: 2.9, z: -18.0, id: 'performer-stage-m', isFemale: false, pomHex: 0xfacc15 },
      ];
      const count = this.settings.graphics === 'low' ? 2 : 4;
      for (const cc of cheerCoords.slice(0, count)) {
        const perf = await this.chars.spawnCharacter(
          { id: cc.id },
          { castShadow: false, attachPompoms: true, pompomColorHex: cc.pomHex }
        );
        perf.root.position.set(cc.x, 0.48, cc.z);
        perf.root.rotation.y = 0;
        this.scene.add(perf.root);
        this.officials.cheerleaders.push({ inst: perf, isFemale: cc.isFemale });
        this.activeCharacters.push(perf);
      }
    }

    const initialList = setup.matchType === 'royal_rumble' ? setup.participants.slice(0, 4) : setup.participants;
    const rumbleReserve: WrestlerProfile[] =
      setup.matchType === 'royal_rumble'
        ? setup.participants.slice(4).map((p) => this.career.getWrestlerById(p.wrestlerId))
        : [];

    const spawned: Array<{
      profile: WrestlerProfile;
      character: CharacterInstance;
      ringOutfit: OutfitVariant;
      team: number;
      control: 'player1' | 'player2' | 'ai' | 'remote';
      remotePeerId?: string;
      entranceOverride?: WrestlerProfile['entranceStyle'];
    }> = [];

    for (const part of initialList) {
      const baseProf = this.career.getWrestlerById(part.wrestlerId);
      const prof: WrestlerProfile =
        setup.modeContext === 'career' && part.control === 'player1'
          ? {
              ...baseProf,
              stats: {
                power: Math.min(99, baseProf.stats.power + this.career.profile.career.attributeBonuses.power),
                speed: Math.min(99, baseProf.stats.speed + this.career.profile.career.attributeBonuses.speed),
                technical: Math.min(99, baseProf.stats.technical + this.career.profile.career.attributeBonuses.technical),
                stamina: Math.min(99, baseProf.stats.stamina + this.career.profile.career.attributeBonuses.stamina),
                toughness: Math.min(99, baseProf.stats.toughness + this.career.profile.career.attributeBonuses.toughness),
                charisma: Math.min(99, baseProf.stats.charisma + this.career.profile.career.attributeBonuses.charisma),
              },
            }
          : baseProf;

      const ringOutfit: OutfitVariant = part.outfitOverride ?? prof.selectedOutfit ?? 'default';
      const char = await this.chars.spawnCharacter(prof, {
        attachBelt: Boolean(prof.championship),
        outfitOverride: ringOutfit,
      });
      this.scene.add(char.root);
      this.activeCharacters.push(char);
      spawned.push({
        profile: prof,
        character: char,
        ringOutfit,
        team: part.team,
        control: part.control,
        remotePeerId: part.remotePeerId,
        entranceOverride: part.entranceOverride,
      });
    }

    void this.audio.startCrowdAmbience();

    const beginCombat = () => {
      spawned.forEach((s) => {
        if (s.character.beltMesh) s.character.beltMesh.visible = false;
      });
      this.mode = 'match';
      this.listeners.onModeChange('match');
      this.combat.initMatch(setup, spawned, refChar, rumbleReserve, async (nextP) => {
        const ch = await this.chars.spawnCharacter(nextP, { attachBelt: false });
        this.scene.add(ch.root);
        this.activeCharacters.push(ch);
        return ch;
      });
    };

    const runEntrances =
      this.settings.entrancesEnabled &&
      !setup.skipEntrances &&
      setup.modeContext !== 'training' &&
      setup.modeContext !== 'practice';

    if (runEntrances) {
      this.mode = 'entrance';
      this.listeners.onModeChange('entrance');
      spawned.forEach((s) => { s.character.root.visible = false; });

      const entries: EntranceEntry[] = [];
      if (rules.tagTeamRules && spawned.length >= 4) {
        entries.push({
          profile: spawned[0].profile,
          character: spawned[0].character,
          ringOutfit: spawned[0].ringOutfit,
          partnerProfile: spawned[1].profile,
          partnerCharacter: spawned[1].character,
          styleOverride: 'tag_team',
          targetCornerIndex: 0,
        });
        entries.push({
          profile: spawned[2].profile,
          character: spawned[2].character,
          ringOutfit: spawned[2].ringOutfit,
          partnerProfile: spawned[3].profile,
          partnerCharacter: spawned[3].character,
          styleOverride: 'tag_team',
          targetCornerIndex: 1,
        });
        for (let i = 4; i < spawned.length; i++) spawned[i].character.root.visible = true;
      } else {
        const featuredCount = Math.min(spawned.length, 2);
        for (let i = 0; i < featuredCount; i++) {
          entries.push({
            profile: spawned[i].profile,
            character: spawned[i].character,
            ringOutfit: spawned[i].ringOutfit,
            styleOverride: spawned[i].entranceOverride,
            targetCornerIndex: i,
          });
        }
        for (let i = featuredCount; i < spawned.length; i++) spawned[i].character.root.visible = true;
      }

      this.entrances.start(
        entries,
        this.arena,
        this.audio,
        this.chars,
        setup.eventTitle || arenaCfg.showBrand,
        (banner) => this.listeners.onEntranceBanner(banner),
        beginCombat
      );
    } else {
      void this.audio.playOneShot('bell_ring', 'sfx', 0.95);
      beginCombat();
    }
  }

  public skipEntrance(): void {
    if (this.mode === 'entrance') this.entrances.skip(this.arena, this.audio, this.chars);
  }

  public setRemoteInput(peerId: string, input: InputState): void {
    this.remoteInputs[peerId] = input;
  }

  public applyNetworkStateSync(fighters: Array<Record<string, unknown>>): void {
    if (this.mode !== 'match' || this.mp?.isHost()) return;
    for (const remote of fighters) {
      const f = this.combat.fighters.find((x) => x.id === remote.id);
      if (!f) continue;
      f.x = THREE.MathUtils.lerp(f.x, Number(remote.x ?? f.x), 0.45);
      f.y = THREE.MathUtils.lerp(f.y, Number(remote.y ?? f.y), 0.45);
      f.z = THREE.MathUtils.lerp(f.z, Number(remote.z ?? f.z), 0.45);
      f.rotY = Number(remote.rotY ?? f.rotY);
      f.hp = Number(remote.hp ?? f.hp);
      if (typeof remote.legal === 'boolean') f.legal = remote.legal;
      f.stamina = Number(remote.stamina ?? f.stamina);
      f.momentum = Number(remote.momentum ?? f.momentum);
    }
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) this.audio.pauseAll();
    else this.audio.resumeAll();
  }

  public getAverageFps(): number {
    if (this.fpsSamples.length === 0) return 60;
    return Math.round(this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length);
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.webglContextLost || this.paused) return;

    // Respect 30 FPS / 60 FPS cap setting for mid-range Android thermal efficiency
    const minFrameMs = this.settings.fpsCap === 30 ? 31 : 0;
    if (minFrameMs > 0 && now - this.lastFrameRenderMs < minFrameMs) return;
    this.lastFrameRenderMs = now;

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (rawDt > 0) {
      this.fpsSamples.push(1 / rawDt);
      if (this.fpsSamples.length > 30) {
        this.fpsSamples.shift();
        // Dynamic resolution scaling on slow GPUs
        if (this.settings.dynamicResolution) {
          const avg = this.getAverageFps();
          if (avg < 24 && this.dynResScale > 0.72) {
            this.dynResScale = Math.max(0.72, this.dynResScale - 0.08);
            this.applyGraphicsQuality(this.settings.graphics);
          } else if (avg > 52 && this.dynResScale < 1.0) {
            this.dynResScale = Math.min(1.0, this.dynResScale + 0.05);
            this.applyGraphicsQuality(this.settings.graphics);
          }
        }
      }
    }

    this.elapsed += dt;
    this.arena.update(dt, this.elapsed);

    // Animate stage cheerleaders with pompom choreography + ringside officials
    for (const ch of this.officials.cheerleaders) {
      this.anim.applyPose(ch.inst, 'cheerleader_routine', this.elapsed, 0, 0.22, ch.isFemale);
      this.chars.setExpression(ch.inst, 'victory_smile', 0.6);
    }
    if (this.officials.announcer) this.anim.applyPose(this.officials.announcer, 'menu_idle', this.elapsed, 0, 0.14, true);
    if (this.officials.manager) this.anim.applyPose(this.officials.manager, 'menu_idle', this.elapsed + 1.1, 0, 0.14, false);
    if (this.officials.security) this.anim.applyPose(this.officials.security, 'menu_idle', this.elapsed + 2.2, 0, 0.14, false);

    if (this.mode === 'menu' && this.showcaseChar) {
      this.anim.applyPose(this.showcaseChar, 'menu_idle', this.elapsed, 0, 0.18, this.showcaseProfile?.gender === 'female');
      const blink = Math.sin(this.elapsed * 0.9) > 0.96 ? 1 : 0;
      this.chars.setExpression(this.showcaseChar, 'neutral', 0, blink);

      if (this.showcaseCloseUp) {
        this.camera.position.lerp(new THREE.Vector3(0.05, RING_DECK_Y + 1.66, 1.38), Math.min(1, dt * 6));
        this.camera.lookAt(0, RING_DECK_Y + 1.56, 0.35);
      } else {
        const orbit = Math.sin(this.elapsed * 0.32) * 0.85;
        this.camera.position.lerp(new THREE.Vector3(orbit + 0.65, RING_DECK_Y + 1.48, 3.35), Math.min(1, dt * 3));
        this.camera.lookAt(0, RING_DECK_Y + 1.18, 0.35);
      }
    } else if (this.mode === 'entrance') {
      if (this.officials.referee) {
        this.officials.referee.root.position.set(-2.2, RING_DECK_Y, 1.9);
        this.officials.referee.root.rotation.y = Math.PI;
        this.anim.applyPose(this.officials.referee, 'menu_idle', this.elapsed, 0, 0.25, false);
      }
      this.entrances.update(dt, this.elapsed, this.camera, this.arena, this.audio, this.anim, this.chars);
    } else if (this.mode === 'match') {
      const p1In = this.controls.samplePlayer1();
      const hasP2 = this.combat.fighters.some((f) => f.control === 'player2');
      const p2In = hasP2 ? this.controls.samplePlayer2() : null;

      if (this.mp && this.mp.status === 'connected' && this.mp.room?.started) {
        this.mpSyncTimer += dt;
        if (this.mpSyncTimer >= 0.05) {
          this.mpSyncTimer = 0;
          this.mp.sendInput(p1In);
          if (this.mp.isHost()) {
            this.mp.sendStateSync(
              this.combat.fighters.map((f) => ({
                id: f.id,
                x: f.x,
                y: f.y,
                z: f.z,
                rotY: f.rotY,
                hp: f.hp,
                legal: f.legal,
                stamina: f.stamina,
                momentum: f.momentum,
                state: f.state,
                animClip: f.animClip,
              }))
            );
          }
        }
      }

      this.combat.update(
        dt,
        this.elapsed,
        p1In,
        p2In,
        this.remoteInputs,
        this.settings.difficulty,
        this.arena,
        this.audio,
        this.anim,
        this.chars,
        this.settings.slowMoReplayEnabled
      );

      // Broadcast Hard-Cam + Slow-Mo Finisher Zoom + 2.9 Near-Fall Zoom!
      const center = this.combat.getCameraFocusCenter();
      if (this.combat.slowMoTimer > 0) {
        this.camPosTarget.set(center.x + 2.3, center.y + 1.15, center.z + 2.8);
        this.camLookTarget.copy(center);
      } else if (this.combat.nearFallZoomActive) {
        this.camPosTarget.set(center.x + 1.9, center.y + 1.3, center.z + 3.2);
        this.camLookTarget.copy(center);
      } else {
        const legals = this.combat.fighters.filter((f) => !f.eliminated && f.legal);
        let spread = 2.4;
        for (let i = 0; i < legals.length; i++) {
          for (let j = i + 1; j < legals.length; j++) {
            spread = Math.max(spread, Math.hypot(legals[i].x - legals[j].x, legals[i].z - legals[j].z));
          }
        }
        const dist = Math.max(6.2, Math.min(11.4, 4.9 + spread * 0.78));
        this.camPosTarget.set(center.x * 0.65, center.y + 2.35 + spread * 0.22, center.z + dist);
        this.camLookTarget.set(center.x, center.y - 0.1, center.z);
      }

      this.camera.position.lerp(this.camPosTarget, Math.min(1, dt * 4.8));
      if (this.camShake > 0.01) {
        this.camShake = Math.max(0, this.camShake - dt * 2.8);
        this.camera.position.x += (Math.random() - 0.5) * this.camShake * 0.45;
        this.camera.position.y += (Math.random() - 0.5) * this.camShake * 0.35;
      }
      this.camera.lookAt(this.camLookTarget);
    } else if (this.mode === 'victory') {
      const winner = this.combat.fighters.find((f) => f.state === 'victory') ?? this.combat.fighters[0];
      this.combat.updateRefereeVictory(this.elapsed, this.anim);
      if (winner) {
        if (winner.character.beltMesh) {
          winner.character.beltMesh.visible = Boolean(this.activeSetup?.championshipTitle || winner.profile.championship);
        }
        this.anim.applyPose(winner.character, 'victory', this.elapsed, 0.5, 0.2, winner.profile.gender === 'female');
        this.chars.setExpression(winner.character, 'victory_smile', 1.0);
        const ang = this.elapsed * 0.45;
        this.camera.position.lerp(
          new THREE.Vector3(winner.x + Math.sin(ang) * 3.0, winner.y + 1.55, winner.z + Math.cos(ang) * 3.0),
          Math.min(1, dt * 3.5)
        );
        this.camera.lookAt(winner.x, winner.y + 1.25, winner.z);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  private clearMatchEntities(): void {
    for (const ch of this.activeCharacters) {
      this.scene.remove(ch.root);
      ch.dispose();
    }
    this.activeCharacters = [];
    this.showcaseChar = null;
    this.officials = { referee: null, announcer: null, manager: null, security: null, cheerleaders: [] };
    this.audio.stopCrowdAmbience();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.clearMatchEntities();
    this.renderer.dispose();
  }
}
