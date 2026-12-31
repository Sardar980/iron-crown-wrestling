import * as THREE from 'three';
import type { ArenaSystem } from '../arenas/ArenaSystem';
import { RING_DECK_Y, RING_HALF } from '../arenas/ArenaSystem';
import type { AnimClipName, AnimationSystem } from '../characters/AnimationSystem';
import type { CharacterInstance, CharacterSystem } from '../characters/CharacterSystem';
import type { AudioSystem } from '../engine/AudioSystem';
import type { EntranceStyle, OutfitVariant, WrestlerProfile } from '../types/game';

export interface EntranceEntry {
  profile: WrestlerProfile;
  character: CharacterInstance;
  ringOutfit: OutfitVariant;
  partnerProfile?: WrestlerProfile;
  partnerCharacter?: CharacterInstance;
  styleOverride?: EntranceStyle;
  targetCornerIndex: number;
}

export interface EntranceBannerState {
  active: boolean;
  name: string;
  nickname: string;
  hometown: string;
  weightLbs: number;
  championship: string | null;
  styleLabel: string;
  colors: [string, string];
  eventBanner?: string;
}

/**
 * Continuous 6-Stage Waypoint Entrance System (ZERO teleportation):
 * 1. Stage spawn & pyro pose (0.0–1.4s)
 * 2. Walk/jog down entrance ramp with tracking camera (1.4–4.6s)
 * 3. Approach steel ring steps at ringside (4.6–5.6s)
 * 4. Climb steel ring steps onto the apron (5.6–6.5s)
 * 5. Duck & step through ring ropes with rope flex (6.5–7.3s)
 * 6. Walk to corner, remove entrance jacket & hit turnbuckle pose (7.3–8.8s)
 */
export class EntranceSystem {
  private queue: EntranceEntry[] = [];
  private currentIdx = -1;
  private stageTimer = 0;
  private pyroFired = false;
  private ropeFlexFired = false;
  private jacketRemoved = false;
  private active = false;
  private eventBanner = '';
  private onBanner?: (banner: EntranceBannerState) => void;
  private onComplete?: () => void;

  private readonly durationPerEntrance = 8.8;

  public start(
    entries: EntranceEntry[],
    arena: ArenaSystem,
    audio: AudioSystem,
    chars: CharacterSystem,
    eventBanner: string,
    onBanner: (banner: EntranceBannerState) => void,
    onComplete: () => void
  ): void {
    this.queue = entries;
    this.eventBanner = eventBanner;
    this.onBanner = onBanner;
    this.onComplete = onComplete;
    this.currentIdx = -1;
    this.active = true;
    for (const e of entries) {
      if (e.ringOutfit === 'default' && !e.profile.isCustom) {
        chars.applyOutfitSkin(e.character, e.character.modelId, 'entrance_jacket');
      }
    }
    this.advanceNext(arena, audio, chars);
  }

  public isActive(): boolean {
    return this.active;
  }

  public skip(arena: ArenaSystem, audio: AudioSystem, chars: CharacterSystem): void {
    if (!this.active) return;
    for (let i = Math.max(0, this.currentIdx); i < this.queue.length; i++) {
      this.placeInRingCorner(this.queue[i]);
    }
    this.finish(arena, audio, chars);
  }

  private getTargetCorner(idx: number): [number, number, number] {
    const spots: Array<[number, number, number]> = [
      [-1.7, -0.4, Math.PI / 2],
      [1.7, 0.4, -Math.PI / 2],
      [0.0, -1.8, 0],
      [0.0, 1.8, Math.PI],
      [-1.9, 1.5, Math.PI * 0.75],
      [1.9, -1.5, -Math.PI * 0.25],
    ];
    return spots[idx % spots.length];
  }

  private advanceNext(arena: ArenaSystem, audio: AudioSystem, chars: CharacterSystem): void {
    this.currentIdx++;
    if (this.currentIdx >= this.queue.length) {
      this.finish(arena, audio, chars);
      return;
    }

    const entry = this.queue[this.currentIdx];
    const p = entry.profile;
    const style = entry.styleOverride || p.entranceStyle;

    this.stageTimer = 0;
    this.pyroFired = false;
    this.ropeFlexFired = false;
    this.jacketRemoved = false;

    entry.character.root.visible = true;
    entry.character.root.position.set(entry.partnerCharacter ? -0.68 : 0, 0.48, -19.2);
    entry.character.root.rotation.set(0, 0, 0);

    if (entry.partnerCharacter) {
      entry.partnerCharacter.root.visible = true;
      entry.partnerCharacter.root.position.set(0.68, 0.48, -19.2);
      entry.partnerCharacter.root.rotation.set(0, 0, 0);
    }

    arena.setTitantron(p.name, p.nickname, p.entranceColors);
    arena.setCrowdExcitement(p.championship ? 0.96 : 0.78);

    void audio.playMusic(p.themeTrack, true, 0.9);
    audio.playCrowdReaction(p.alignment === 'heel' ? 'boo' : 'cheer');
    if (p.championship) {
      audio.playAnnouncer('announcer_champion');
    } else if (this.currentIdx === 0) {
      audio.playAnnouncer('announcer_intro');
    }

    const styleNames: Record<EntranceStyle, string> = {
      champion: 'CHAMPIONSHIP ENTRANCE',
      heavyweight: 'INTIMIDATING HEAVYWEIGHT ENTRANCE',
      high_energy: 'HIGH-ENERGY ENTRANCE',
      technical: 'TECHNICAL MASTER ENTRANCE',
      female_superstar: 'SUPERSTAR SPOTLIGHT ENTRANCE',
      tag_team: 'TAG-TEAM SYNCHRONIZED ENTRANCE',
    };

    this.onBanner?.({
      active: true,
      name: entry.partnerProfile ? `${p.name} & ${entry.partnerProfile.name}` : p.name,
      nickname: p.tagTeam ? p.tagTeam : p.nickname,
      hometown: p.hometown,
      weightLbs: p.weightLbs,
      championship: p.championship,
      styleLabel: styleNames[style],
      colors: p.entranceColors,
      eventBanner: this.eventBanner,
    });
  }

  private moveAlongSegment(
    char: CharacterInstance,
    from: THREE.Vector3,
    to: THREE.Vector3,
    prog: number,
    arcY = 0
  ): THREE.Vector3 {
    const p = Math.max(0, Math.min(1, prog));
    const x = THREE.MathUtils.lerp(from.x, to.x, p);
    const y = THREE.MathUtils.lerp(from.y, to.y, p) + Math.sin(p * Math.PI) * arcY;
    const z = THREE.MathUtils.lerp(from.z, to.z, p);
    char.root.position.set(x, y, z);
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    if (Math.hypot(dx, dz) > 0.05) {
      const targetYaw = Math.atan2(dx, dz);
      char.root.rotation.y = targetYaw;
    }
    return char.root.position;
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    arena: ArenaSystem,
    audio: AudioSystem,
    anim: AnimationSystem,
    chars: CharacterSystem
  ): void {
    if (!this.active || this.currentIdx < 0 || this.currentIdx >= this.queue.length) return;
    const entry = this.queue[this.currentIdx];
    const p = entry.profile;
    const style = entry.styleOverride || p.entranceStyle;

    this.stageTimer += dt;
    const t = this.stageTimer;
    const walkClip = this.getStyleClip(style);
    const corner = this.getTargetCorner(entry.targetCornerIndex);
    const stepSide = entry.targetCornerIndex % 2 === 0 ? 1 : -1; // +X steps at back-right (+4.3, -3.45)

    // Waypoints for continuous, zero-teleportation traversal from Stage -> Ramp -> Steps -> Apron -> Through Ropes -> Corner
    const pStage = new THREE.Vector3(entry.partnerCharacter ? -0.68 : 0, 0.48, -19.2);
    const pRampEnd = new THREE.Vector3(entry.partnerCharacter ? -0.68 : 0, 0.22, -5.6);
    const pStepFoot = new THREE.Vector3(stepSide * (RING_HALF + 0.95), 0.0, -RING_HALF - 0.95);
    const pApron = new THREE.Vector3(stepSide * (RING_HALF + 0.35), RING_DECK_Y, -RING_HALF + 0.55);
    const pInsideRope = new THREE.Vector3(stepSide * (RING_HALF - 0.75), RING_DECK_Y, -RING_HALF + 0.75);
    const pCorner = new THREE.Vector3(corner[0], RING_DECK_Y, corner[1]);

    if (t < 1.4) {
      // Stage 1: Stage Spawn + Pyro Pose
      if (t > 0.35 && !this.pyroFired) {
        this.pyroFired = true;
        arena.triggerPyro(p.pyroType, -18.5);
        void audio.playOneShot('pyro_boom', 'sfx', 0.88);
      }
      entry.character.root.position.copy(pStage);
      entry.character.root.rotation.set(0, 0, 0);
      anim.applyPose(entry.character, 'entrance_pose', elapsed, 0.5, 0.22, p.gender === 'female');
      chars.setExpression(entry.character, p.alignment === 'face' ? 'victory_smile' : 'roar_angry', 0.85);
      if (entry.partnerCharacter) {
        entry.partnerCharacter.root.position.set(0.68, 0.48, -19.2);
        anim.applyPose(entry.partnerCharacter, 'entrance_pose', elapsed, 0.5, 0.22, entry.partnerProfile?.gender === 'female');
      }
      const stageCam = new THREE.Vector3(2.1, 1.95, -15.0);
      if (camera.position.distanceTo(stageCam) > 7.5) camera.position.copy(stageCam);
      else camera.position.lerp(stageCam, Math.min(1, dt * 4.5));
      camera.lookAt(0, 1.5, -19.2);
    } else if (t < 4.6) {
      // Stage 2: Continuous Walk / Jog Down Entrance Ramp
      const prog = (t - 1.4) / 3.2;
      const pos = this.moveAlongSegment(entry.character, pStage, pRampEnd, prog);
      anim.applyPose(entry.character, walkClip, elapsed, prog, 0.24, p.gender === 'female');
      chars.setExpression(entry.character, 'neutral', 0);
      if (entry.partnerCharacter) {
        const pStage2 = new THREE.Vector3(0.68, 0.48, -19.2);
        const pRampEnd2 = new THREE.Vector3(0.68, 0.22, -5.6);
        this.moveAlongSegment(entry.partnerCharacter, pStage2, pRampEnd2, prog);
        anim.applyPose(entry.partnerCharacter, walkClip, elapsed, prog, 0.24, entry.partnerProfile?.gender === 'female');
      }
      const camX = style === 'female_superstar' || style === 'champion' ? Math.sin(prog * Math.PI) * 2.1 + 1.15 : 2.15;
      const targetCam = new THREE.Vector3(camX, 1.92, pos.z + 3.45);
      if (camera.position.distanceTo(targetCam) > 7.5) {
        camera.position.copy(targetCam);
      } else {
        camera.position.lerp(targetCam, Math.min(1, dt * 5.2));
      }
      camera.lookAt(pos.x, pos.y + 1.32, pos.z);
    } else if (t < 5.6) {
      // Stage 3: Curve From Ramp Base to Steel Ring Steps
      const prog = (t - 4.6) / 1.0;
      const pos = this.moveAlongSegment(entry.character, pRampEnd, pStepFoot, prog);
      anim.applyPose(entry.character, 'walk', elapsed, prog, 0.24, p.gender === 'female');
      if (entry.partnerCharacter) {
        const pRampEnd2 = new THREE.Vector3(0.68, 0.22, -5.6);
        const pPartFloor = new THREE.Vector3(stepSide * (RING_HALF + 1.45), 0.0, -RING_HALF - 1.3);
        this.moveAlongSegment(entry.partnerCharacter, pRampEnd2, pPartFloor, prog);
        anim.applyPose(entry.partnerCharacter, 'walk', elapsed, prog, 0.24, entry.partnerProfile?.gender === 'female');
      }
      camera.position.lerp(new THREE.Vector3(pos.x + stepSide * 2.4, 2.2, pos.z + 3.4), Math.min(1, dt * 4.5));
      camera.lookAt(pos.x, pos.y + 1.25, pos.z);
    } else if (t < 6.5) {
      // Stage 4: Climb Steel Ring Steps Onto Ring Apron
      const prog = (t - 5.6) / 0.9;
      const pos = this.moveAlongSegment(entry.character, pStepFoot, pApron, prog, 0.08);
      anim.applyPose(entry.character, 'step_climb', elapsed, prog, 0.26, p.gender === 'female');
      camera.position.lerp(new THREE.Vector3(pos.x + stepSide * 2.5, RING_DECK_Y + 1.7, pos.z + 3.2), Math.min(1, dt * 4.5));
      camera.lookAt(pos.x, pos.y + 1.2, pos.z);
    } else if (t < 7.3) {
      // Stage 5: Duck & Step Through Ring Ropes Into Ring
      const prog = (t - 6.5) / 0.8;
      if (!this.ropeFlexFired && prog > 0.2) {
        this.ropeFlexFired = true;
        arena.triggerRopeBounce();
        void audio.playOneShot('rope_bounce', 'sfx', 0.65);
      }
      const pos = this.moveAlongSegment(entry.character, pApron, pInsideRope, prog, 0.05);
      anim.applyPose(entry.character, 'rope_enter', elapsed, prog, 0.28, p.gender === 'female');
      camera.position.lerp(new THREE.Vector3(pos.x * 0.4 + 2.6, RING_DECK_Y + 1.9, pos.z + 3.8), Math.min(1, dt * 4.2));
      camera.lookAt(pos.x, RING_DECK_Y + 1.25, pos.z);
    } else if (t < this.durationPerEntrance) {
      // Stage 6: Walk to Ring Corner, Remove Entrance Jacket & Hit Turnbuckle Taunt Pose
      const prog = (t - 7.3) / (this.durationPerEntrance - 7.3);
      if (!this.jacketRemoved) {
        this.jacketRemoved = true;
        if (!p.isCustom) chars.applyOutfitSkin(entry.character, entry.character.modelId, entry.ringOutfit);
        arena.triggerPyro(p.pyroType, -RING_HALF - 0.8);
        audio.playCrowdReaction(p.alignment === 'heel' ? 'boo' : 'cheer');
        if (entry.partnerCharacter) {
          const sign = entry.targetCornerIndex % 2 === 0 ? -1 : 1;
          entry.partnerCharacter.root.position.set(sign * (RING_HALF - 0.45), RING_DECK_Y, sign * (RING_HALF - 0.45));
          entry.partnerCharacter.root.rotation.set(0, sign < 0 ? Math.PI * 0.25 : -Math.PI * 0.75, 0);
        }
      }

      if (prog < 0.42) {
        const moveP = prog / 0.42;
        const pos = this.moveAlongSegment(entry.character, pInsideRope, pCorner, moveP);
        anim.applyPose(entry.character, 'walk', elapsed, moveP, 0.24, p.gender === 'female');
        camera.position.lerp(new THREE.Vector3(pos.x * 0.35 + 2.8, RING_DECK_Y + 2.05, pos.z + 3.5), Math.min(1, dt * 4.0));
        camera.lookAt(pos.x, RING_DECK_Y + 1.32, pos.z);
      } else {
        entry.character.root.position.copy(pCorner);
        entry.character.root.rotation.y = corner[2];
        anim.applyPose(entry.character, 'entrance_pose', elapsed, 0.5, 0.22, p.gender === 'female');
        chars.setExpression(entry.character, 'roar_angry', 0.9);
        if (entry.partnerCharacter) {
          anim.applyPose(entry.partnerCharacter, 'entrance_pose', elapsed, 0.5, 0.22, entry.partnerProfile?.gender === 'female');
        }
        camera.position.lerp(new THREE.Vector3(pCorner.x * 0.35 + 2.7, RING_DECK_Y + 2.05, pCorner.z + 3.4), Math.min(1, dt * 4.0));
        camera.lookAt(pCorner.x, RING_DECK_Y + 1.38, pCorner.z);
      }
    } else {
      this.advanceNext(arena, audio, chars);
    }
  }

  private getStyleClip(style: EntranceStyle): AnimClipName {
    switch (style) {
      case 'champion': return 'entrance_champion';
      case 'heavyweight': return 'entrance_heavyweight';
      case 'high_energy': return 'entrance_high_energy';
      case 'technical': return 'entrance_technical';
      case 'female_superstar': return 'entrance_female';
      case 'tag_team': return 'entrance_tag';
    }
  }

  private placeInRingCorner(entry: EntranceEntry): void {
    const s = this.getTargetCorner(entry.targetCornerIndex);
    entry.character.root.visible = true;
    entry.character.root.position.set(s[0], RING_DECK_Y, s[1]);
    entry.character.root.rotation.set(0, s[2], 0);
    if (entry.partnerCharacter) {
      const sign = entry.targetCornerIndex % 2 === 0 ? -1 : 1;
      entry.partnerCharacter.root.visible = true;
      entry.partnerCharacter.root.position.set(sign * (RING_HALF - 0.45), RING_DECK_Y, sign * (RING_HALF - 0.45));
      entry.partnerCharacter.root.rotation.set(0, sign < 0 ? Math.PI * 0.25 : -Math.PI * 0.75, 0);
    }
  }

  private finish(arena: ArenaSystem, audio: AudioSystem, chars: CharacterSystem): void {
    this.active = false;
    for (const e of this.queue) {
      if (!e.profile.isCustom) {
        chars.applyOutfitSkin(e.character, e.character.modelId, e.ringOutfit);
      }
      chars.setExpression(e.character, 'neutral', 0);
    }
    this.onBanner?.({
      active: false,
      name: '',
      nickname: '',
      hometown: '',
      weightLbs: 0,
      championship: null,
      styleLabel: '',
      colors: ['#d4af37', '#b91c1c'],
    });
    audio.stopMusic(0.45);
    void audio.playOneShot('bell_ring', 'sfx', 0.95);
    arena.setTitantron(this.eventBanner || 'IRON CROWN', 'LIVE IN ACTION', ['#d4af37', '#b91c1c']);
    this.onComplete?.();
  }
}
