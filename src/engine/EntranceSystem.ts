import * as THREE from 'three';
import type { EntranceStyle, WrestlerProfile } from '../types/game';
import type { AnimClipName, AnimationSystem } from './AnimationSystem';
import { ArenaSystem, RING_DECK_Y, RING_HALF } from './ArenaSystem';
import type { AudioSystem } from './AudioSystem';
import type { CharacterInstance } from './CharacterSystem';

export interface EntranceEntry {
  profile: WrestlerProfile;
  character: CharacterInstance;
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
}

export class EntranceSystem {
  private queue: EntranceEntry[] = [];
  private currentIdx = -1;
  private stageTimer = 0;
  private pyroFired = false;
  private ringEntryDone = false;
  private active = false;
  private onBanner?: (banner: EntranceBannerState) => void;
  private onComplete?: () => void;

  private readonly durationPerEntrance = 6.2; // crisp cinematic sequence, skippable anytime

  public start(
    entries: EntranceEntry[],
    arena: ArenaSystem,
    audio: AudioSystem,
    onBanner: (banner: EntranceBannerState) => void,
    onComplete: () => void
  ): void {
    this.queue = entries;
    this.onBanner = onBanner;
    this.onComplete = onComplete;
    this.currentIdx = -1;
    this.active = true;
    this.advanceNext(arena, audio);
  }

  public isActive(): boolean {
    return this.active;
  }

  public skip(arena: ArenaSystem, audio: AudioSystem): void {
    if (!this.active) return;
    // Snap all remaining entrants directly to their starting ring positions
    for (let i = Math.max(0, this.currentIdx); i < this.queue.length; i++) {
      this.placeInRingCorner(this.queue[i]);
    }
    this.finish(arena, audio);
  }

  private advanceNext(arena: ArenaSystem, audio: AudioSystem): void {
    this.currentIdx++;
    if (this.currentIdx >= this.queue.length) {
      this.finish(arena, audio);
      return;
    }

    const entry = this.queue[this.currentIdx];
    const p = entry.profile;
    const style = entry.styleOverride || p.entranceStyle;

    this.stageTimer = 0;
    this.pyroFired = false;
    this.ringEntryDone = false;

    // Position wrestler(s) at top of entrance ramp
    entry.character.root.visible = true;
    entry.character.root.position.set(entry.partnerCharacter ? -0.7 : 0, 0.48, -19.2);
    entry.character.root.rotation.set(0, 0, 0);

    if (entry.partnerCharacter) {
      entry.partnerCharacter.root.visible = true;
      entry.partnerCharacter.root.position.set(0.7, 0.48, -19.2);
      entry.partnerCharacter.root.rotation.set(0, 0, 0);
    }

    arena.setTitantron(p.name, p.nickname, p.entranceColors);
    arena.setCrowdExcitement(p.championship ? 0.95 : 0.72);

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
    });
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    arena: ArenaSystem,
    audio: AudioSystem,
    anim: AnimationSystem
  ): void {
    if (!this.active || this.currentIdx < 0 || this.currentIdx >= this.queue.length) return;
    const entry = this.queue[this.currentIdx];
    const p = entry.profile;
    const style = entry.styleOverride || p.entranceStyle;

    this.stageTimer += dt;
    const t = this.stageTimer;
    const walkClip = this.getStyleClip(style);

    // Phase 1 (0.0 - 1.4s): Stage Reveal & Pyro Blast
    if (t < 1.4) {
      if (t > 0.35 && !this.pyroFired) {
        this.pyroFired = true;
        arena.triggerPyro(p.pyroType, -18.5);
        void audio.playOneShot('pyro_boom', 'sfx', 0.85);
      }
      anim.applyPose(entry.character, 'entrance_pose', elapsed, 0.5, 0.2, p.gender === 'female');
      if (entry.partnerCharacter) {
        anim.applyPose(entry.partnerCharacter, 'entrance_pose', elapsed, 0.5, 0.2, entry.partnerProfile?.gender === 'female');
      }
      // Dramatic low-angle stage hero camera
      camera.position.lerp(new THREE.Vector3(2.2, 1.9, -15.2), Math.min(1, dt * 4.5));
      camera.lookAt(0, 1.55, -19.2);
    }
    // Phase 2 (1.4 - 4.4s): Walk / Sprint Down Entrance Ramp Toward Ring
    else if (t < 4.4) {
      const prog = (t - 1.4) / 3.0;
      const z = THREE.MathUtils.lerp(-19.2, -5.2, prog);
      const y = prog < 0.15 ? THREE.MathUtils.lerp(0.48, 0.22, prog / 0.15) : 0.22;
      entry.character.root.position.set(entry.partnerCharacter ? -0.68 : 0, y, z);
      anim.applyPose(entry.character, walkClip, elapsed, prog, 0.22, p.gender === 'female');
      if (entry.partnerCharacter) {
        entry.partnerCharacter.root.position.set(0.68, y, z);
        anim.applyPose(entry.partnerCharacter, walkClip, elapsed, prog, 0.22, entry.partnerProfile?.gender === 'female');
      }
      // Tracking broadcast camera sweeping alongside ramp
      const camX = style === 'female_superstar' || style === 'champion' ? Math.sin(prog * Math.PI) * 3.4 : 2.9;
      camera.position.lerp(new THREE.Vector3(camX, 2.05, z + 3.8), Math.min(1, dt * 5.0));
      camera.lookAt(0, 1.35, z);
    }
    // Phase 3 (4.4 - 6.2s): Ring Entry & Turnbuckle Celebration
    else if (t < this.durationPerEntrance) {
      if (!this.ringEntryDone) {
        this.ringEntryDone = true;
        this.placeInRingCorner(entry);
        arena.triggerPyro(p.pyroType, -RING_HALF - 0.8);
        audio.playCrowdReaction(p.alignment === 'heel' ? 'boo' : 'cheer');
      }
      anim.applyPose(entry.character, 'entrance_pose', elapsed, 0.5, 0.22, p.gender === 'female');
      if (entry.partnerCharacter) {
        anim.applyPose(entry.partnerCharacter, 'entrance_pose', elapsed, 0.5, 0.22, entry.partnerProfile?.gender === 'female');
      }
      const pos = entry.character.root.position;
      camera.position.lerp(new THREE.Vector3(pos.x * 0.4 + 2.8, RING_DECK_Y + 2.1, pos.z + 3.4), Math.min(1, dt * 4.0));
      camera.lookAt(pos.x, RING_DECK_Y + 1.4, pos.z);
    } else {
      this.advanceNext(arena, audio);
    }
  }

  private getStyleClip(style: EntranceStyle): AnimClipName {
    switch (style) {
      case 'champion':
        return 'entrance_champion';
      case 'heavyweight':
        return 'entrance_heavyweight';
      case 'high_energy':
        return 'entrance_high_energy';
      case 'technical':
        return 'entrance_technical';
      case 'female_superstar':
        return 'entrance_female';
      case 'tag_team':
        return 'entrance_tag';
    }
  }

  private placeInRingCorner(entry: EntranceEntry): void {
    const spots: Array<[number, number, number]> = [
      [-1.7, -0.4, Math.PI / 2],
      [1.7, 0.4, -Math.PI / 2],
      [0.0, -1.8, 0],
      [0.0, 1.8, Math.PI],
      [-1.9, 1.5, Math.PI * 0.75],
      [1.9, -1.5, -Math.PI * 0.25],
    ];
    const s = spots[entry.targetCornerIndex % spots.length];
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

  private finish(arena: ArenaSystem, audio: AudioSystem): void {
    this.active = false;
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
    arena.setTitantron('IRON CROWN', 'LIVE IN ACTION', ['#d4af37', '#b91c1c']);
    this.onComplete?.();
  }
}
