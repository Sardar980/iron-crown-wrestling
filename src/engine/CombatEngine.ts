import * as THREE from 'three';
import { MATCH_TYPES } from '../data/matchTypes';
import { MOVES, resolveWrestlerFinisher, resolveWrestlerSignature } from '../data/moves';
import type {
  DifficultyLevel,
  InputState,
  MatchResultSummary,
  MatchRules,
  MatchSetupConfig,
  MoveDefinition,
  WrestlerProfile,
} from '../types/game';
import { AISystem } from './AISystem';
import type { AnimClipName, AnimationSystem } from './AnimationSystem';
import { ArenaSystem, RING_DECK_Y, RING_HALF } from './ArenaSystem';
import type { AudioSystem } from './AudioSystem';
import type { CharacterInstance, CharacterSystem } from './CharacterSystem';
import { PhysicsCollision, type SpatialBody } from './PhysicsCollision';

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
  momentum: number; // 0..100 (75 = Signature, 100 = Finisher)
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
  beltProgress: number; // 0..100 for Ladder Match / Cage Escape
  ringOutTimer: number;
  dqWarnings: number;
}

export interface CombatHudSnapshot {
  matchName: string;
  elapsedSec: number;
  ironManRemainingSec: number;
  ironManScores: Record<number, number>;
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
    kickoutMeter: number; // 0..100
    isPlayerPinned: boolean;
  } | null;
  submissionState: {
    active: boolean;
    attackerName: string;
    victimName: string;
    victimId: string;
    progress: number; // 0..100 (100 = tap out)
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
  } | null = null;

  private subState: {
    attackerId: string;
    victimId: string;
    progress: number;
    timer: number;
  } | null = null;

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
    spawnedFighters: Array<{ profile: WrestlerProfile; character: CharacterInstance; team: number; control: WrestlerFighter['control']; remotePeerId?: string }>,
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
    this.active = true;
    this.ended = false;
    this.bigMoves = 0;
    this.reversals = 0;
    this.nearFalls = 0;
    this.crowdExcitement = 0.35;
    this.trainingGoalIndex = 0;
    this.trainingProgress = 0;

    const legalPerTeam = new Set<number>();

    this.fighters = spawnedFighters.map((item, idx) => {
      const isLegal = this.rules.tagTeamRules ? !legalPerTeam.has(item.team) : true;
      if (isLegal) legalPerTeam.add(item.team);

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
        // Place corner tag partner on the team corner
        const sign = item.team === 0 ? -1 : 1;
        sx = sign * (RING_HALF - 0.38);
        sz = sign * (RING_HALF - 0.38);
        sry = sign < 0 ? Math.PI * 0.25 : -Math.PI * 0.75;
      }

      const maxHp = Math.round(90 + item.profile.stats.toughness * 0.35);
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
        hp: maxHp,
        maxHp,
        stamina: 100,
        momentum: setup.modeContext === 'practice' ? 100 : 15,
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
      };
    });

    this.showBanner(`${this.matchName.toUpperCase()} — BELL RINGS!`, 2.4);
  }

  public showBanner(text: string, duration = 2.2): void {
    this.bannerText = text;
    this.bannerTimer = duration;
    this.callbacks.onCommentaryBanner(text);
  }

  public update(
    dt: number,
    elapsed: number,
    player1Input: InputState,
    player2Input: InputState | null,
    remoteInputs: Record<string, InputState>,
    difficulty: DifficultyLevel,
    arena: ArenaSystem,
    audio: AudioSystem,
    anim: AnimationSystem,
    chars: CharacterSystem
  ): void {
    if (!this.active || this.ended) return;

    this.elapsedSec += dt;
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
      if (this.bannerTimer === 0) this.bannerText = '';
    }
    this.crowdExcitement = Math.max(0.25, this.crowdExcitement - dt * 0.04);
    arena.setCrowdExcitement(this.crowdExcitement);
    audio.setCrowdExcitement(this.crowdExcitement);

    // 1. Iron Man Match Clock Check
    if (this.rules.ironManDurationSec > 0 && this.elapsedSec >= this.rules.ironManDurationSec) {
      const s0 = this.ironManScores[0] ?? 0;
      const s1 = this.ironManScores[1] ?? 0;
      if (s0 !== s1) {
        const winTeam = s0 > s1 ? 0 : 1;
        this.concludeMatch(winTeam, `Iron Man Decision (${s0} - ${s1})`, audio);
        return;
      } else {
        this.showBanner('SUDDEN DEATH OVERTIME! NEXT FALL WINS!', 3.0);
        this.rules.ironManDurationSec = 0; // next fall decides
      }
    }

    // 2. Royal Rumble Timed Entrants
    if (this.rumbleQueue.length > 0 && this.fighters.filter((f) => !f.eliminated).length < 6) {
      this.rumbleNextTimer -= dt;
      if (this.rumbleNextTimer <= 0) {
        this.rumbleNextTimer = 13;
        const nextP = this.rumbleQueue.shift()!;
        void this.spawnRumbleEntrant(nextP, arena, audio);
      }
    }

    // 3. Process Each Fighter
    const isPractice = this.setup?.modeContext === 'practice';
    for (const f of this.fighters) {
      if (f.eliminated) {
        f.character.root.visible = false;
        continue;
      }

      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt * 3.5);
      if (f.comboResetTimer > 0) {
        f.comboResetTimer -= dt;
        if (f.comboResetTimer <= 0) f.comboStep = 0;
      }

      // Regenerate stamina when idle/moving
      const stamRegen = f.state === 'idle' ? 14 : f.state === 'downed' ? 9 : 3;
      f.stamina = Math.min(100, f.stamina + stamRegen * dt);

      // Select input source
      let input: InputState;
      if (f.control === 'player1') {
        input = player1Input;
      } else if (f.control === 'player2' && player2Input) {
        input = player2Input;
      } else if (f.control === 'remote' && f.remotePeerId && remoteInputs[f.remotePeerId]) {
        input = remoteInputs[f.remotePeerId];
      } else {
        input = this.ai.computeInput(f, this.fighters, this.physics.weapons, this.rules, difficulty, dt, isPractice);
      }

      // Keep illegal tag-team corner partners standing at their corner
      if (!f.legal) {
        this.updateCornerPartner(f, dt);
        anim.applyPose(f.character, 'idle', elapsed, 0, 0.16, f.profile.gender === 'female');
        continue;
      }

      // Ensure valid target
      this.ensureTarget(f, input.switchTarget);
      if (input.switchTarget && this.rules.tagTeamRules) {
        this.tryTagPartner(f, audio);
      }

      this.stepFighterState(f, input, dt, arena, audio);

      // Physics step & Arena Collisions
      const colEvents = this.physics.stepBody(f, dt, this.rules);
      for (const ev of colEvents) {
        if (ev.type === 'rope_rebound') {
          arena.triggerRopeBounce();
          void audio.playOneShot('rope_bounce', 'sfx', 0.8);
          if (f.state === 'whipped') {
            f.state = 'idle';
          }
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
          void audio.playOneShot('table_break', 'sfx', 1.0);
          audio.playCommentary('comm_weapon');
          this.callbacks.onCameraShake(0.6);
          this.showBanner('THROUGH THE ANNOUNCE TABLE!', 2.2);
        }
      }

      // Ring-out count check (standard matches)
      if (this.rules.countOut && !f.inRing) {
        f.ringOutTimer += dt;
        if (f.ringOutTimer >= 10) {
          this.handleEliminationOrWin(f, null, 'Count-Out (10)', audio);
          if (this.ended) return;
        }
      } else {
        f.ringOutTimer = 0;
      }

      // Update held weapon transform
      if (f.heldWeaponId) {
        const w = this.physics.weapons.find((wp) => wp.id === f.heldWeaponId);
        if (w) {
          w.inRing = f.inRing;
          w.position.x = f.x + Math.sin(f.rotY) * 0.55;
          w.position.y = f.y + 1.05;
          w.position.z = f.z + Math.cos(f.rotY) * 0.55;
          w.rotationY = f.rotY;
        }
      }

      // Sync visual transform + skeletal animation
      f.character.root.position.set(f.x, f.y, f.z);
      f.character.root.rotation.y = f.rotY;
      const prog = f.actionDuration > 0 ? Math.min(1, f.actionTimer / f.actionDuration) : 0;
      anim.applyPose(f.character, f.animClip, elapsed, prog, 0.24, f.profile.gender === 'female');
      chars.setDamageVisual(f.character, f.hp / f.maxHp, f.hitFlash);
    }

    // 4. Separate overlapping bodies
    for (let i = 0; i < this.fighters.length; i++) {
      for (let j = i + 1; j < this.fighters.length; j++) {
        const a = this.fighters[i];
        const b = this.fighters[j];
        if (!a.eliminated && !b.eliminated && a.legal && b.legal && a.state !== 'pinning' && b.state !== 'pinning') {
          this.physics.separatePair(a, b, 0.78);
        }
      }
    }

    // 5. Update Pinfall, Submission, Last Man Standing & Referee
    this.updatePinfall(dt, player1Input, player2Input, audio);
    this.updateSubmission(dt, player1Input, player2Input, audio);
    this.updateLastManStanding(dt, audio);
    this.updateReferee(dt, elapsed, anim);

    // 6. Sync 3D Weapons in Arena
    arena.syncWeapons(this.physics.weapons);

    // 7. Throttled HUD broadcast (~20Hz)
    this.hudThrottle += dt;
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
    audio: AudioSystem
  ): void {
    // 1. Pinned / Pinning / Submission handled by dedicated updaters
    if (f.state === 'pinned' || f.state === 'pinning' || f.state === 'submission_apply' || f.state === 'submission_trapped') {
      return;
    }

    // 2. Climbing Ladder or Steel Cage
    if (f.state === 'climbing') {
      const climbSpeed = 1.45;
      if (input.moveZ < -0.2 || input.contextAction) {
        f.climbHeight = Math.min(2.6, f.climbHeight + climbSpeed * dt);
      } else if (input.moveZ > 0.35) {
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

      // At top of ladder or cage -> grab championship belt or escape cage!
      if (f.climbHeight >= 2.45) {
        if (f.climbingLadderId && this.rules.ladderObjective) {
          f.beltProgress = Math.min(100, f.beltProgress + 34 * dt);
          if (f.beltProgress >= 100) {
            this.concludeMatch(f.team, `${f.profile.name} Retrieved the Championship!`, audio, [f]);
            return;
          }
        } else if (f.climbingCage && this.rules.cageEscape) {
          f.beltProgress = Math.min(100, f.beltProgress + 36 * dt);
          if (f.beltProgress >= 100) {
            this.concludeMatch(f.team, `${f.profile.name} Escaped the Steel Cage!`, audio, [f]);
            return;
          }
        }
      }
      return;
    }

    // 3. Downed / Selling / Recovery
    if (f.state === 'downed') {
      f.animClip = 'knockdown_back';
      f.downTimer -= dt;
      if (input.strike || input.grapple) f.downTimer -= dt * 0.8; // mash to recover faster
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

    // 4. Active Attack / Grapple / Finisher Execution
    if (f.state === 'attacking' && f.activeMove) {
      f.actionTimer += dt;
      const move = f.activeMove;
      if (!f.impactFired && f.actionTimer >= move.impactTime) {
        f.impactFired = true;
        this.resolveMoveImpact(f, move, arena, audio);
      }
      if (f.actionTimer >= f.actionDuration) {
        f.state = 'idle';
        f.activeMove = null;
        f.actionTargetId = null;
        f.onTopRope = false;
      }
      return;
    }

    // 5. Reversal Check (interrupt incoming attacker if inside reversal window!)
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
      // Otherwise hold athletic block stance
      f.animClip = 'block';
      return;
    }

    // 6. Irish Whip running state
    if (f.state === 'whipped') {
      f.actionTimer += dt;
      f.animClip = 'whip_run';
      if (f.actionTimer > 1.2) f.state = 'idle';
      return;
    }

    // 7. Movement & Facing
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
      if (target) {
        f.rotY = Math.atan2(target.x - f.x, target.z - f.z);
      }
    }

    // 8. Context Actions (Weapon Pickup/Drop, Ladder Climb, Cage Climb, Top Rope, Ring In/Out, Irish Whip)
    if (input.contextAction) {
      if (this.tryContextAction(f, target, arena, audio)) return;
    }

    // 9. Taunt
    if (input.taunt) {
      f.state = 'taunt';
      f.animClip = 'taunt';
      f.actionTimer = 0;
      f.actionDuration = MOVES.taunt.duration;
      f.momentum = Math.min(100, f.momentum + MOVES.taunt.momentumGain);
      f.stamina = Math.min(100, f.stamina + 10);
      audio.playCrowdReaction(f.profile.alignment === 'heel' ? 'boo' : 'cheer');
      this.crowdExcitement = Math.min(1, this.crowdExcitement + 0.14);
      if (this.setup?.modeContext === 'training' && this.trainingGoalIndex === 2) {
        this.advanceTrainingGoal();
      }
      return;
    }

    // 10. Pinfall or Submission Attempt
    if (input.pin && target) {
      const dist = Math.hypot(target.x - f.x, target.z - f.z);
      if (target.state === 'downed' && dist < 1.85 && target.inRing === f.inRing) {
        if (this.rules.pinfall && (f.inRing || this.rules.fallsCountAnywhere)) {
          this.startPinfall(f, target, audio);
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

    // 11. Finisher / Signature Execution
    if (input.finisher && target && f.momentum >= 75) {
      const isFin = f.momentum >= 100;
      const move = isFin
        ? resolveWrestlerFinisher(f.profile.finisherMove, f.profile.finisherName)
        : resolveWrestlerSignature(f.profile.signatureMove, f.profile.signatureName);
      if (Math.hypot(target.x - f.x, target.z - f.z) <= move.range + 0.45 && target.inRing === f.inRing) {
        f.momentum = isFin ? 0 : Math.max(25, f.momentum - 55);
        this.startMove(f, target, move, audio);
        this.showBanner(isFin ? `FINISHER! ${move.name.toUpperCase()}!` : `SIGNATURE! ${move.name.toUpperCase()}!`, 2.0);
        return;
      }
    }

    // 12. Strikes & Grapples (Context-Sensitive + Weight-Aware)
    if (input.strike || input.heavyStrike) {
      if (f.heldWeaponId) {
        this.startMove(f, target, MOVES.chair_shot, audio);
        return;
      }
      if (f.onTopRope) {
        this.startMove(f, target, MOVES.top_rope_elbow, audio);
        return;
      }
      const nearCorner = target && this.physics.isNearCorner(target).near;
      let move: MoveDefinition;
      if (nearCorner && input.heavyStrike) {
        move = MOVES.corner_splash;
      } else if (input.sprint && mag > 0.3) {
        move = f.profile.style === 'High-Flyer' ? MOVES.dropkick : MOVES.clothesline;
      } else if (input.heavyStrike) {
        move = f.profile.style === 'High-Flyer' ? MOVES.dropkick : f.comboStep % 2 === 0 ? MOVES.heavy_kick : MOVES.knee_strike;
      } else {
        const combo = [MOVES.jab_punch, MOVES.forearm_elbow, MOVES.heavy_kick, MOVES.knee_strike];
        move = combo[f.comboStep % combo.length];
        f.comboStep = (f.comboStep + 1) % combo.length;
        f.comboResetTimer = 1.4;
      }
      this.startMove(f, target, move, audio);
      return;
    }

    if (input.grapple && target) {
      const dist = Math.hypot(target.x - f.x, target.z - f.z);
      if (dist <= 2.0 && target.inRing === f.inRing) {
        // Check if near standing table -> Powerbomb Through Table!
        const nearTable = this.physics.findStandingTableNear(target, 1.85);
        if (nearTable) {
          this.startMove(f, target, MOVES.table_slam, audio);
          return;
        }
        // Directional & Weight-Dependent Grapple Selection
        const weightRatio = f.profile.weightLbs / Math.max(120, target.profile.weightLbs);
        let move: MoveDefinition;
        if (input.moveZ < -0.35) {
          move = weightRatio >= 0.80 || target.hp < 55 ? MOVES.powerbomb : MOVES.tornado_ddt;
        } else if (input.moveZ > 0.35) {
          move = f.profile.style === 'Powerhouse' ? MOVES.chokeslam : MOVES.german_suplex;
        } else if (Math.abs(input.moveX) > 0.35) {
          move = f.profile.style === 'Technical' ? MOVES.vertical_suplex : MOVES.spinebuster;
        } else {
          const pool =
            f.profile.style === 'Powerhouse'
              ? [MOVES.body_slam, MOVES.spinebuster, MOVES.chokeslam]
              : f.profile.style === 'Technical'
                ? [MOVES.vertical_suplex, MOVES.german_suplex, MOVES.snap_ddt]
                : [MOVES.snap_ddt, MOVES.neckbreaker, MOVES.tornado_ddt];
          move = pool[Math.floor(Math.random() * pool.length)];
        }
        // Weight safety fallback if light wrestler attempts heavy lift on fresh giant
        if (move.minWeightRatio && weightRatio < move.minWeightRatio && target.hp > 65) {
          move = MOVES.snap_ddt;
        }
        this.startMove(f, target, move, audio);
      }
    }
  }

  private tryContextAction(
    f: WrestlerFighter,
    target: WrestlerFighter | null,
    arena: ArenaSystem,
    audio: AudioSystem
  ): boolean {
    // Drop held weapon
    if (f.heldWeaponId) {
      const w = this.physics.weapons.find((wp) => wp.id === f.heldWeaponId);
      if (w) {
        w.heldById = null;
        w.position.y = f.inRing ? RING_DECK_Y + 0.04 : 0.04;
      }
      f.heldWeaponId = null;
      return true;
    }

    // Climb standing Ladder
    const ladder = this.physics.findNearestWeapon(f, 1.35, 'ladder');
    if (ladder && ladder.setupStanding && f.inRing) {
      f.climbingLadderId = ladder.id;
      f.state = 'climbing';
      f.climbHeight = 0.25;
      f.x = ladder.position.x;
      f.z = ladder.position.z + 0.28;
      return true;
    }

    // Pick up nearby Chair or Stand up Ladder
    const nearW = this.physics.findNearestWeapon(f, 1.5);
    if (nearW) {
      if (nearW.type === 'chair') {
        nearW.heldById = f.id;
        f.heldWeaponId = nearW.id;
        void audio.playOneShot('ladder_hit', 'sfx', 0.6);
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

    // Steel Cage Climb
    if (this.rules.cageEscape && f.inRing && this.physics.isNearRingEdge(f)) {
      f.climbingCage = true;
      f.state = 'climbing';
      f.climbHeight = 0.25;
      return true;
    }

    // Climb Top Rope at corner turnbuckle
    const corner = this.physics.isNearCorner(f);
    if (corner.near && !f.onTopRope && f.inRing) {
      f.onTopRope = true;
      f.x = corner.cornerX;
      f.z = corner.cornerZ;
      f.y = RING_DECK_Y + 1.38;
      this.showBanner(`${f.profile.name.toUpperCase()} TO THE TOP ROPE!`, 1.4);
      return true;
    }

    // Irish Whip if close to standing opponent inside ring
    if (target && target.inRing === f.inRing && target.state === 'idle' && Math.hypot(target.x - f.x, target.z - f.z) < 1.7) {
      this.startMove(f, target, MOVES.irish_whip, audio);
      return true;
    }

    // Springboard Attack if near rope with target in ring
    if (f.inRing && this.physics.isNearRingEdge(f) && target && target.inRing && Math.hypot(target.x - f.x, target.z - f.z) < 3.2 && f.profile.style === 'High-Flyer') {
      this.startMove(f, target, MOVES.springboard_cutter, audio);
      return true;
    }

    // Enter / Exit Ring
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

  private startMove(attacker: WrestlerFighter, target: WrestlerFighter | null, move: MoveDefinition, _audio: AudioSystem): void {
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
        move.category === 'finisher';
      if (isHoldMove && Math.hypot(target.x - attacker.x, target.z - attacker.z) <= move.range + 0.55) {
        // Pull victim cleanly into grapple position so they can't walk out of a locked slam/finisher (still reversible!)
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
    audio: AudioSystem
  ): void {
    const target = this.fighters.find((f) => f.id === attacker.actionTargetId && !f.eliminated && f.legal);
    if (!target || target.inRing !== attacker.inRing) return;

    const dist = Math.hypot(target.x - attacker.x, target.z - attacker.z);
    if (dist > move.range + 0.65) return;

    // Knock opponent off ladder/cage if hit while climbing!
    if (target.climbingLadderId || target.climbingCage) {
      target.climbingLadderId = null;
      target.climbingCage = false;
      target.climbHeight = 0;
      target.y = RING_DECK_Y;
    }

    // Power & Toughness scaling
    const powerMul = 0.8 + (attacker.profile.stats.power / 100) * 0.45;
    const toughMul = 1.15 - (target.profile.stats.toughness / 100) * 0.3;
    const isBlocking = target.animClip === 'block' && move.category === 'strike';
    const dmg = Math.round(move.damage * powerMul * toughMul * (isBlocking ? 0.32 : 1.0));

    target.hp = Math.max(0, target.hp - dmg);
    target.hitFlash = 1.0;
    attacker.momentum = Math.min(100, attacker.momentum + move.momentumGain);
    target.momentum = Math.min(100, target.momentum + Math.round(move.momentumGain * 0.35));

    // Audio & Camera Juice
    const pan = Math.max(-0.8, Math.min(0.8, target.x / 5));
    void audio.playOneShot(move.sfx, 'sfx', move.category === 'finisher' ? 1.0 : 0.88, pan, 0.06);
    this.crowdExcitement = Math.min(1, this.crowdExcitement + move.crowdPop * 0.45);

    if (move.category === 'finisher') {
      this.bigMoves++;
      this.callbacks.onCameraShake(0.68);
      audio.playCommentary('comm_finisher');
      audio.playCrowdReaction('cheer');
    } else if (move.damage >= 16) {
      this.bigMoves++;
      this.callbacks.onCameraShake(0.32);
      if (move.category === 'weapon') audio.playCommentary('comm_weapon');
      else if (Math.random() < 0.45) audio.playCommentary('comm_big_move');
    } else {
      this.callbacks.onCameraShake(0.12);
    }

    // Training Academy objective progression
    if (this.setup?.modeContext === 'training') {
      if (this.trainingGoalIndex === 0 && move.category === 'strike') {
        this.trainingProgress++;
        if (this.trainingProgress >= 2) this.advanceTrainingGoal();
      } else if (this.trainingGoalIndex === 1 && (move.category === 'grapple' || move.category === 'slam')) {
        this.advanceTrainingGoal();
      }
    }

    // Irish Whip impulse
    if (move.category === 'irish_whip') {
      const dirX = Math.sin(attacker.rotY);
      const dirZ = Math.cos(attacker.rotY);
      target.state = 'whipped';
      target.actionTimer = 0;
      target.vx = dirX * 8.2;
      target.vz = dirZ * 8.2;
      return;
    }

    // Weapon durability & DQ check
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
        attacker.dqWarnings++;
        if (attacker.dqWarnings >= 2) {
          this.handleEliminationOrWin(attacker, target, 'Disqualification (Illegal Weapon)', audio);
          return;
        } else {
          this.showBanner('REFEREE WARNING! WEAPON USE RISKS DISQUALIFICATION!', 2.0);
        }
      }
    }

    // Table Break check (Tables Match win condition or hardcore break!)
    const nearTable = this.physics.findStandingTableNear(target, 1.9);
    if (nearTable && (move.id === 'table_slam' || move.category === 'finisher' || move.category === 'slam')) {
      nearTable.broken = true;
      nearTable.setupStanding = false;
      void audio.playOneShot('table_break', 'sfx', 1.0);
      this.callbacks.onCameraShake(0.65);
      this.showBanner(`${target.profile.name.toUpperCase()} SMASHED THROUGH THE TABLE!`, 2.4);
      if (this.rules.tableBreakWin) {
        this.concludeMatch(attacker.team, `${attacker.profile.name} Put ${target.profile.name} Through a Table!`, audio, [attacker]);
        return;
      }
    }

    // Submission Move Transition
    if (move.category === 'submission') {
      this.startSubmission(attacker, target, audio);
      return;
    }

    // Over-the-Top-Rope Elimination (Royal Rumble & Battle Royal)
    if (
      this.rules.overTopRopeElimination &&
      target.hp <= 42 &&
      move.knockdown &&
      this.physics.isNearRingEdge(target)
    ) {
      this.showBanner(`${target.profile.name.toUpperCase()} ELIMINATED OVER THE TOP ROPE!`, 2.4);
      audio.playCrowdReaction('cheer');
      this.handleEliminationOrWin(target, attacker, 'Over-the-Top-Rope Elimination', audio);
      return;
    }

    // Knockdown / Stagger Impulse
    const pushDirX = Math.sin(attacker.rotY);
    const pushDirZ = Math.cos(attacker.rotY);
    if (move.knockdown || target.hp <= 0) {
      target.state = 'downed';
      target.animClip = move.victimAnimKey as AnimClipName;
      target.downTimer = Math.max(1.8, 4.4 - (target.hp / target.maxHp) * 2.2);
      target.vx = pushDirX * 3.4;
      target.vz = pushDirZ * 3.4;

      // Last Man Standing 10-count trigger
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

    if (this.setup?.modeContext === 'training' && this.trainingGoalIndex === 2) {
      this.advanceTrainingGoal();
    }
  }

  private startPinfall(pinner: WrestlerFighter, pinned: WrestlerFighter, _audio: AudioSystem): void {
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
    };
    this.showBanner(`${pinner.profile.name.toUpperCase()} GOES FOR THE COVER!`, 1.4);
  }

  private updatePinfall(dt: number, p1: InputState, p2: InputState | null, audio: AudioSystem): void {
    if (!this.pinState) return;
    const pinner = this.fighters.find((f) => f.id === this.pinState!.pinnerId);
    const pinned = this.fighters.find((f) => f.id === this.pinState!.pinnedId);
    if (!pinner || !pinned) {
      this.pinState = null;
      return;
    }

    this.pinState.timer += dt;

    // Kickout input progress
    const pinnedInput = pinned.control === 'player1' ? p1 : pinned.control === 'player2' ? p2 : null;
    const hpBoost = 12 + (pinned.hp / pinned.maxHp) * 58;
    if (pinnedInput && (pinnedInput.strike || pinnedInput.reverse || pinnedInput.grapple || pinnedInput.pin)) {
      this.pinState.kickoutMeter += (hpBoost * 1.15) * dt * 2.4;
    } else if (pinned.control === 'ai') {
      // AI kicks out reliably if HP > 26, struggles below 20
      const aiRate = pinned.hp > 28 ? 55 : pinned.hp > 14 ? 26 : 8;
      this.pinState.kickoutMeter += aiRate * dt;
    }

    // Kickout success!
    if (this.pinState.kickoutMeter >= 100) {
      const wasNearFall = this.pinState.count >= 2;
      this.pinState = null;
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
        this.crowdExcitement = Math.min(1, this.crowdExcitement + 0.35);
        this.showBanner(`KICKOUT AT TWO! ${pinned.profile.name.toUpperCase()} SURVIVES!`, 2.0);
      } else {
        this.showBanner(`${pinned.profile.name.toUpperCase()} KICKS OUT!`, 1.4);
      }
      return;
    }

    // Referee 1 - 2 - 3 count cadence
    const nextCount = Math.floor(this.pinState.timer / 1.05);
    if (nextCount > this.pinState.count && nextCount <= 3) {
      this.pinState.count = nextCount;
      audio.playRefereeCount(nextCount as 1 | 2 | 3);
      this.showBanner(`COUNT: ${nextCount}!`, 0.9);
      if (nextCount === 3) {
        this.pinState = null;
        if (this.setup?.modeContext === 'training' && this.trainingGoalIndex === 3) {
          this.advanceTrainingGoal();
        }
        this.handleFallScored(pinner, pinned, 'Pinfall (1-2-3)', audio);
      }
    }
  }

  private startSubmission(attacker: WrestlerFighter, victim: WrestlerFighter, audio: AudioSystem): void {
    if (this.subState) return;
    attacker.state = 'submission_apply';
    attacker.animClip = 'submission_apply';
    victim.state = 'submission_trapped';
    victim.animClip = 'submission_trapped';
    this.subState = {
      attackerId: attacker.id,
      victimId: victim.id,
      progress: 45,
      timer: 0,
    };
    audio.playCrowdReaction('nearfall');
    this.showBanner(`SUBMISSION LOCKED IN ON ${victim.profile.name.toUpperCase()}!`, 2.0);
  }

  private updateSubmission(dt: number, p1: InputState, p2: InputState | null, audio: AudioSystem): void {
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
    if (vicInput && (vicInput.strike || vicInput.reverse || vicInput.grapple)) {
      escapeRate += 40;
    }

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
      this.handleFallScored(att, vic, 'Submission Tap-Out', audio);
    }
  }

  private updateLastManStanding(dt: number, audio: AudioSystem): void {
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
        if (winner) {
          this.concludeMatch(winner.team, 'Last Man Standing (10-Count KO)', audio, [winner]);
        }
      }
    }
  }

  private handleFallScored(winner: WrestlerFighter, loser: WrestlerFighter, method: string, audio: AudioSystem): void {
    // Iron Man Match: tally score & continue
    if (this.rules.ironManDurationSec > 0) {
      this.ironManScores[winner.team] = (this.ironManScores[winner.team] ?? 0) + 1;
      void audio.playOneShot('bell_ring', 'sfx', 0.8);
      audio.playCrowdReaction('cheer');
      this.showBanner(
        `FALL SCORED! ${winner.profile.name.toUpperCase()} (${this.ironManScores[0]} - ${this.ironManScores[1]})`,
        2.4
      );
      winner.state = 'idle';
      loser.state = 'getup';
      loser.actionTimer = 0;
      loser.actionDuration = 0.8;
      loser.hp = Math.round(loser.maxHp * 0.65);
      loser.stamina = 80;
      return;
    }

    this.handleEliminationOrWin(loser, winner, method, audio);
  }

  private handleEliminationOrWin(
    eliminatedFighter: WrestlerFighter,
    victor: WrestlerFighter | null,
    method: string,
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
      if (survivors.length > 0) {
        this.concludeMatch(survivors[0].team, method, audio, survivors);
      }
      return;
    }

    const winningTeam = victor ? victor.team : this.fighters.find((f) => f.team !== eliminatedFighter.team)?.team ?? 0;
    this.concludeMatch(winningTeam, method, audio, victor ? [victor] : undefined);
  }

  private concludeMatch(
    winnerTeam: number,
    method: string,
    audio: AudioSystem,
    explicitWinners?: WrestlerFighter[]
  ): void {
    if (this.ended) return;
    this.ended = true;
    this.active = false;

    const winners = explicitWinners ?? this.fighters.filter((f) => f.team === winnerTeam && !f.eliminated);
    winners.forEach((w) => {
      w.state = 'victory';
      w.animClip = 'victory';
    });

    void audio.playOneShot('bell_ring', 'sfx', 1.0);
    audio.playAnnouncer('announcer_winner');
    audio.playCrowdReaction('cheer');
    if (winners[0]) {
      void audio.playMusic(winners[0].profile.themeTrack, true, 0.85);
    }

    const rawRating = Math.min(5.0, Math.max(2.0, 2.4 + this.bigMoves * 0.25 + this.nearFalls * 0.45 + this.reversals * 0.2));
    const matchRating = Math.round(rawRating * 2) / 2;

    const titleName = this.rules.championshipTitle;
    const quotePool = [
      `"Tonight, the Iron Crown belongs to ${winners[0]?.profile.name ?? 'the victor'}! Nobody in this locker room can stop this momentum!"`,
      `"Every drop of sweat in training led to this moment in front of the Iron Crown Universe!"`,
      `"They gave everything they had, but when the spotlight burned brightest, I stood tall!"`,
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
      newChampionName: titleName ? winners.map((w) => w.profile.name).join(' & ') : undefined,
      ironManScores: this.rules.ironManDurationSec > 0 || (this.ironManScores[0] + this.ironManScores[1] > 0) ? { ...this.ironManScores } : undefined,
      postMatchQuote: quotePool[Math.floor(Math.random() * quotePool.length)],
    });
  }

  private tryTagPartner(legalFighter: WrestlerFighter, audio: AudioSystem): void {
    const partner = this.fighters.find((f) => f.team === legalFighter.team && f.id !== legalFighter.id && !f.eliminated);
    if (!partner) return;
    if (Math.hypot(partner.x - legalFighter.x, partner.z - legalFighter.z) > 2.6) return;

    legalFighter.legal = false;
    partner.legal = true;
    // Swap positions smoothly
    const lx = legalFighter.x;
    const lz = legalFighter.z;
    legalFighter.x = partner.x;
    legalFighter.z = partner.z;
    partner.x = lx;
    partner.z = lz;
    partner.stamina = Math.min(100, partner.stamina + 25);

    // Mixed Tag Rule: if gender changed, opposing team must also swap to matching gender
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
    this.showBanner(`TAG MADE! ${partner.profile.name.toUpperCase()} IS LEGAL!`, 1.8);
  }

  private updateCornerPartner(f: WrestlerFighter, dt: number): void {
    const sign = f.team === 0 ? -1 : 1;
    const tx = sign * (RING_HALF - 0.36);
    const tz = sign * (RING_HALF - 0.36);
    f.x += (tx - f.x) * Math.min(1, dt * 4);
    f.z += (tz - f.z) * Math.min(1, dt * 4);
    f.y = RING_DECK_Y;
    f.rotY = Math.atan2(-f.x, -f.z);
    f.hp = Math.min(f.maxHp, f.hp + 1.8 * dt);
    f.stamina = Math.min(100, f.stamina + 12 * dt);
    f.character.root.position.set(f.x, f.y, f.z);
    f.character.root.rotation.y = f.rotY;
  }

  private updateReferee(dt: number, elapsed: number, anim: AnimationSystem): void {
    if (!this.refereeChar) return;
    let targetX = 0;
    let targetZ = -2.35;
    let clip: AnimClipName = 'idle';

    if (this.pinState) {
      const pinned = this.fighters.find((f) => f.id === this.pinState!.pinnedId);
      if (pinned) {
        targetX = pinned.x - 0.9;
        targetZ = pinned.z - 0.4;
        clip = 'ref_count';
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
      this.refX += (dx / dist) * Math.min(dist, 2.6 * dt);
      this.refZ += (dz / dist) * Math.min(dist, 2.6 * dt);
      this.refRotY = Math.atan2(dx, dz);
      clip = 'walk';
    } else {
      const focus = this.fighters.find((f) => !f.eliminated && f.legal);
      if (focus) this.refRotY = Math.atan2(focus.x - this.refX, focus.z - this.refZ);
    }

    this.refereeChar.root.position.set(this.refX, RING_DECK_Y, this.refZ);
    this.refereeChar.root.rotation.y = this.refRotY;
    anim.applyPose(this.refereeChar, clip, elapsed, (elapsed * 1.1) % 1, 0.22, false);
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
      });
      arena.triggerPyro(profile.pyroType, -RING_HALF - 1.2);
      void audio.playOneShot('bell_ring', 'sfx', 0.85);
      audio.playCrowdReaction('cheer');
      this.showBanner(`ROYAL RUMBLE ENTRANT #${idx + 1}: ${profile.name.toUpperCase()}!`, 2.6);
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
      else if (this.physics.findNearestWeapon(p1, 1.5)) contextHint = 'PICK UP WEAPON (ACT)';
      else if (this.rules.cageEscape && this.physics.isNearRingEdge(p1)) contextHint = 'CLIMB STEEL CAGE (ACT)';
      else if (this.physics.isNearCorner(p1).near) contextHint = 'CLIMB TOP ROPE (ACT)';
      else if (this.physics.isNearRingEdge(p1)) contextHint = p1.inRing ? 'EXIT RING (ACT)' : 'ENTER RING (ACT)';
      else if (this.rules.tagTeamRules) contextHint = 'MOVE TO CORNER + TAG (SWITCH)';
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
      ? {
          active: true,
          victimName: this.fighters.find((f) => f.id === this.lmsState!.victimId)?.profile.name ?? '',
          count: this.lmsState.count,
        }
      : null;

    return {
      matchName: this.matchName,
      elapsedSec: this.elapsedSec,
      ironManRemainingSec: this.rules.ironManDurationSec > 0 ? Math.max(0, this.rules.ironManDurationSec - this.elapsedSec) : 0,
      ironManScores: { ...this.ironManScores },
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
      trainingStepText:
        this.setup?.modeContext === 'training'
          ? this.trainingGoals[this.trainingGoalIndex] ?? 'TRAINING COMPLETE!'
          : '',
    };
  }
}
