import * as THREE from 'three';
import type { ArenaSystem } from '../arenas/ArenaSystem';
import { RING_DECK_Y, RING_HALF } from '../arenas/ArenaSystem';
import type { AnimClipName, AnimationSystem } from '../characters/AnimationSystem';
import type { CharacterInstance, CharacterSystem } from '../characters/CharacterSystem';
import { MATCH_TYPES } from '../data/matchTypes';
import type { AudioSystem } from '../engine/AudioSystem';
import { PhysicsCollision, type SpatialBody } from '../engine/PhysicsCollision';
import type {
  DifficultyLevel,
  FacialExpression,
  InputState,
  MatchResultSummary,
  MatchRules,
  MatchSetupConfig,
  MoveDefinition,
  WrestlerProfile,
} from '../types/game';
import { AISystem } from './AISystem';
import { MOVES, resolveWrestlerFinisher, resolveWrestlerSignature } from './moves';

export type FighterState =
  | 'idle'
  | 'attacking'
  | 'stunned'
  | 'downed'
  | 'getup'
  | 'pinning'
  | 'pinned'
  | 'submission_apply'
  | 'submission_trapped'
  | 'climbing'
  | 'whipped'
  | 'taunt'
  | 'victory';

export interface WrestlerFighter extends SpatialBody {
  profile: WrestlerProfile;
  character: CharacterInstance;
  team: number;
  control: 'player1' | 'player2' | 'ai' | 'remote';
  remotePeerId?: string;
  legal: boolean;
  eliminated: boolean;
  rotY: number;
  hp: number;
  maxHp: number;
  stamina: number;
  momentum: number;
  state: FighterState;
  animClip: AnimClipName;
  activeMove: MoveDefinition | null;
  actionTargetId: string | null;
  actionTimer: number;
  actionDuration: number;
  impactFired: boolean;
  hitFlash: number;
  downTimer: number;
  comboStep: number;
  comboResetTimer: number;
  heldWeaponId: string | null;
  targetId: string | null;
  beltProgress: number;
  ringOutTimer: number;
  dqWarnings: number;
  cornerSlotIndex: number;
  pinBreakupCooldown: number;
}

export interface CombatHudSnapshot {
  matchName: string;
  eventTitle: string;
  elapsedSec: number;
  ironManRemainingSec: number;
  ironManScores: Record<number, number>;
  slowMoReplayActive: boolean;
  nearFallZoomActive: boolean;
  fighters: Array<{
    id: string;
    name: string;
    nickname: string;
    team: number;
    control: string;
    hp: number;
    maxHp: number;
    stamina: number;
    momentum: number;
    legal: boolean;
    eliminated: boolean;
    state: FighterState;
    finisherName: string;
    signatureName: string;
    heldWeapon: string | null;
    beltProgress: number;
    ringOutCount: number;
  }>;
  pinState: {
    active: boolean;
    pinnerName: string;
    pinnedName: string;
    pinnedId: string;
    count: number;
    kickoutMeter: number;
    isPlayerPinned: boolean;
  } | null;
  submissionState: {
    active: boolean;
    attackerName: string;
    victimName: string;
    victimId: string;
    progress: number;
    isPlayerVictim: boolean;
  } | null;
  lmsCount: { active: boolean; victimName: string; count: number } | null;
  reversalPrompt: boolean;
  contextHint: string;
  bannerText: string;
  crowdExcitement: number;
  rumbleRemaining: number;
  trainingStepText: string;
}

export interface CombatCallbacks {
  onHudUpdate: (snap: CombatHudSnapshot) => void;
  onMatchEnd: (result: MatchResultSummary) => void;
  onCameraShake: (intensity: number) => void;
  onCommentaryBanner: (text: string) => void;
}

export class CombatEngine {
  public fighters: WrestlerFighter[] = [];
  public physics = new PhysicsCollision();
  public rules: MatchRules = MATCH_TYPES.one_on_one.rules;
  public matchName = 'One-on-One';
  public setup: MatchSetupConfig | null = null;
  public active = false;
  public ended = false;
  public elapsedSec = 0;

  // AAA Combat Feel: Hit-Stop Freeze, Slow-Mo Finisher Instant Replay, 2.9 Near-Fall Zoom!
  public hitStopTimer = 0;
  public slowMoTimer = 0;
  public slowMoFocusPos = new THREE.Vector3(0, RING_DECK_Y + 1.1, 0);
  public nearFallZoomActive = false;

  private ai = new AISystem();
  private refereeChar: CharacterInstance | null = null;
  private refX = 0;
  private refZ = -2.2;
  private refRotY = 0;

  private pinState: {
    pinnerId: string;
    pinnedId: string;
    timer: number;
    count: number;
    kickoutMeter: number;
    partnerSaveAttempted: boolean;
  } | null = null;

  private subState: { attackerId: string; victimId: string; progress: number; timer: number } | null = null;
  private lmsState: { victimId: string; timer: number; count: number } | null = null;
  private ironManScores: Record<number, number> = { 0: 0, 1: 0 };

  private rumbleQueue: WrestlerProfile[] = [];
  private rumbleNextTimer = 14;
  private rumbleSpawnHandler?: (profile: WrestlerProfile) => Promise<CharacterInstance>;

  private bannerText = '';
  private bannerTimer = 0;
  private crowdExcitement = 0.3;
  private bigMoves = 0;
  private reversals = 0;
  private nearFalls = 0;

  private trainingGoalIndex = 0;
  private trainingGoals = [
    'Land 2 Strikes (Strike Button / J)',
    'Execute a Grapple Slam (Grapple Button / K)',
    'Perform a Reversal or Taunt (Reverse / L or T)',
    'Pin Your Opponent for a 3-Count (Pin Button / P)',
  ];
  private trainingProgress = 0;
  private callbacks: CombatCallbacks;
  private hudThrottle = 0;

  constructor(callbacks: CombatCallbacks) {
    this.callbacks = callbacks;
  }

  public initMatch(
    setup: MatchSetupConfig,
    spawnedFighters: Array<{
      profile: WrestlerProfile;
      character: CharacterInstance;
      team: number;
      control: WrestlerFighter['control'];
      remotePeerId?: string;
    }>,
    referee: CharacterInstance | null,
    rumbleReserve: WrestlerProfile[],
    rumbleSpawnHandler?: (p: WrestlerProfile) => Promise<CharacterInstance>
  ): void {
    const mt = MATCH_TYPES[setup.matchType];
    this.setup = setup;
    this.matchName = mt.name;
    this.rules = { ...mt.rules, ...(setup.rulesOverride || {}) };
    if (setup.championshipTitle) this.rules.championshipTitle = setup.championshipTitle;

    this.refereeChar = referee;
    this.refX = 0;
    this.refZ = -2.35;
    this.refRotY = 0;

    this.ai.reset();
    this.physics.initWeaponsForMatch(this.rules);

    this.pinState = null;
    this.subState = null;
    this.lmsState = null;
    this.ironManScores = { 0: 0, 1: 0 };
    this.rumbleQueue = [...rumbleReserve];
    this.rumbleNextTimer = 12;
    this.rumbleSpawnHandler = rumbleSpawnHandler;
    this.elapsedSec = 0;
    this.hitStopTimer = 0;
    this.slowMoTimer = 0;
    this.nearFallZoomActive = false;
    this.active = true;
    this.ended = false;
    this.bigMoves = 0;
    this.reversals = 0;
    this.nearFalls = 0;
    this.crowdExcitement = 0.35;
    this.trainingGoalIndex = 0;
    this.trainingProgress = 0;

    const legalPerTeam = new Set<number>();
    const teamCornerCounts: Record<number, number> = {};

    this.fighters = spawnedFighters.map((item, idx) => {
      const isLegal = this.rules.tagTeamRules ? !legalPerTeam.has(item.team) : true;
      if (isLegal) legalPerTeam.add(item.team);

      const cornerSlot = teamCornerCounts[item.team] ?? 0;
      teamCornerCounts[item.team] = cornerSlot + 1;

      const startSpots: Array<[number, number, number]> = [
        [-1.65, -0.25, Math.PI / 2],
        [1.65, 0.25, -Math.PI / 2],
        [0, -1.75, 0],
        [0, 1.75, Math.PI],
        [-1.8, 1.5, Math.PI * 0.75],
        [1.8, -1.5, -Math.PI * 0.25],
      ];

      let sx = startSpots[idx % startSpots.length][0];
      let sz = startSpots[idx % startSpots.length][1];
      let sry = startSpots[idx % startSpots.length][2];

      if (this.rules.tagTeamRules && !isLegal) {
        const sign = item.team === 0 ? -1 : 1;
        const offset = (cornerSlot - 1) * 0.82;
        sx = sign * (RING_HALF - 0.36);
        sz = sign * (RING_HALF - 0.36 - offset);
        sry = sign < 0 ? Math.PI * 0.25 : -Math.PI * 0.75;
      }

      const maxHp = Math.round(90 + item.profile.stats.toughness * 0.35);
      // Iron Case Cash-In starts defending champ fatigued (realistic post-match cash-in!)
      const startHp = setup.modeContext === 'iron_case_cashin' && item.team === 1 ? Math.round(maxHp * 0.42) : maxHp;

      item.character.root.position.set(sx, RING_DECK_Y, sz);
      item.character.root.rotation.set(0, sry, 0);

      return {
        id: `${item.profile.id}_${idx}`,
        profile: item.profile,
        character: item.character,
        team: item.team,
        control: item.control,
        remotePeerId: item.remotePeerId,
        legal: isLegal,
        eliminated: false,
        x: sx,
        y: RING_DECK_Y,
        z: sz,
        vx: 0,
        vz: 0,
        rotY: sry,
        inRing: true,
        onTopRope: false,
        climbingLadderId: null,
        climbingCage: false,
        climbHeight: 0,
        hp: startHp,
        maxHp,
        stamina: 100,
        momentum: setup.modeContext === 'practice' || setup.modeContext === 'iron_case_cashin' ? 100 : 15,
        state: 'idle',
        animClip: 'idle',
        activeMove: null,
        actionTargetId: null,
        actionTimer: 0,
        actionDuration: 0,
        impactFired: false,
        hitFlash: 0,
        downTimer: 0,
        comboStep: 0,
        comboResetTimer: 0,
        heldWeaponId: null,
        targetId: null,
        beltProgress: 0,
        ringOutTimer: 0,
        dqWarnings: 0,
        cornerSlotIndex: cornerSlot,
        pinBreakupCooldown: 0,
      };
    });

    this.showBanner(
      setup.eventTitle ? `${setup.eventTitle} — ${this.matchName.toUpperCase()}!` : `${this.matchName.toUpperCase()} — BELL RINGS!`,
      2.4
    );
  }

  public showBanner(text: string, duration = 2.2): void {
    this.bannerText = text;
    this.bannerTimer = duration;
    this.callbacks.onCommentaryBanner(text);
  }

  public update(
    rawDt: number,
    elapsed: number,
    player1Input: InputState,
    player2Input: InputState | null,
    remoteInputs: Record<string, InputState>,
    difficulty: DifficultyLevel,
    arena: ArenaSystem,
    audio: AudioSystem,
    anim: AnimationSystem,
    chars: CharacterSystem,
    slowMoEnabled = true
  ): void {
    if (!this.active || this.ended) return;

    // 1. Hit-stop freeze frame (impact pause for AAA weight)
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      return;
    }

    // 2. Slow-Mo Finisher Instant Replay dilation
    let dt = rawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
      dt = rawDt * 0.36;
    }

    this.elapsedSec += dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - rawDt);
      if (this.bannerTimer === 0) this.bannerText = '';
    }
    this.crowdExcitement = Math.max(0.25, this.crowdExcitement - dt * 0.04);
    arena.setCrowdExcitement(this.crowdExcitement);
    audio.setCrowdExcitement(this.crowdExcitement);

    // 3. Iron Man Clock Check
    if (this.rules.ironManDurationSec > 0 && this.elapsedSec >= this.rules.ironManDurationSec) {
      const s0 = this.ironManScores[0] ?? 0;
      const s1 = this.ironManScores[1] ?? 0;
      if (s0 !== s1) {
        this.concludeMatch(s0 > s1 ? 0 : 1, `Iron Man Decision (${s0} - ${s1})`, arena, audio);
        return;
      } else {
        this.showBanner('SUDDEN DEATH OVERTIME! NEXT FALL WINS!', 3.0);
        this.rules.ironManDurationSec = 0;
      }
    }

    // 4. Royal Rumble Queue
    if (this.rumbleQueue.length > 0 && this.fighters.filter((f) => !f.eliminated).length < 6) {
      this.rumbleNextTimer -= dt;
      if (this.rumbleNextTimer <= 0) {
        this.rumbleNextTimer = 13;
        const nextP = this.rumbleQueue.shift()!;
        void this.spawnRumbleEntrant(nextP, arena, audio);
      }
    }

    // 5. Update Fighters
    const isPractice = this.setup?.modeContext === 'practice';
    const autoBlink = Math.sin(elapsed * 0.9) > 0.97 ? 1.0 : 0.0;

    for (const f of this.fighters) {
      if (f.eliminated) {
        f.character.root.visible = false;
        continue;
      }

      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt * 3.5);
      if (f.pinBreakupCooldown > 0) f.pinBreakupCooldown = Math.max(0, f.pinBreakupCooldown - dt);
      if (f.comboResetTimer > 0) {
        f.comboResetTimer -= dt;
        if (f.comboResetTimer <= 0) f.comboStep = 0;
      }

      const stamRegen = f.state === 'idle' ? 14 : f.state === 'downed' ? 9 : 3;
      f.stamina = Math.min(100, f.stamina + stamRegen * dt);

      let input: InputState;
      if (f.control === 'player1') input = player1Input;
      else if (f.control === 'player2' && player2Input) input = player2Input;
      else if (f.control === 'remote' && f.remotePeerId && remoteInputs[f.remotePeerId]) input = remoteInputs[f.remotePeerId];
      else input = this.ai.computeInput(f, this.fighters, this.physics.weapons, this.rules, difficulty, dt, isPractice);

      if (!f.legal) {
        this.updateCornerPartner(f, dt);
        anim.applyPose(f.character, 'idle', elapsed, 0, 0.16, f.profile.gender === 'female');
        chars.setExpression(f.character, 'neutral', 0, autoBlink);
        continue;
      }

      this.ensureTarget(f, input.switchTarget);
      if (input.switchTarget && this.rules.tagTeamRules) {
        this.tryTagPartner(f, audio);
      }

      this.stepFighterState(f, input, dt, arena, audio, slowMoEnabled);

      const colEvents = this.physics.stepBody(f, dt, this.rules);
      for (const ev of colEvents) {
        if (ev.type === 'rope_rebound') {
          arena.triggerRopeBounce();
          void audio.playOneShot('rope_bounce', 'sfx', 0.8);
          if (f.state === 'whipped') f.state = 'idle';
        } else if (ev.type === 'barricade_hit' || ev.type === 'cage_hit') {
          f.hp = Math.max(1, f.hp - 6);
          f.hitFlash = 0.85;
          void audio.playOneShot(ev.type === 'cage_hit' ? 'ladder_hit' : 'body_slam', 'sfx', 0.9);
          this.callbacks.onCameraShake(0.32);
          this.showBanner(ev.type === 'cage_hit' ? 'CRUSHED INTO THE STEEL CAGE!' : 'CRASHED INTO THE BARRICADE!', 1.5);
        } else if (ev.type === 'announce_table_hit' && !arena.announceTableBroken) {
          arena.breakAnnounceTable();
          f.hp = Math.max(1, f.hp - 16);
          f.state = 'downed';
          f.downTimer = 3.0;
          this.hitStopTimer = 0.07;
          void audio.playOneShot('table_break', 'sfx', 1.0);
          audio.playCommentary('comm_weapon');
          this.callbacks.onCameraShake(0.6);
          this.showBanner('THROUGH THE ANNOUNCE TABLE!', 2.2);
        }
      }

      if (this.rules.countOut && !f.inRing) {
        f.ringOutTimer += dt;
        if (f.ringOutTimer >= 10) {
          this.handleEliminationOrWin(f, null, 'Count-Out (10)', arena, audio);
          if (this.ended) return;
        }
      } else {
        f.ringOutTimer = 0;
      }

      if (f.heldWeaponId) {
        const w = this.physics.weapons.find((wp) => wp.id === f.heldWeaponId);
        if (w) {
          w.inRing = f.inRing;
          w.position.x = f.x + Math.sin(f.rotY) * 0.58;
          w.position.y = f.y + 1.05;
          w.position.z = f.z + Math.cos(f.rotY) * 0.58;
          w.rotationY = f.rotY;
        }
      }

      f.character.root.position.set(f.x, f.y, f.z);
      f.character.root.rotation.y = f.rotY;
      const prog = f.actionDuration > 0 ? Math.min(1, f.actionTimer / f.actionDuration) : 0;
      anim.applyPose(f.character, f.animClip, elapsed, prog, 0.24, f.profile.gender === 'female');

      // Drive live FACS facial morph targets + stamina-linked sweat sheen!
      const expr: FacialExpression =
        f.state === 'victory'
          ? 'victory_smile'
          : f.state === 'downed' || f.state === 'stunned' || f.state === 'submission_trapped' || f.hitFlash > 0.2
            ? 'pain_sell'
            : f.state === 'attacking' || f.state === 'taunt' || f.state === 'submission_apply'
              ? 'roar_angry'
              : 'neutral';
      chars.setExpression(f.character, expr, expr === 'neutral' ? 0 : 0.9, autoBlink);
      chars.setDamageAndSweat(f.character, f.hp / f.maxHp, f.stamina / 100, f.hitFlash, 7);
    }

    for (let i = 0; i < this.fighters.length; i++) {
      for (let j = i + 1; j < this.fighters.length; j++) {
        const a = this.fighters[i];
        const b = this.fighters[j];
        if (!a.eliminated && !b.eliminated && a.legal && b.legal && a.state !== 'pinning' && b.state !== 'pinning') {
          this.physics.separatePair(a, b, 0.78);
        }
      }
    }

    this.updatePinfall(dt, player1Input, player2Input, arena, audio);
    this.updateSubmission(dt, player1Input, player2Input, arena, audio);
    this.updateLastManStanding(dt, arena, audio);
    this.updateReferee(dt, elapsed, anim);
    arena.syncWeapons(this.physics.weapons);

    this.hudThrottle += rawDt;
    if (this.hudThrottle >= 0.05) {
      this.hudThrottle = 0;
      this.callbacks.onHudUpdate(this.buildHudSnapshot());
    }
  }

  private stepFighterState(
    f: WrestlerFighter,
    input: InputState,
    dt: number,
    arena: ArenaSystem,
    audio: AudioSystem,
    slowMoEnabled: boolean
  ): void {
    if (f.state === 'pinned' || f.state === 'pinning' || f.state === 'submission_apply' || f.state === 'submission_trapped') return;

    if (f.state === 'climbing') {
      const climbSpeed = 1.45;
      if (input.moveZ < -0.2 || input.contextAction) f.climbHeight = Math.min(2.6, f.climbHeight + climbSpeed * dt);
      else if (input.moveZ > 0.35) {
        f.climbHeight = Math.max(0, f.climbHeight - climbSpeed * dt);
        if (f.climbHeight <= 0.05) {
          f.climbingLadderId = null;
          f.climbingCage = false;
          f.state = 'idle';
          f.y = RING_DECK_Y;
          return;
        }
      }
      f.y = RING_DECK_Y + f.climbHeight;
      f.animClip = f.climbingCage ? 'cage_climb' : 'ladder_climb';

      if (f.climbHeight >= 2.45) {
        if (f.climbingLadderId && this.rules.ladderObjective) {
          f.beltProgress = Math.min(100, f.beltProgress + 34 * dt);
          if (f.beltProgress >= 100) {
            this.concludeMatch(f.team, `${f.profile.name} Retrieved the Championship!`, arena, audio, [f]);
            return;
          }
        } else if (f.climbingCage && this.rules.cageEscape) {
          f.beltProgress = Math.min(100, f.beltProgress + 36 * dt);
          if (f.beltProgress >= 100) {
            this.concludeMatch(f.team, `${f.profile.name} Escaped the Steel Cage!`, arena, audio, [f]);
            return;
          }
        }
      }
      return;
    }

    if (f.state === 'downed') {
      f.animClip = 'knockdown_back';
      f.downTimer -= dt;
      if (input.strike || input.grapple) f.downTimer -= dt * 0.8;
      if (f.downTimer <= 0 && !this.lmsState) {
        f.state = 'getup';
        f.actionTimer = 0;
        f.actionDuration = 0.65;
        f.animClip = 'getup';
      } else if (f.downTimer <= 0 && this.lmsState && this.lmsState.victimId === f.id && f.hp > 6) {
        this.lmsState = null;
        f.state = 'getup';
        f.actionTimer = 0;
        f.actionDuration = 0.65;
        f.animClip = 'getup';
        f.hp = Math.max(f.hp, 12);
      }
      return;
    }

    if (f.state === 'getup' || f.state === 'stunned' || f.state === 'taunt') {
      f.actionTimer += dt;
      if (f.actionTimer >= f.actionDuration) {
        f.state = 'idle';
        f.animClip = 'idle';
        f.activeMove = null;
      }
      return;
    }

    if (f.state === 'attacking' && f.activeMove) {
      f.actionTimer += dt;
      const move = f.activeMove;
      if (!f.impactFired && f.actionTimer >= move.impactTime) {
        f.impactFired = true;
        this.resolveMoveImpact(f, move, arena, audio, slowMoEnabled);
      }
      if (f.actionTimer >= f.actionDuration) {
        f.state = 'idle';
        f.activeMove = null;
        f.actionTargetId = null;
        f.onTopRope = false;
      }
      return;
    }

    if (input.reverse) {
      const attacker = this.fighters.find(
        (other) =>
          other.id !== f.id &&
          other.state === 'attacking' &&
          other.activeMove &&
          !other.impactFired &&
          other.actionTargetId === f.id &&
          other.actionTimer >= other.activeMove.reversalWindow[0] &&
          other.actionTimer <= other.activeMove.reversalWindow[1]
      );
      if (attacker) {
        this.executeReversal(f, attacker, audio);
        return;
      }
      f.animClip = 'block';
      return;
    }

    if (f.state === 'whipped') {
      f.actionTimer += dt;
      f.animClip = 'whip_run';
      if (f.actionTimer > 1.2) f.state = 'idle';
      return;
    }

    const mag = Math.hypot(input.moveX, input.moveZ);
    const target = this.getTarget(f);
    if (mag > 0.08) {
      const speedStat = 0.85 + (f.profile.stats.speed / 100) * 0.42;
      const sprinting = input.sprint && f.stamina > 8 && !f.onTopRope;
      const moveSpeed = (sprinting ? 4.9 : 2.75) * speedStat;
      if (sprinting) f.stamina = Math.max(0, f.stamina - 15 * dt);
      const mx = input.moveX / Math.max(1, mag);
      const mz = input.moveZ / Math.max(1, mag);
      if (!f.onTopRope) {
        f.vx = mx * moveSpeed;
        f.vz = mz * moveSpeed;
      }
      f.rotY = Math.atan2(mx, mz);
      f.animClip = f.heldWeaponId ? 'weapon_carry' : sprinting ? 'run' : 'walk';
    } else {
      f.animClip = f.heldWeaponId ? 'weapon_carry' : 'idle';
      if (target) f.rotY = Math.atan2(target.x - f.x, target.z - f.z);
    }

    if (input.contextAction && this.tryContextAction(f, target, arena, audio)) return;

    if (input.taunt) {
      f.state = 'taunt';
      f.animClip = 'taunt';
      f.actionTimer = 0;
      f.actionDuration = MOVES.taunt.duration;
      f.momentum = Math.min(100, f.momentum + MOVES.taunt.momentumGain);
      f.stamina = Math.min(100, f.stamina + 10);
      audio.playCrowdReaction(f.profile.alignment === 'heel' ? 'boo' : 'cheer');
      this.crowdExcitement = Math.min(1, this.crowdExcitement + 0.14);
      if (this.setup?.modeContext === 'training' && this.trainingGoalIndex === 2) this.advanceTrainingGoal();
      return;
    }

    if (input.pin && target) {
      const dist = Math.hypot(target.x - f.x, target.z - f.z);
      if (target.state === 'downed' && dist < 1.85 && target.inRing === f.inRing) {
        if (this.rules.pinfall && (f.inRing || this.rules.fallsCountAnywhere)) {
          this.startPinfall(f, target);
          return;
        }
        if (this.rules.submission) {
          this.startSubmission(f, target, audio);
          return;
        }
      } else if (dist < 1.8 && this.rules.submission && target.state !== 'downed') {
        this.startSubmission(f, target, audio);
        return;
      }
    }

    if (input.finisher && target && f.momentum >= 75) {
      // Check for 2v2 / 3v3 Double-Team Finisher when near own team partner!
      if (this.rules.tagTeamRules && f.momentum >= 85) {
        const partner = this.fighters.find((p) => p.team === f.team && p.id !== f.id && !p.eliminated);
        if (partner && Math.hypot(partner.x - f.x, partner.z - f.z) < 2.6 && Math.hypot(target.x - f.x, target.z - f.z) < 2.4) {
          f.momentum = Math.max(0, f.momentum - 85);
          this.startMove(f, target, MOVES.double_team_doomsday);
          this.showBanner(`DOUBLE-TEAM FINISHER! ${f.profile.name.toUpperCase()} & ${partner.profile.name.toUpperCase()}!`, 2.2);
          return;
        }
      }
      const isFin = f.momentum >= 100;
      const move = isFin
        ? resolveWrestlerFinisher(f.profile.finisherMove, f.profile.finisherName)
        : resolveWrestlerSignature(f.profile.signatureMove, f.profile.signatureName);
      if (Math.hypot(target.x - f.x, target.z - f.z) <= move.range + 0.45 && target.inRing === f.inRing) {
        f.momentum = isFin ? 0 : Math.max(25, f.momentum - 55);
        this.startMove(f, target, move);
        this.showBanner(isFin ? `FINISHER! ${move.name.toUpperCase()}!` : `SIGNATURE! ${move.name.toUpperCase()}!`, 2.0);
        return;
      }
    }

    if (input.strike || input.heavyStrike) {
      if (f.heldWeaponId) {
        const w = this.physics.weapons.find((wp) => wp.id === f.heldWeaponId);
        const wMove = w?.type === 'kendo_stick' ? MOVES.kendo_shot : w?.type === 'sledgehammer' ? MOVES.sledgehammer_smash : MOVES.chair_shot;
        this.startMove(f, target, wMove);
        return;
      }
      if (f.onTopRope) {
        this.startMove(f, target, MOVES.top_rope_elbow);
        return;
      }
      const nearCorner = target && this.physics.isNearCorner(target).near;
      let move: MoveDefinition;
      if (nearCorner && input.heavyStrike) move = MOVES.corner_splash;
      else if (input.sprint && mag > 0.3) move = f.profile.style === 'High-Flyer' ? MOVES.dropkick : MOVES.clothesline;
      else if (input.heavyStrike) move = f.profile.style === 'High-Flyer' ? MOVES.dropkick : f.comboStep % 2 === 0 ? MOVES.heavy_kick : MOVES.knee_strike;
      else {
        const combo = [MOVES.jab_punch, MOVES.forearm_elbow, MOVES.heavy_kick, MOVES.knee_strike];
        move = combo[f.comboStep % combo.length];
        f.comboStep = (f.comboStep + 1) % combo.length;
        f.comboResetTimer = 1.4;
      }
      this.startMove(f, target, move);
      return;
    }

    if (input.grapple && target) {
      const dist = Math.hypot(target.x - f.x, target.z - f.z);
      if (dist <= 2.0 && target.inRing === f.inRing) {
        const nearTable = this.physics.findStandingTableNear(target, 1.85);
        if (nearTable) {
          this.startMove(f, target, MOVES.table_slam);
          return;
        }
        const weightRatio = f.profile.weightLbs / Math.max(120, target.profile.weightLbs);
        let move: MoveDefinition;
        if (input.moveZ < -0.35) move = weightRatio >= 0.80 || target.hp < 55 ? MOVES.powerbomb : MOVES.tornado_ddt;
        else if (input.moveZ > 0.35) move = f.profile.style === 'Powerhouse' ? MOVES.chokeslam : MOVES.german_suplex;
        else if (Math.abs(input.moveX) > 0.35) move = f.profile.style === 'Technical' ? MOVES.vertical_suplex : MOVES.spinebuster;
        else {
          const pool =
            f.profile.style === 'Powerhouse'
              ? [MOVES.body_slam, MOVES.spinebuster, MOVES.chokeslam]
              : f.profile.style === 'Technical'
                ? [MOVES.vertical_suplex, MOVES.german_suplex, MOVES.snap_ddt]
                : [MOVES.snap_ddt, MOVES.neckbreaker, MOVES.tornado_ddt];
          move = pool[Math.floor(Math.random() * pool.length)];
        }
        if (move.minWeightRatio && weightRatio < move.minWeightRatio && target.hp > 65) move = MOVES.snap_ddt;
        this.startMove(f, target, move);
      }
    }
  }

  private tryContextAction(f: WrestlerFighter, target: WrestlerFighter | null, arena: ArenaSystem, audio: AudioSystem): boolean {
    if (f.heldWeaponId) {
      const w = this.physics.weapons.find((wp) => wp.id === f.heldWeaponId);
      if (w) {
        w.heldById = null;
        w.position.y = f.inRing ? RING_DECK_Y + 0.04 : 0.04;
      }
      f.heldWeaponId = null;
      return true;
    }

    const ladder = this.physics.findNearestWeapon(f, 1.35, 'ladder');
    if (ladder && ladder.setupStanding && f.inRing) {
      f.climbingLadderId = ladder.id;
      f.state = 'climbing';
      f.climbHeight = 0.25;
      f.x = ladder.position.x;
      f.z = ladder.position.z + 0.28;
      return true;
    }

    const nearW = this.physics.findNearestWeapon(f, 1.65);
    if (nearW) {
      if (nearW.type === 'chair' || nearW.type === 'kendo_stick' || nearW.type === 'sledgehammer') {
        nearW.heldById = f.id;
        f.heldWeaponId = nearW.id;
        void audio.playOneShot('ladder_hit', 'sfx', 0.6);
        this.showBanner(`${f.profile.name.toUpperCase()} GRABS ${nearW.type.replace('_', ' ').toUpperCase()}!`, 1.4);
        return true;
      } else if (nearW.type === 'ladder' && !nearW.setupStanding) {
        nearW.setupStanding = true;
        nearW.inRing = f.inRing;
        if (f.inRing) {
          nearW.position.x = 0;
          nearW.position.z = 0;
          nearW.position.y = RING_DECK_Y;
        }
        void audio.playOneShot('ladder_hit', 'sfx', 0.8);
        return true;
      }
    }

    if (this.rules.cageEscape && f.inRing && this.physics.isNearRingEdge(f)) {
      f.climbingCage = true;
      f.state = 'climbing';
      f.climbHeight = 0.25;
      return true;
    }

    const corner = this.physics.isNearCorner(f);
    if (corner.near && !f.onTopRope && f.inRing) {
      f.onTopRope = true;
      f.x = corner.cornerX;
      f.z = corner.cornerZ;
      f.y = RING_DECK_Y + 1.38;
      this.showBanner(`${f.profile.name.toUpperCase()} TO THE TOP ROPE!`, 1.4);
      return true;
    }

    if (target && target.inRing === f.inRing && target.state === 'idle' && Math.hypot(target.x - f.x, target.z - f.z) < 1.7) {
      this.startMove(f, target, MOVES.irish_whip);
      return true;
    }

    if (f.inRing && this.physics.isNearRingEdge(f) && target && target.inRing && Math.hypot(target.x - f.x, target.z - f.z) < 3.2 && f.profile.style === 'High-Flyer') {
      this.startMove(f, target, MOVES.springboard_cutter);
      return true;
    }

    if (!this.rules.cageEscape && this.physics.isNearRingEdge(f)) {
      f.inRing = !f.inRing;
      if (f.inRing) {
        f.x = Math.max(-RING_HALF + 0.65, Math.min(RING_HALF - 0.65, f.x));
        f.z = Math.max(-RING_HALF + 0.65, Math.min(RING_HALF - 0.65, f.z));
        f.y = RING_DECK_Y;
      } else {
        const pushOut = RING_HALF + 0.95;
        if (Math.abs(f.x) > Math.abs(f.z)) f.x = Math.sign(f.x || 1) * pushOut;
        else f.z = Math.sign(f.z || 1) * pushOut;
        f.y = 0;
      }
      arena.triggerRopeBounce();
      void audio.playOneShot('rope_bounce', 'sfx', 0.65);
      return true;
    }

    return false;
  }

  private startMove(attacker: WrestlerFighter, target: WrestlerFighter | null, move: MoveDefinition): void {
    attacker.state = 'attacking';
    attacker.activeMove = move;
    attacker.actionTargetId = target?.id ?? null;
    attacker.actionTimer = 0;
    attacker.actionDuration = move.duration;
    attacker.impactFired = false;
    attacker.animClip = move.animKey as AnimClipName;
    attacker.stamina = Math.max(0, attacker.stamina - move.staminaCost);

    if (target) {
      attacker.rotY = Math.atan2(target.x - attacker.x, target.z - attacker.z);
      const isHoldMove =
        move.category === 'grapple' ||
        move.category === 'slam' ||
        move.category === 'signature' ||
        move.category === 'finisher' ||
        move.category === 'double_team';
      if (isHoldMove && Math.hypot(target.x - attacker.x, target.z - attacker.z) <= move.range + 0.55) {
        target.vx = 0;
        target.vz = 0;
        target.x = attacker.x + Math.sin(attacker.rotY) * 0.95;
        target.z = attacker.z + Math.cos(attacker.rotY) * 0.95;
        target.rotY = attacker.rotY + Math.PI;
      }
    }
  }

  private resolveMoveImpact(
    attacker: WrestlerFighter,
    move: MoveDefinition,
    arena: ArenaSystem,
    audio: AudioSystem,
    slowMoEnabled: boolean
  ): void {
    const target = this.fighters.find((f) => f.id === attacker.actionTargetId && !f.eliminated && f.legal);
    if (!target || target.inRing !== attacker.inRing) return;

    const dist = Math.hypot(target.x - attacker.x, target.z - attacker.z);
    if (dist > move.range + 0.65) return;

    if (target.climbingLadderId || target.climbingCage) {
      target.climbingLadderId = null;
      target.climbingCage = false;
      target.climbHeight = 0;
      target.y = RING_DECK_Y;
    }

    const powerMul = 0.8 + (attacker.profile.stats.power / 100) * 0.45;
    const toughMul = 1.15 - (target.profile.stats.toughness / 100) * 0.3;
    const isBlocking = target.animClip === 'block' && move.category === 'strike';
    const dmg = Math.round(move.damage * powerMul * toughMul * (isBlocking ? 0.32 : 1.0));

    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlash = 1.0;
    attacker.momentum = Math.min(100, attacker.momentum + move.momentumGain);
    target.momentum = Math.min(100, target.momentum + Math.round(move.momentumGain * 0.35));

    // Hit-stop freeze frame & Slow-Mo Finisher Instant Replay!
    if (move.category === 'finisher' || move.category === 'double_team') {
      this.hitStopTimer = 0.08;
      if (slowMoEnabled) {
        this.slowMoTimer = 1.35;
        this.slowMoFocusPos.set(target.x, target.y + 1.0, target.z);
      }
    } else if (move.hitStopMs) {
      this.hitStopTimer = move.hitStopMs / 1000;
    } else if (move.damage >= 18) {
      this.hitStopTimer = 0.05;
    }

    // Kendo Stick bamboo splinter particle VFX!
    if (move.id === 'kendo_shot') {
      arena.triggerSplinterBurst(target.x, target.y + 1.15, target.z);
    }

    const pan = Math.max(-0.8, Math.min(0.8, target.x / 5));
    void audio.playOneShot(move.sfx, 'sfx', move.category === 'finisher' ? 1.0 : 0.88, pan, 0.06);
    this.crowdExcitement = Math.min(1, this.crowdExcitement + move.crowdPop * 0.45);

    if (move.category === 'finisher' || move.category === 'double_team') {
      this.bigMoves++;
      this.callbacks.onCameraShake(0.72);
      audio.playCommentary('comm_finisher');
      audio.playCrowdReaction('cheer');
    } else if (move.damage >= 16) {
      this.bigMoves++;
      this.callbacks.onCameraShake(0.35);
      if (move.category === 'weapon') audio.playCommentary('comm_weapon');
      else if (Math.random() < 0.45) audio.playCommentary('comm_big_move');
    } else {
      this.callbacks.onCameraShake(0.12);
    }

    if (this.setup?.modeContext === 'training') {
      if (this.trainingGoalIndex === 0 && move.category === 'strike') {
        this.trainingProgress++;
        if (this.trainingProgress >= 2) this.advanceTrainingGoal();
      } else if (this.trainingGoalIndex === 1 && (move.category === 'grapple' || move.category === 'slam')) {
        this.advanceTrainingGoal();
      }
    }

    if (move.category === 'irish_whip') {
      const dirX = Math.sin(attacker.rotY);
      const dirZ = Math.cos(attacker.rotY);
      target.state = 'whipped';
      target.actionTimer = 0;
      target.vx = dirX * 8.2;
      target.vz = dirZ * 8.2;
      return;
    }

    if (move.category === 'weapon' && attacker.heldWeaponId) {
      const w = this.physics.weapons.find((wp) => wp.id === attacker.heldWeaponId);
      if (w) {
        w.durability--;
        if (w.durability <= 0) {
          w.broken = true;
          w.heldById = null;
          attacker.heldWeaponId = null;
        }
      }
      if (this.rules.disqualification) {
        // Sledgehammer is instant DQ; chair/kendo gives 1 referee warning first
        attacker.dqWarnings += move.id === 'sledgehammer_smash' ? 2 : 1;
        if (attacker.dqWarnings >= 2) {
          this.handleEliminationOrWin(attacker, target, 'Disqualification (Illegal Weapon)', arena, audio);
          return;
        } else {
          this.showBanner('REFEREE WARNING! WEAPON USE RISKS DISQUALIFICATION!', 2.0);
        }
      }
    }

    const nearTable = this.physics.findStandingTableNear(target, 1.9);
    if (nearTable && (move.id === 'table_slam' || move.category === 'finisher' || move.category === 'slam')) {
      nearTable.broken = true;
      nearTable.setupStanding = false;
      arena.triggerSplinterBurst(nearTable.position.x, nearTable.position.y + 0.7, nearTable.position.z);
      this.hitStopTimer = 0.08;
      void audio.playOneShot('table_break', 'sfx', 1.0);
      this.callbacks.onCameraShake(0.68);
      this.showBanner(`${target.profile.name.toUpperCase()} SMASHED THROUGH THE TABLE!`, 2.4);
      if (this.rules.tableBreakWin) {
        this.concludeMatch(attacker.team, `${attacker.profile.name} Put ${target.profile.name} Through a Table!`, arena, audio, [attacker]);
        return;
      }
    }

    if (move.category === 'submission') {
      this.startSubmission(attacker, target, audio);
      return;
    }

    if (this.rules.overTopRopeElimination && target.hp <= 42 && move.knockdown && this.physics.isNearRingEdge(target)) {
      this.showBanner(`${target.profile.name.toUpperCase()} ELIMINATED OVER THE TOP ROPE!`, 2.4);
      audio.playCrowdReaction('cheer');
      this.handleEliminationOrWin(target, attacker, 'Over-the-Top-Rope Elimination', arena, audio);
      return;
    }

    const pushDirX = Math.sin(attacker.rotY);
    const pushDirZ = Math.cos(attacker.rotY);
    if (move.knockdown || target.hp <= 0) {
      target.state = 'downed';
      target.animClip = move.victimAnimKey as AnimClipName;
      target.downTimer = Math.max(1.8, 4.4 - (target.hp / target.maxHp) * 2.2);
      target.vx = pushDirX * 3.4;
      target.vz = pushDirZ * 3.4;
      if (this.rules.lastManStandingCount && target.hp <= 22 && !this.lmsState) {
        this.lmsState = { victimId: target.id, timer: 0, count: 0 };
        this.showBanner('LAST MAN STANDING — REFEREE COUNT BEGINS!', 2.0);
      }
    } else if (!isBlocking) {
      target.state = 'stunned';
      target.animClip = 'hit_stagger';
      target.actionTimer = 0;
      target.actionDuration = 0.34;
      target.vx = pushDirX * 1.4;
      target.vz = pushDirZ * 1.4;
    }
  }

  private executeReversal(defender: WrestlerFighter, attacker: WrestlerFighter, audio: AudioSystem): void {
    this.reversals++;
    this.hitStopTimer = 0.04;
    attacker.state = 'stunned';
    attacker.activeMove = null;
    attacker.actionTimer = 0;
    attacker.actionDuration = 0.85;
    attacker.animClip = 'hit_stagger';
    attacker.hp = Math.max(1, attacker.hp - 5);

    defender.state = 'taunt';
    defender.animClip = 'reversal';
    defender.actionTimer = 0;
    defender.actionDuration = 0.42;
    defender.momentum = Math.min(100, defender.momentum + 15);

    void audio.playOneShot('reversal_whoosh', 'sfx', 0.95);
    audio.playCommentary('comm_reversal');
    audio.playCrowdReaction('cheer');
    this.showBanner(`REVERSAL BY ${defender.profile.name.toUpperCase()}!`, 1.4);
    if (this.setup?.modeContext === 'training' && this.trainingGoalIndex === 2) this.advanceTrainingGoal();
  }

  private startPinfall(pinner: WrestlerFighter, pinned: WrestlerFighter): void {
    if (this.pinState) return;
    pinner.state = 'pinning';
    pinner.animClip = 'pin_cover';
    pinner.x = pinned.x + 0.25;
    pinner.z = pinned.z + 0.25;
    pinned.state = 'pinned';
    pinned.animClip = 'pin_pinned';

    this.pinState = {
      pinnerId: pinner.id,
      pinnedId: pinned.id,
      timer: 0,
      count: 0,
      kickoutMeter: 0,
      partnerSaveAttempted: false,
    };
    this.showBanner(`${pinner.profile.name.toUpperCase()} GOES FOR THE COVER!`, 1.4);
  }

  private updatePinfall(dt: number, p1: InputState, p2: InputState | null, arena: ArenaSystem, audio: AudioSystem): void {
    if (!this.pinState) {
      this.nearFallZoomActive = false;
      return;
    }
    const pinner = this.fighters.find((f) => f.id === this.pinState!.pinnerId);
    const pinned = this.fighters.find((f) => f.id === this.pinState!.pinnedId);
    if (!pinner || !pinned) {
      this.pinState = null;
      this.nearFallZoomActive = false;
      return;
    }

    this.pinState.timer += dt;
    // Dramatic 2.9 Near-Fall camera zoom-in between count 2 and count 3!
    this.nearFallZoomActive = this.pinState.count >= 2;

    // 2v2 / 3v3 Tag Team AI Partner Pin Break-Up Save!
    if (this.rules.tagTeamRules && this.pinState.count === 2 && !this.pinState.partnerSaveAttempted && pinned.hp > 12) {
      this.pinState.partnerSaveAttempted = true;
      const saver = this.fighters.find(
        (f) => f.team === pinned.team && f.id !== pinned.id && !f.eliminated && f.pinBreakupCooldown <= 0
      );
      if (saver && Math.random() < 0.42) {
        saver.pinBreakupCooldown = 25;
        this.pinState = null;
        this.nearFallZoomActive = false;
        pinner.state = 'stunned';
        pinner.actionTimer = 0;
        pinner.actionDuration = 0.8;
        pinned.state = 'getup';
        pinned.actionTimer = 0;
        pinned.actionDuration = 0.6;
        pinned.hp = Math.max(pinned.hp, 14);
        this.nearFalls++;
        audio.playCrowdReaction('nearfall');
        this.showBanner(`TAG PARTNER SAVE! ${saver.profile.name.toUpperCase()} BREAKS UP THE PIN AT 2.9!`, 2.2);
        return;
      }
    }

    const pinnedInput = pinned.control === 'player1' ? p1 : pinned.control === 'player2' ? p2 : null;
    const hpBoost = 12 + (pinned.hp / pinned.maxHp) * 58;
    if (pinnedInput && (pinnedInput.strike || pinnedInput.reverse || pinnedInput.grapple || pinnedInput.pin)) {
      this.pinState.kickoutMeter += hpBoost * 1.15 * dt * 2.4;
    } else if (pinned.control === 'ai') {
      const aiRate = pinned.hp > 28 ? 55 : pinned.hp > 14 ? 26 : 8;
      this.pinState.kickoutMeter += aiRate * dt;
    }

    if (this.pinState.kickoutMeter >= 100) {
      const wasNearFall = this.pinState.count >= 2;
      this.pinState = null;
      this.nearFallZoomActive = false;
      pinner.state = 'stunned';
      pinner.actionTimer = 0;
      pinner.actionDuration = 0.7;
      pinner.animClip = 'hit_stagger';
      pinned.state = 'getup';
      pinned.actionTimer = 0;
      pinned.actionDuration = 0.6;
      pinned.animClip = 'kickout';
      pinned.hp = Math.max(pinned.hp, 10);

      if (wasNearFall) {
        this.nearFalls++;
        audio.playCrowdReaction('nearfall');
        audio.playCommentary('comm_nearfall');
        this.crowdExcitement = Math.min(1, this.crowdExcitement + 0.38);
        this.showBanner(`2.9 NEAR-FALL KICKOUT! ${pinned.profile.name.toUpperCase()} SURVIVES!`, 2.0);
      } else {
        this.showBanner(`${pinned.profile.name.toUpperCase()} KICKS OUT!`, 1.4);
      }
      return;
    }

    const nextCount = Math.floor(this.pinState.timer / 1.05);
    if (nextCount > this.pinState.count && nextCount <= 3) {
      this.pinState.count = nextCount;
      audio.playRefereeCount(nextCount as 1 | 2 | 3);
      this.showBanner(`COUNT: ${nextCount}!`, 0.9);
      if (nextCount === 3) {
        this.pinState = null;
        this.nearFallZoomActive = false;
        if (this.setup?.modeContext === 'training' && this.trainingGoalIndex === 3) this.advanceTrainingGoal();
        this.handleFallScored(pinner, pinned, 'Pinfall (1-2-3)', arena, audio);
      }
    }
  }

  private startSubmission(attacker: WrestlerFighter, victim: WrestlerFighter, audio: AudioSystem): void {
    if (this.subState) return;
    attacker.state = 'submission_apply';
    attacker.animClip = 'submission_apply';
    victim.state = 'submission_trapped';
    victim.animClip = 'submission_trapped';
    this.subState = { attackerId: attacker.id, victimId: victim.id, progress: 45, timer: 0 };
    audio.playCrowdReaction('nearfall');
    this.showBanner(`SUBMISSION LOCKED IN ON ${victim.profile.name.toUpperCase()}!`, 2.0);
  }

  private updateSubmission(dt: number, p1: InputState, p2: InputState | null, arena: ArenaSystem, audio: AudioSystem): void {
    if (!this.subState) return;
    const att = this.fighters.find((f) => f.id === this.subState!.attackerId);
    const vic = this.fighters.find((f) => f.id === this.subState!.victimId);
    if (!att || !vic) {
      this.subState = null;
      return;
    }

    this.subState.timer += dt;
    vic.hp = Math.max(0, vic.hp - 4.5 * dt);

    const attRate = 14 + (att.profile.stats.technical / 100) * 14 + (1 - vic.hp / vic.maxHp) * 18;
    const vicInput = vic.control === 'player1' ? p1 : vic.control === 'player2' ? p2 : null;
    let escapeRate = vic.control === 'ai' ? (vic.hp > 32 ? 28 : 12) : 6;
    if (vicInput && (vicInput.strike || vicInput.reverse || vicInput.grapple)) escapeRate += 40;

    this.subState.progress += (attRate - escapeRate) * dt;
    if (this.subState.progress <= 0 || this.subState.timer > 6.5) {
      this.subState = null;
      att.state = 'idle';
      vic.state = 'getup';
      vic.actionTimer = 0;
      vic.actionDuration = 0.65;
      this.showBanner(`${vic.profile.name.toUpperCase()} BREAKS FREE!`, 1.5);
    } else if (this.subState.progress >= 100) {
      this.subState = null;
      this.handleFallScored(att, vic, 'Submission Tap-Out', arena, audio);
    }
  }

  private updateLastManStanding(dt: number, arena: ArenaSystem, audio: AudioSystem): void {
    if (!this.lmsState) return;
    const vic = this.fighters.find((f) => f.id === this.lmsState!.victimId);
    if (!vic || vic.state !== 'downed') {
      this.lmsState = null;
      return;
    }
    this.lmsState.timer += dt;
    const next = Math.floor(this.lmsState.timer / 1.0);
    if (next > this.lmsState.count) {
      this.lmsState.count = next;
      if (next <= 3) audio.playRefereeCount(next as 1 | 2 | 3);
      else void audio.playOneShot('mat_thud', 'sfx', 0.75);
      this.showBanner(`LAST MAN STANDING COUNT: ${next} / 10`, 0.9);
      if (next >= 10) {
        this.lmsState = null;
        const winner = this.fighters.find((f) => f.team !== vic.team && !f.eliminated);
        if (winner) this.concludeMatch(winner.team, 'Last Man Standing (10-Count KO)', arena, audio, [winner]);
      }
    }
  }

  private handleFallScored(winner: WrestlerFighter, loser: WrestlerFighter, method: string, arena: ArenaSystem, audio: AudioSystem): void {
    if (this.rules.ironManDurationSec > 0) {
      this.ironManScores[winner.team] = (this.ironManScores[winner.team] ?? 0) + 1;
      void audio.playOneShot('bell_ring', 'sfx', 0.8);
      audio.playCrowdReaction('cheer');
      this.showBanner(`FALL SCORED! ${winner.profile.name.toUpperCase()} (${this.ironManScores[0]} - ${this.ironManScores[1]})`, 2.4);
      winner.state = 'idle';
      loser.state = 'getup';
      loser.actionTimer = 0;
      loser.actionDuration = 0.8;
      loser.hp = Math.round(loser.maxHp * 0.65);
      loser.stamina = 80;
      return;
    }
    this.handleEliminationOrWin(loser, winner, method, arena, audio);
  }

  private handleEliminationOrWin(
    eliminatedFighter: WrestlerFighter,
    victor: WrestlerFighter | null,
    method: string,
    arena: ArenaSystem,
    audio: AudioSystem
  ): void {
    if (this.rules.eliminationMode) {
      eliminatedFighter.eliminated = true;
      eliminatedFighter.character.root.visible = false;
      const remainingTeams = new Set(this.fighters.filter((f) => !f.eliminated).map((f) => f.team));
      if (remainingTeams.size > 1 || this.rumbleQueue.length > 0) {
        void audio.playOneShot('bell_ring', 'sfx', 0.7);
        this.showBanner(`${eliminatedFighter.profile.name.toUpperCase()} HAS BEEN ELIMINATED!`, 2.2);
        if (victor) victor.state = 'idle';
        return;
      }
      const survivors = this.fighters.filter((f) => !f.eliminated);
      if (survivors.length > 0) this.concludeMatch(survivors[0].team, method, arena, audio, survivors);
      return;
    }
    const winningTeam = victor ? victor.team : this.fighters.find((f) => f.team !== eliminatedFighter.team)?.team ?? 0;
    this.concludeMatch(winningTeam, method, arena, audio, victor ? [victor] : undefined);
  }

  private concludeMatch(
    winnerTeam: number,
    method: string,
    arena: ArenaSystem,
    audio: AudioSystem,
    explicitWinners?: WrestlerFighter[]
  ): void {
    if (this.ended) return;
    this.ended = true;
    this.active = false;
    this.slowMoTimer = 0;
    this.nearFallZoomActive = false;

    const winners = explicitWinners ?? this.fighters.filter((f) => f.team === winnerTeam && !f.eliminated);
    winners.forEach((w) => {
      w.state = 'victory';
      w.animClip = 'victory';
    });

    // Championship Confetti & Pyro Celebration!
    arena.triggerVictoryConfetti();
    if (winners[0]) arena.triggerPyro(winners[0].profile.pyroType, -RING_HALF - 0.6);

    void audio.playOneShot('bell_ring', 'sfx', 1.0);
    audio.playAnnouncer('announcer_winner');
    audio.playCrowdReaction('cheer');
    if (winners[0]) void audio.playMusic(winners[0].profile.themeTrack, true, 0.85);

    const rawRating = Math.min(5.0, Math.max(2.0, 2.5 + this.bigMoves * 0.25 + this.nearFalls * 0.45 + this.reversals * 0.2));
    const matchRating = Math.round(rawRating * 2) / 2;
    const titleName = this.rules.championshipTitle;

    const quotePool = [
      `"Tonight, the Iron Crown belongs to ${winners[0]?.profile.name ?? 'the victor'}! Nobody in this locker room can stop this momentum!"`,
      `"Every drop of sweat in training led to this moment in front of the Iron Crown Universe!"`,
      `"They brought everything they had, but when the spotlight burned brightest, I stood tall with the gold!"`,
    ];

    this.callbacks.onMatchEnd({
      winnerIds: winners.map((w) => w.profile.id),
      winnerNames: winners.map((w) => w.profile.name),
      winnerTeam,
      method,
      durationSec: Math.round(this.elapsedSec),
      matchRating,
      bigMoves: this.bigMoves,
      reversals: this.reversals,
      nearFalls: this.nearFalls,
      titleChanged: Boolean(titleName),
      championshipTitle: titleName,
      newChampionName: titleName ? winners.map((w) => w.profile.name).join(' & ') : undefined,
      canCashInIronCase: Boolean(titleName && this.setup?.modeContext !== 'iron_case_cashin'),
      ironManScores: this.rules.ironManDurationSec > 0 || this.ironManScores[0] + this.ironManScores[1] > 0 ? { ...this.ironManScores } : undefined,
      postMatchQuote: quotePool[Math.floor(Math.random() * quotePool.length)],
    });
  }

  private tryTagPartner(legalFighter: WrestlerFighter, audio: AudioSystem): void {
    const partners = this.fighters.filter((f) => f.team === legalFighter.team && f.id !== legalFighter.id && !f.eliminated);
    if (partners.length === 0) return;
    // Pick nearest fresh partner in corner (supports both 2v2 and 3v3 Six-Person Tag!)
    const partner = partners.sort((a, b) => b.hp - a.hp)[0];
    if (Math.hypot(partner.x - legalFighter.x, partner.z - legalFighter.z) > 3.2) return;

    const isHotTag = legalFighter.hp < 45;
    legalFighter.legal = false;
    partner.legal = true;

    // Transfer player1 control to newly legal partner on team 0 so player always controls their legal teammate!
    if (legalFighter.control === 'player1') {
      legalFighter.control = 'ai';
      partner.control = 'player1';
    }

    const lx = legalFighter.x;
    const lz = legalFighter.z;
    legalFighter.x = partner.x;
    legalFighter.z = partner.z;
    partner.x = lx;
    partner.z = lz;
    partner.stamina = 100;
    if (isHotTag) partner.momentum = Math.min(100, partner.momentum + 30);

    if (this.rules.mixedGenderTag) {
      const oppLegal = this.fighters.find((f) => f.team !== legalFighter.team && f.legal && !f.eliminated);
      const oppPartner = this.fighters.find(
        (f) => f.team !== legalFighter.team && !f.legal && !f.eliminated && f.profile.gender === partner.profile.gender
      );
      if (oppLegal && oppPartner && oppLegal.profile.gender !== partner.profile.gender) {
        oppLegal.legal = false;
        oppPartner.legal = true;
        const ox = oppLegal.x;
        const oz = oppLegal.z;
        oppLegal.x = oppPartner.x;
        oppLegal.z = oppPartner.z;
        oppPartner.x = ox;
        oppPartner.z = oz;
      }
    }

    audio.playCrowdReaction('cheer');
    this.showBanner(isHotTag ? `HOT TAG! ${partner.profile.name.toUpperCase()} CHARGES IN!` : `TAG MADE! ${partner.profile.name.toUpperCase()} IS LEGAL!`, 1.9);
  }

  private updateCornerPartner(f: WrestlerFighter, dt: number): void {
    const sign = f.team === 0 ? -1 : 1;
    const offset = Math.max(0, f.cornerSlotIndex - 1) * 0.85;
    const tx = sign * (RING_HALF - 0.36);
    const tz = sign * (RING_HALF - 0.36 - offset);
    f.x += (tx - f.x) * Math.min(1, dt * 4);
    f.z += (tz - f.z) * Math.min(1, dt * 4);
    f.y = RING_DECK_Y;
    f.rotY = Math.atan2(-f.x, -f.z);
    f.hp = Math.min(f.maxHp, f.hp + 2.2 * dt);
    f.stamina = Math.min(100, f.stamina + 14 * dt);
    f.character.root.position.set(f.x, f.y, f.z);
    f.character.root.rotation.y = f.rotY;
  }

  public updateRefereeVictory(elapsed: number, anim: AnimationSystem): void {
    if (!this.refereeChar) return;
    const winner = this.fighters.find((f) => f.state === 'victory') ?? this.fighters[0];
    if (winner) {
      this.refereeChar.root.position.set(winner.x - 0.85, winner.y, winner.z);
      this.refereeChar.root.rotation.y = Math.atan2(winner.x - this.refereeChar.root.position.x, winner.z - this.refereeChar.root.position.z);
      anim.applyPose(this.refereeChar, 'ref_raise_hand', elapsed, 0.5, 0.2, false);
    }
  }

  private updateReferee(dt: number, elapsed: number, anim: AnimationSystem): void {
    if (!this.refereeChar) return;
    let targetX = 0;
    let targetZ = -2.35;
    let clip: AnimClipName = 'idle';
    let speed = 2.6;

    if (this.pinState) {
      const pinned = this.fighters.find((f) => f.id === this.pinState!.pinnedId);
      if (pinned) {
        targetX = pinned.x - 0.9;
        targetZ = pinned.z - 0.4;
        speed = 6.2; // Sliding fast sprint into position!
        clip = Math.hypot(targetX - this.refX, targetZ - this.refZ) > 0.35 ? 'ref_slide_count' : 'ref_count';
      }
    } else {
      const legals = this.fighters.filter((f) => !f.eliminated && f.legal);
      if (legals.length >= 2) {
        const cx = (legals[0].x + legals[1].x) * 0.5;
        const cz = (legals[0].z + legals[1].z) * 0.5;
        targetX = Math.max(-RING_HALF + 0.6, Math.min(RING_HALF - 0.6, cx - 1.6));
        targetZ = Math.max(-RING_HALF + 0.6, Math.min(RING_HALF - 0.6, cz - 1.6));
      }
    }

    const dx = targetX - this.refX;
    const dz = targetZ - this.refZ;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.22 && clip !== 'ref_count') {
      this.refX += (dx / dist) * Math.min(dist, speed * dt);
      this.refZ += (dz / dist) * Math.min(dist, speed * dt);
      this.refRotY = Math.atan2(dx, dz);
      if (clip === 'idle') clip = 'walk';
    } else {
      const focus = this.fighters.find((f) => !f.eliminated && f.legal);
      if (focus) this.refRotY = Math.atan2(focus.x - this.refX, focus.z - this.refZ);
    }

    this.refereeChar.root.position.set(this.refX, RING_DECK_Y, this.refZ);
    this.refereeChar.root.rotation.y = this.refRotY;
    anim.applyPose(this.refereeChar, clip, elapsed, (elapsed * 1.1) % 1, 0.24, false);
  }

  private async spawnRumbleEntrant(profile: WrestlerProfile, arena: ArenaSystem, audio: AudioSystem): Promise<void> {
    if (!this.rumbleSpawnHandler) return;
    try {
      const char = await this.rumbleSpawnHandler(profile);
      const maxHp = Math.round(90 + profile.stats.toughness * 0.35);
      const idx = this.fighters.length;
      const sx = (Math.random() - 0.5) * 2.2;
      const sz = -RING_HALF + 0.7;
      char.root.position.set(sx, RING_DECK_Y, sz);
      this.fighters.push({
        id: `${profile.id}_${idx}`,
        profile,
        character: char,
        team: idx,
        control: 'ai',
        legal: true,
        eliminated: false,
        x: sx,
        y: RING_DECK_Y,
        z: sz,
        vx: 0,
        vz: 1.5,
        rotY: 0,
        inRing: true,
        onTopRope: false,
        climbingLadderId: null,
        climbingCage: false,
        climbHeight: 0,
        hp: maxHp,
        maxHp,
        stamina: 100,
        momentum: 30,
        state: 'idle',
        animClip: 'run',
        activeMove: null,
        actionTargetId: null,
        actionTimer: 0,
        actionDuration: 0,
        impactFired: false,
        hitFlash: 0,
        downTimer: 0,
        comboStep: 0,
        comboResetTimer: 0,
        heldWeaponId: null,
        targetId: null,
        beltProgress: 0,
        ringOutTimer: 0,
        dqWarnings: 0,
        cornerSlotIndex: 0,
        pinBreakupCooldown: 0,
      });
      arena.triggerPyro(profile.pyroType, -RING_HALF - 1.2);
      void audio.playOneShot('bell_ring', 'sfx', 0.85);
      audio.playCrowdReaction('cheer');
      this.showBanner(`ROYAL CROWN RUMBLE ENTRANT #${idx + 1}: ${profile.name.toUpperCase()}!`, 2.6);
    } catch {
      // ignore
    }
  }

  private ensureTarget(f: WrestlerFighter, cycle: boolean): void {
    const valid = this.fighters.filter((o) => o.id !== f.id && !o.eliminated && o.legal && o.team !== f.team);
    if (valid.length === 0) {
      f.targetId = null;
      return;
    }
    if (!f.targetId || !valid.some((v) => v.id === f.targetId)) {
      f.targetId = valid[0].id;
    } else if (cycle && !this.rules.tagTeamRules && valid.length > 1) {
      const idx = valid.findIndex((v) => v.id === f.targetId);
      f.targetId = valid[(idx + 1) % valid.length].id;
    }
  }

  private getTarget(f: WrestlerFighter): WrestlerFighter | null {
    return this.fighters.find((o) => o.id === f.targetId && !o.eliminated && o.legal) ?? null;
  }

  private advanceTrainingGoal(): void {
    this.trainingProgress = 0;
    this.trainingGoalIndex++;
    if (this.trainingGoalIndex >= this.trainingGoals.length) {
      this.showBanner('TRAINING ACADEMY COMPLETE! YOU ARE RING-READY!', 3.0);
    } else {
      this.showBanner(`OBJECTIVE COMPLETE! NEXT: ${this.trainingGoals[this.trainingGoalIndex]}`, 2.4);
    }
  }

  public getCameraFocusCenter(): THREE.Vector3 {
    if (this.slowMoTimer > 0) return this.slowMoFocusPos.clone();
    if (this.pinState) {
      const pinned = this.fighters.find((f) => f.id === this.pinState!.pinnedId);
      if (pinned) return new THREE.Vector3(pinned.x, pinned.y + 0.55, pinned.z);
    }
    const active = this.fighters.filter((f) => !f.eliminated && f.legal);
    if (active.length === 0) return new THREE.Vector3(0, RING_DECK_Y + 1.0, 0);
    const sum = new THREE.Vector3();
    for (const f of active) {
      sum.x += f.x;
      sum.y += f.y + 1.05;
      sum.z += f.z;
    }
    return sum.divideScalar(active.length);
  }

  public buildHudSnapshot(): CombatHudSnapshot {
    const p1 = this.fighters.find((f) => f.control === 'player1');
    let reversalPrompt = false;
    let contextHint = '';

    if (p1 && !p1.eliminated) {
      const incoming = this.fighters.find(
        (o) =>
          o.id !== p1.id &&
          o.state === 'attacking' &&
          o.activeMove &&
          !o.impactFired &&
          o.actionTargetId === p1.id &&
          o.actionTimer >= o.activeMove.reversalWindow[0] &&
          o.actionTimer <= o.activeMove.reversalWindow[1]
      );
      reversalPrompt = Boolean(incoming);

      if (p1.heldWeaponId) contextHint = 'DROP WEAPON (E) / SWING (STRIKE)';
      else if (p1.climbingLadderId) contextHint = 'CLIMB UP TO GRAB CHAMPIONSHIP BELT';
      else if (p1.climbingCage) contextHint = 'CLIMB UP TO ESCAPE STEEL CAGE';
      else if (p1.onTopRope) contextHint = 'STRIKE TO HIT TOP-ROPE DIVING MOVE!';
      else if (this.physics.findNearestWeapon(p1, 1.45, 'ladder')?.setupStanding) contextHint = 'CLIMB LADDER (ACT)';
      else if (this.physics.findNearestWeapon(p1, 1.65)) contextHint = 'PICK UP WEAPON (ACT)';
      else if (this.rules.cageEscape && this.physics.isNearRingEdge(p1)) contextHint = 'CLIMB STEEL CAGE (ACT)';
      else if (this.physics.isNearCorner(p1).near) contextHint = 'CLIMB TOP ROPE (ACT)';
      else if (this.physics.isNearRingEdge(p1)) contextHint = p1.inRing ? 'EXIT RING (ACT)' : 'ENTER RING (ACT)';
      else if (this.rules.tagTeamRules) contextHint = 'MOVE TO CORNER + TAG (TAG/TGT) OR DOUBLE-TEAM FINISHER';
    }

    const pin = this.pinState
      ? (() => {
          const pinner = this.fighters.find((f) => f.id === this.pinState!.pinnerId);
          const pinned = this.fighters.find((f) => f.id === this.pinState!.pinnedId);
          return {
            active: true,
            pinnerName: pinner?.profile.name ?? '',
            pinnedName: pinned?.profile.name ?? '',
            pinnedId: this.pinState!.pinnedId,
            count: this.pinState!.count,
            kickoutMeter: Math.min(100, Math.round(this.pinState!.kickoutMeter)),
            isPlayerPinned: pinned?.control === 'player1',
          };
        })()
      : null;

    const sub = this.subState
      ? (() => {
          const att = this.fighters.find((f) => f.id === this.subState!.attackerId);
          const vic = this.fighters.find((f) => f.id === this.subState!.victimId);
          return {
            active: true,
            attackerName: att?.profile.name ?? '',
            victimName: vic?.profile.name ?? '',
            victimId: this.subState!.victimId,
            progress: Math.max(0, Math.min(100, Math.round(this.subState!.progress))),
            isPlayerVictim: vic?.control === 'player1',
          };
        })()
      : null;

    const lms = this.lmsState
      ? { active: true, victimName: this.fighters.find((f) => f.id === this.lmsState!.victimId)?.profile.name ?? '', count: this.lmsState.count }
      : null;

    return {
      matchName: this.matchName,
      eventTitle: this.setup?.eventTitle || '',
      elapsedSec: this.elapsedSec,
      ironManRemainingSec: this.rules.ironManDurationSec > 0 ? Math.max(0, this.rules.ironManDurationSec - this.elapsedSec) : 0,
      ironManScores: { ...this.ironManScores },
      slowMoReplayActive: this.slowMoTimer > 0,
      nearFallZoomActive: this.nearFallZoomActive,
      fighters: this.fighters.map((f) => ({
        id: f.id,
        name: f.profile.name,
        nickname: f.profile.nickname,
        team: f.team,
        control: f.control,
        hp: Math.round(f.hp),
        maxHp: f.maxHp,
        stamina: Math.round(f.stamina),
        momentum: Math.round(f.momentum),
        legal: f.legal,
        eliminated: f.eliminated,
        state: f.state,
        finisherName: f.profile.finisherName,
        signatureName: f.profile.signatureName,
        heldWeapon: f.heldWeaponId ? this.physics.weapons.find((w) => w.id === f.heldWeaponId)?.type ?? null : null,
        beltProgress: Math.round(f.beltProgress),
        ringOutCount: Math.floor(f.ringOutTimer),
      })),
      pinState: pin,
      submissionState: sub,
      lmsCount: lms,
      reversalPrompt,
      contextHint,
      bannerText: this.bannerText,
      crowdExcitement: this.crowdExcitement,
      rumbleRemaining: this.rumbleQueue.length,
      trainingStepText: this.setup?.modeContext === 'training' ? this.trainingGoals[this.trainingGoalIndex] ?? 'TRAINING COMPLETE!' : '',
    };
  }
}
