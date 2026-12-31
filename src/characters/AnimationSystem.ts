import type { CharacterInstance } from './CharacterSystem';

export type AnimClipName =
  | 'idle'
  | 'menu_idle'
  | 'walk'
  | 'run'
  | 'step_climb'
  | 'rope_enter'
  | 'block'
  | 'strike_punch'
  | 'strike_kick'
  | 'strike_elbow'
  | 'strike_knee'
  | 'strike_clothesline'
  | 'aerial_dropkick'
  | 'aerial_dive'
  | 'aerial_springboard'
  | 'corner_splash'
  | 'grapple_bodyslam'
  | 'grapple_suplex'
  | 'grapple_german_suplex'
  | 'grapple_ddt'
  | 'grapple_neckbreaker'
  | 'grapple_spinebuster'
  | 'grapple_powerbomb'
  | 'grapple_chokeslam'
  | 'grapple_irish_whip'
  | 'finisher_powerbomb'
  | 'finisher_spear'
  | 'double_team_slam'
  | 'submission_apply'
  | 'submission_trapped'
  | 'weapon_swing'
  | 'kendo_swing'
  | 'sledgehammer_swing'
  | 'weapon_carry'
  | 'ladder_climb'
  | 'cage_climb'
  | 'pin_cover'
  | 'pin_pinned'
  | 'kickout'
  | 'reversal'
  | 'hit_stagger'
  | 'knockdown_back'
  | 'victim_slammed'
  | 'victim_suplexed'
  | 'victim_ddt'
  | 'victim_powerbombed'
  | 'whip_run'
  | 'getup'
  | 'taunt'
  | 'victory'
  | 'ref_count'
  | 'ref_slide_count'
  | 'ref_raise_hand'
  | 'entrance_champion'
  | 'entrance_heavyweight'
  | 'entrance_high_energy'
  | 'entrance_technical'
  | 'entrance_female'
  | 'entrance_tag'
  | 'entrance_pose'
  | 'stage_dance'
  | 'cheerleader_routine';

interface BonePose {
  rx?: number;
  ry?: number;
  rz?: number;
  dy?: number;
  dz?: number;
}

type PoseFrame = Record<string, BonePose>;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smooth(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * 29-bone procedural skeletal animation blender (23 body + 6 hand/finger grip bones)
 * for MakeHuman game_engine rigs. Includes fist clenching, grapple grips, kendo/sledgehammer
 * swings, sliding referee pinfall, cheerleader pompom choreography, and 6 entrance styles.
 */
export class AnimationSystem {
  public applyPose(
    char: CharacterInstance,
    clip: AnimClipName,
    timeSec: number,
    clipProgress: number,
    blendRate: number,
    isFemale = false
  ): void {
    const pose = this.evaluateClip(clip, timeSec, Math.max(0, Math.min(1, clipProgress)), isFemale);
    const alpha = Math.min(1, Math.max(0.08, blendRate));

    // Automatic closed fist / grapple grip finger curl on combat poses
    const clench =
      clip.startsWith('strike_') ||
      clip.startsWith('grapple_') ||
      clip.startsWith('finisher_') ||
      clip === 'block' ||
      clip === 'idle' ||
      clip === 'weapon_swing' ||
      clip === 'kendo_swing' ||
      clip === 'sledgehammer_swing' ||
      clip === 'weapon_carry'
        ? 0.95
        : clip === 'taunt' || clip === 'victory'
          ? 0.72
          : 0.25;

    for (const [boneName, bone] of Object.entries(char.bones)) {
      let tx = pose[boneName]?.rx ?? 0;
      let ty = pose[boneName]?.ry ?? 0;
      let tz = pose[boneName]?.rz ?? 0;

      // Drive the 6 articulated hand/finger grip bones
      if (boneName.startsWith('index_01') || boneName.startsWith('middle_01')) {
        tz += (boneName.endsWith('_l') ? -1 : 1) * clench * 0.85;
      } else if (boneName.startsWith('thumb_01')) {
        ty += (boneName.endsWith('_l') ? 1 : -1) * clench * 0.45;
      }

      bone.rotation.x = lerp(bone.rotation.x, tx, alpha);
      bone.rotation.y = lerp(bone.rotation.y, ty, alpha);
      bone.rotation.z = lerp(bone.rotation.z, tz, alpha);

      const basePos = char.baseBonePos[boneName];
      if (basePos) {
        const targetY = basePos.y + (pose[boneName]?.dy ?? 0);
        const targetZ = basePos.z + (pose[boneName]?.dz ?? 0);
        bone.position.y = lerp(bone.position.y, targetY, alpha);
        bone.position.z = lerp(bone.position.z, targetZ, alpha);
      }
    }
  }

  private evaluateClip(clip: AnimClipName, t: number, p: number, isFemale: boolean): PoseFrame {
    // Mathematically verified athletic fighting guard: bent knees, shoulders down, fists raised near chin
    const guard: PoseFrame = {
      pelvis: { dy: -0.055, rx: 0.08, ry: -0.14 },
      spine_01: { rx: 0.07 },
      spine_02: { rx: 0.06, ry: 0.10 },
      spine_03: { rx: 0.04 },
      head: { rx: -0.10, ry: 0.05 },
      upperarm_l: { rx: -0.52, ry: -0.32, rz: -0.58 },
      lowerarm_l: { rx: -1.08, ry: -0.62, rz: 0.22 },
      upperarm_r: { rx: -0.58, ry: 0.34, rz: 0.58 },
      lowerarm_r: { rx: -1.16, ry: 0.66, rz: -0.22 },
      thigh_l: { rx: -0.24, rz: 0.06 },
      calf_l: { rx: 0.32 },
      foot_l: { rx: -0.08 },
      thigh_r: { rx: 0.12, rz: -0.06 },
      calf_r: { rx: 0.22 },
      foot_r: { rx: -0.08 },
    };

    switch (clip) {
      case 'menu_idle': {
        // Confident, relaxed natural superstar stance (arms comfortably at sides with slight elbow bend — ZERO A-pose)
        const breath = Math.sin(t * 2.2);
        const shift = Math.sin(t * 1.1) * 0.04;
        return {
          pelvis: { dy: -0.02 + Math.abs(breath) * 0.008, rx: 0.02, ry: -0.08 + shift },
          spine_01: { rx: 0.02, ry: -shift * 0.5 },
          spine_02: { rx: -0.02 + breath * 0.015, ry: 0.06 },
          head: { rx: -0.02, ry: 0.06 + Math.sin(t * 0.8) * 0.08 },
          upperarm_l: { rx: -0.14 + breath * 0.03, ry: -0.12, rz: -0.68 },
          lowerarm_l: { rx: -0.44, ry: -0.42, rz: 0.06 },
          upperarm_r: { rx: -0.18 - breath * 0.03, ry: 0.12, rz: 0.68 },
          lowerarm_r: { rx: -0.48, ry: 0.42, rz: -0.06 },
          thigh_l: { rx: -0.08, rz: 0.06 },
          calf_l: { rx: 0.12 },
          foot_l: { rx: -0.04 },
          thigh_r: { rx: 0.04, rz: -0.06 },
          calf_r: { rx: 0.08 },
          foot_r: { rx: -0.04 },
        };
      }

      case 'idle': {
        const breath = Math.sin(t * 2.8);
        const bob = Math.sin(t * 5.6) * 0.014;
        return {
          ...guard,
          pelvis: { dy: -0.055 + bob, rx: 0.08, ry: -0.14 + breath * 0.04 },
          spine_02: { rx: 0.06 + breath * 0.025, ry: 0.10 },
          upperarm_l: { rx: -0.52 + breath * 0.05, ry: -0.32, rz: -0.58 },
          lowerarm_l: { rx: -1.06, ry: -0.62, rz: 0.22 },
          upperarm_r: { rx: -0.58 - breath * 0.05, ry: 0.34, rz: 0.58 },
          lowerarm_r: { rx: -1.14, ry: 0.66, rz: -0.22 },
        };
      }

      case 'walk': {
        const cyc = Math.sin(t * 6.5);
        const cyc2 = Math.cos(t * 6.5);
        const swagger = isFemale ? 0.11 : 0.07;
        return {
          pelvis: { dy: -0.025 + Math.abs(cyc2) * 0.025, ry: cyc * swagger, rz: cyc * (isFemale ? 0.045 : 0.022) },
          spine_01: { rx: 0.05, ry: -cyc * 0.08 },
          spine_03: { ry: -cyc * 0.07 },
          upperarm_l: { rx: cyc * 0.38 - 0.06, ry: -0.08, rz: -0.70 },
          lowerarm_l: { rx: -0.36 - Math.max(0, -cyc) * 0.22, ry: -0.38, rz: 0.05 },
          upperarm_r: { rx: -cyc * 0.38 - 0.06, ry: 0.08, rz: 0.70 },
          lowerarm_r: { rx: -0.36 - Math.max(0, cyc) * 0.22, ry: 0.38, rz: -0.05 },
          thigh_l: { rx: -cyc * 0.42 - 0.06 },
          calf_l: { rx: Math.max(0.06, cyc * 0.54 + 0.16) },
          thigh_r: { rx: cyc * 0.42 - 0.06 },
          calf_r: { rx: Math.max(0.06, -cyc * 0.54 + 0.16) },
        };
      }

      case 'step_climb': {
        const cyc = Math.sin(t * 7.5);
        return {
          pelvis: { dy: -0.04 + Math.abs(cyc) * 0.04, rx: 0.14, ry: cyc * 0.08 },
          spine_02: { rx: 0.10 },
          upperarm_l: { rx: cyc * 0.42 - 0.2, ry: -0.15, rz: -0.64 },
          lowerarm_l: { rx: -0.55, ry: -0.45, rz: 0.08 },
          upperarm_r: { rx: -cyc * 0.42 - 0.2, ry: 0.15, rz: 0.64 },
          lowerarm_r: { rx: -0.55, ry: 0.45, rz: -0.08 },
          thigh_l: { rx: -Math.max(0, cyc) * 0.85 - 0.12 },
          calf_l: { rx: Math.max(0.15, Math.max(0, cyc) * 1.05 + 0.22) },
          thigh_r: { rx: -Math.max(0, -cyc) * 0.85 - 0.12 },
          calf_r: { rx: Math.max(0.15, Math.max(0, -cyc) * 1.05 + 0.22) },
        };
      }

      case 'rope_enter': {
        // Athletic duck/step through middle and top ring ropes
        const duck = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: -0.22 * duck, rx: 0.42 * duck, ry: 0.15 * duck },
          spine_02: { rx: 0.28 * duck },
          head: { rx: -0.22 * duck },
          upperarm_l: { rx: -0.65, ry: -0.25, rz: -0.42 },
          lowerarm_l: { rx: -0.65, ry: -0.45, rz: 0.15 },
          upperarm_r: { rx: -0.95 * duck - 0.2, ry: 0.25, rz: 0.42 },
          lowerarm_r: { rx: -0.45, ry: 0.35, rz: -0.15 },
          thigh_l: { rx: -0.68 * duck - 0.15 },
          calf_l: { rx: 0.78 * duck + 0.18 },
          thigh_r: { rx: 0.24 * duck - 0.1 },
          calf_r: { rx: 0.38 * duck + 0.14 },
        };
      }

      case 'run':
      case 'whip_run': {
        const cyc = Math.sin(t * 11.5);
        const cyc2 = Math.cos(t * 11.5);
        return {
          pelvis: { dy: -0.06 + Math.abs(cyc2) * 0.045, rx: 0.22, ry: cyc * 0.14 },
          spine_01: { rx: 0.14, ry: -cyc * 0.12 },
          spine_02: { rx: 0.08 },
          head: { rx: -0.22 },
          upperarm_l: { rx: cyc * 0.78 - 0.12, ry: -0.14, rz: -0.64 },
          lowerarm_l: { rx: -0.95, ry: -0.52, rz: 0.14 },
          upperarm_r: { rx: -cyc * 0.78 - 0.12, ry: 0.14, rz: 0.64 },
          lowerarm_r: { rx: -0.95, ry: 0.52, rz: -0.14 },
          thigh_l: { rx: -cyc * 0.78 - 0.14 },
          calf_l: { rx: Math.max(0.12, cyc * 0.95 + 0.35) },
          thigh_r: { rx: cyc * 0.78 - 0.14 },
          calf_r: { rx: Math.max(0.12, -cyc * 0.95 + 0.35) },
        };
      }

      case 'block': {
        return {
          ...guard,
          pelvis: { dy: -0.10, rx: 0.14, ry: -0.18 },
          spine_02: { rx: 0.12 },
          upperarm_l: { rx: -0.82, ry: -0.45, rz: -0.46 },
          lowerarm_l: { rx: -1.35, ry: -0.78, rz: 0.28 },
          upperarm_r: { rx: -0.82, ry: 0.45, rz: 0.46 },
          lowerarm_r: { rx: -1.35, ry: 0.78, rz: -0.28 },
          thigh_l: { rx: -0.34 },
          calf_l: { rx: 0.46 },
          thigh_r: { rx: 0.18 },
          calf_r: { rx: 0.32 },
        };
      }

      case 'strike_punch': {
        const thrust = Math.sin(p * Math.PI);
        return {
          ...guard,
          pelvis: { dy: -0.06, rx: 0.12, ry: -0.25 + thrust * 0.65, dz: thrust * 0.16 },
          spine_02: { rx: 0.08, ry: thrust * 0.42 },
          upperarm_r: { rx: lerp(-0.5, -1.42, thrust), ry: -0.25, rz: lerp(0.5, 0.1, thrust) },
          lowerarm_r: { ry: lerp(-1.0, -0.15, thrust) },
        };
      }

      case 'strike_elbow': {
        const swing = Math.sin(p * Math.PI);
        return {
          ...guard,
          pelvis: { dy: -0.06, rx: 0.14, ry: 0.35 - swing * 0.95, dz: swing * 0.2 },
          spine_02: { ry: -swing * 0.52 },
          upperarm_r: { rx: -1.25, ry: -swing * 0.75, rz: 0.55 - swing * 0.4 },
          lowerarm_r: { ry: -1.45 },
        };
      }

      case 'strike_kick': {
        const k = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: -0.04, rx: -0.18 * k, ry: -0.42 * k, rz: 0.22 * k },
          spine_02: { rx: -0.12 * k, ry: 0.30 * k },
          upperarm_l: { rx: -0.4, ry: 0.4, rz: -0.4 },
          upperarm_r: { rx: -0.4, ry: -0.4, rz: 0.4 },
          thigh_r: { rx: -1.42 * k, rz: -0.25 * k },
          calf_r: { rx: lerp(0.95, 0.08, k) },
          thigh_l: { rx: -0.12 },
          calf_l: { rx: 0.22 },
        };
      }

      case 'strike_knee': {
        const k = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: 0.18 * k, rx: -0.12 * k, dz: 0.22 * k },
          spine_02: { rx: 0.18 * k },
          upperarm_l: { rx: -0.6, ry: 0.45, rz: -0.4 },
          upperarm_r: { rx: -0.6, ry: -0.45, rz: 0.4 },
          thigh_r: { rx: -1.35 * k },
          calf_r: { rx: 1.45 * k },
          thigh_l: { rx: 0.28 * k },
          calf_l: { rx: 0.35 * k },
        };
      }

      case 'strike_clothesline':
      case 'corner_splash': {
        const s = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: -0.08 + s * 0.14, rx: 0.25 * s, ry: -0.4 + s * 0.9, dz: s * 0.32 },
          spine_02: { rx: 0.12, ry: s * 0.45 },
          upperarm_r: { rx: -1.45 * s - 0.2, ry: -0.4 * s, rz: 0.65 * s },
          lowerarm_r: { ry: -0.2 },
          upperarm_l: { rx: -0.4, rz: -0.5 },
          thigh_l: { rx: -0.45 * s },
          calf_l: { rx: 0.45 * s },
          thigh_r: { rx: 0.35 * s },
        };
      }

      case 'aerial_dropkick':
      case 'aerial_springboard': {
        const air = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: 0.52 * air, rx: -1.15 * air, dz: 0.35 * air },
          spine_02: { rx: 0.35 * air },
          upperarm_l: { rx: -0.4, rz: 0.75 * air },
          upperarm_r: { rx: -0.4, rz: -0.75 * air },
          thigh_l: { rx: -0.95 * air },
          calf_l: { rx: 0.12 },
          thigh_r: { rx: -0.95 * air },
          calf_r: { rx: 0.12 },
        };
      }

      case 'aerial_dive': {
        const air = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: 1.05 * air, rx: 1.25 * air, dz: 0.42 * air },
          spine_02: { rx: -0.25 * air },
          upperarm_l: { rx: -0.6, rz: 0.9 * air },
          upperarm_r: { rx: -1.1 * air, rz: -0.8 * air },
          thigh_l: { rx: 0.25 * air },
          calf_l: { rx: 0.65 * air },
          thigh_r: { rx: 0.25 * air },
          calf_r: { rx: 0.65 * air },
        };
      }

      case 'grapple_bodyslam':
      case 'grapple_spinebuster':
      case 'double_team_slam': {
        const lift = p < 0.55 ? smooth(p / 0.55) : 1 - smooth((p - 0.55) / 0.45);
        const slam = p > 0.55 ? smooth((p - 0.55) / 0.35) : 0;
        return {
          pelvis: { dy: -0.14 + lift * 0.22 - slam * 0.28, rx: 0.18 + slam * 0.55, ry: lift * 0.4 - slam * 0.35 },
          spine_02: { rx: -0.15 * lift + 0.35 * slam },
          upperarm_l: { rx: -1.1 - lift * 0.65 + slam * 0.7, ry: 0.45, rz: -0.25 },
          lowerarm_l: { ry: 0.85 },
          upperarm_r: { rx: -1.1 - lift * 0.65 + slam * 0.7, ry: -0.45, rz: 0.25 },
          lowerarm_r: { ry: -0.85 },
          thigh_l: { rx: -0.45 - slam * 0.4 },
          calf_l: { rx: 0.55 + slam * 0.45 },
          thigh_r: { rx: -0.35 - slam * 0.3 },
          calf_r: { rx: 0.45 + slam * 0.4 },
        };
      }

      case 'grapple_suplex':
      case 'grapple_german_suplex': {
        const arch = p < 0.6 ? smooth(p / 0.6) : 1 - smooth((p - 0.6) / 0.4);
        const bridge = p > 0.45 ? Math.sin(((p - 0.45) / 0.55) * Math.PI) : 0;
        return {
          pelvis: { dy: -0.08 - bridge * 0.45, rx: -0.35 * arch - 1.15 * bridge },
          spine_01: { rx: -0.35 * arch - 0.25 * bridge },
          spine_02: { rx: -0.35 * arch },
          head: { rx: -0.28 * arch },
          upperarm_l: { rx: -1.4 * arch, ry: 0.4, rz: -0.18 },
          lowerarm_l: { ry: 0.9 },
          upperarm_r: { rx: -1.4 * arch, ry: -0.4, rz: 0.18 },
          lowerarm_r: { ry: -0.9 },
          thigh_l: { rx: -0.35 + bridge * 0.5 },
          calf_l: { rx: 0.45 + bridge * 0.55 },
          thigh_r: { rx: -0.35 + bridge * 0.5 },
          calf_r: { rx: 0.45 + bridge * 0.55 },
        };
      }

      case 'grapple_powerbomb':
      case 'finisher_powerbomb': {
        const lift = p < 0.58 ? smooth(p / 0.58) : 1;
        const drop = p > 0.58 ? smooth((p - 0.58) / 0.26) : 0;
        return {
          pelvis: { dy: -0.12 + lift * 0.12 - drop * 0.48, rx: 0.12 - lift * 0.22 + drop * 0.68 },
          spine_02: { rx: -0.22 * lift + 0.48 * drop },
          upperarm_l: { rx: -1.8 * lift + 1.35 * drop, ry: 0.35, rz: 0.3 * lift - 0.5 * drop },
          lowerarm_l: { ry: 0.5 },
          upperarm_r: { rx: -1.8 * lift + 1.35 * drop, ry: -0.35, rz: -0.3 * lift + 0.5 * drop },
          lowerarm_r: { ry: -0.5 },
          thigh_l: { rx: -0.35 - drop * 0.65 },
          calf_l: { rx: 0.42 + drop * 0.72 },
          thigh_r: { rx: -0.35 - drop * 0.65 },
          calf_r: { rx: 0.42 + drop * 0.72 },
        };
      }

      case 'grapple_chokeslam': {
        const rise = p < 0.52 ? smooth(p / 0.52) : 1;
        const slam = p > 0.52 ? smooth((p - 0.52) / 0.28) : 0;
        return {
          pelvis: { dy: -0.05 + rise * 0.08 - slam * 0.25, rx: slam * 0.42, ry: -0.25 + slam * 0.4 },
          spine_02: { rx: -0.15 * rise + 0.35 * slam },
          upperarm_r: { rx: -2.15 * rise + 1.65 * slam, rz: -0.18 },
          upperarm_l: { rx: -0.45, rz: -0.45 },
          thigh_l: { rx: -0.2 - slam * 0.45 },
          calf_l: { rx: 0.25 + slam * 0.55 },
          thigh_r: { rx: 0.15 - slam * 0.35 },
          calf_r: { rx: 0.2 + slam * 0.45 },
        };
      }

      case 'grapple_ddt':
      case 'grapple_neckbreaker': {
        const drop = p < 0.4 ? smooth(p / 0.4) * 0.3 : smooth((p - 0.4) / 0.35);
        return {
          pelvis: { dy: -0.08 - drop * 0.58, rx: -1.15 * drop, ry: 0.35 * drop },
          spine_02: { rx: 0.25 * (1 - drop) },
          upperarm_l: { rx: -1.0, ry: 0.6, rz: -0.2 },
          lowerarm_l: { ry: 1.0 },
          upperarm_r: { rx: -1.0, ry: -0.6, rz: 0.2 },
          lowerarm_r: { ry: -1.0 },
          thigh_l: { rx: -0.35 * drop },
          calf_l: { rx: 0.25 },
          thigh_r: { rx: -0.25 * drop },
          calf_r: { rx: 0.25 },
        };
      }

      case 'grapple_irish_whip': {
        const whip = Math.sin(p * Math.PI);
        return {
          ...guard,
          pelvis: { dy: -0.06, ry: -0.45 + whip * 1.15 },
          spine_02: { ry: whip * 0.55 },
          upperarm_l: { rx: -1.0, ry: 0.3, rz: -0.25 + whip * 0.4 },
          upperarm_r: { rx: -1.0, ry: -0.3, rz: 0.25 + whip * 0.4 },
        };
      }

      case 'finisher_spear': {
        const charge = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: -0.28 * charge, rx: 1.05 * charge, dz: 0.48 * charge },
          spine_02: { rx: 0.28 * charge },
          head: { rx: -0.35 * charge },
          upperarm_l: { rx: -1.0 * charge, ry: 0.45, rz: -0.3 },
          upperarm_r: { rx: -1.0 * charge, ry: -0.45, rz: 0.3 },
          thigh_l: { rx: 0.55 * charge },
          calf_l: { rx: 0.45 * charge },
          thigh_r: { rx: -0.35 * charge },
          calf_r: { rx: 0.65 * charge },
        };
      }

      case 'weapon_carry': {
        return {
          ...guard,
          upperarm_r: { rx: -0.95, ry: -0.35, rz: 0.35 },
          lowerarm_r: { ry: -0.75 },
          upperarm_l: { rx: -0.85, ry: 0.35, rz: -0.35 },
          lowerarm_l: { ry: 0.75 },
        };
      }

      case 'weapon_swing':
      case 'sledgehammer_swing': {
        const sw = Math.sin(p * Math.PI);
        const heavy = clip === 'sledgehammer_swing' ? 1.25 : 1.0;
        return {
          pelvis: { dy: -0.06, rx: 0.16 * heavy, ry: -0.55 + sw * 1.25, dz: sw * 0.24 },
          spine_02: { ry: sw * 0.58 },
          upperarm_l: { rx: -1.9 * heavy + sw * 1.65, ry: 0.3, rz: -0.15 },
          lowerarm_l: { ry: 0.45 },
          upperarm_r: { rx: -1.9 * heavy + sw * 1.65, ry: -0.3, rz: 0.15 },
          lowerarm_r: { ry: -0.45 },
        };
      }

      case 'kendo_swing': {
        const sw = Math.sin(p * Math.PI);
        return {
          ...guard,
          pelvis: { dy: -0.05, rx: 0.10, ry: -0.75 + sw * 1.5, dz: sw * 0.22 },
          spine_02: { ry: sw * 0.7 },
          upperarm_r: { rx: -1.25, ry: -0.8 + sw * 1.6, rz: 0.35 },
          lowerarm_r: { ry: -0.35 },
        };
      }

      case 'ladder_climb':
      case 'cage_climb': {
        const cl = Math.sin(t * 7.2);
        return {
          pelvis: { dy: 0.05, rx: 0.08 },
          upperarm_l: { rx: -2.0 + cl * 0.45, rz: 0.15 },
          lowerarm_l: { ry: 0.55 },
          upperarm_r: { rx: -2.0 - cl * 0.45, rz: -0.15 },
          lowerarm_r: { ry: -0.55 },
          thigh_l: { rx: -0.65 - cl * 0.42 },
          calf_l: { rx: 0.85 + cl * 0.38 },
          thigh_r: { rx: -0.65 + cl * 0.42 },
          calf_r: { rx: 0.85 - cl * 0.38 },
        };
      }

      case 'submission_apply': {
        const strain = Math.sin(t * 14.0) * 0.06;
        return {
          pelvis: { dy: -0.52, rx: 0.45, ry: strain },
          spine_02: { rx: 0.32 + strain },
          upperarm_l: { rx: -1.2, ry: 0.55, rz: -0.25 },
          lowerarm_l: { ry: 1.1 },
          upperarm_r: { rx: -1.2, ry: -0.55, rz: 0.25 },
          lowerarm_r: { ry: -1.1 },
          thigh_l: { rx: -0.95, rz: 0.35 },
          calf_l: { rx: 1.55 },
          thigh_r: { rx: -0.95, rz: -0.35 },
          calf_r: { rx: 1.55 },
        };
      }

      case 'submission_trapped': {
        const struggle = Math.sin(t * 16.0) * 0.18;
        return {
          pelvis: { dy: -0.76, rx: 1.48 },
          spine_02: { rx: -0.28 + struggle * 0.3 },
          head: { rx: -0.35, ry: struggle },
          upperarm_l: { rx: -0.6 + struggle, rz: 0.55 },
          upperarm_r: { rx: -0.6 - struggle, rz: -0.55 },
          thigh_l: { rx: 0.15 + struggle * 0.4 },
          calf_l: { rx: 0.45 },
          thigh_r: { rx: 0.15 - struggle * 0.4 },
          calf_r: { rx: 0.45 },
        };
      }

      case 'pin_cover': {
        return {
          pelvis: { dy: -0.62, rx: 1.15 },
          spine_02: { rx: 0.25 },
          upperarm_l: { rx: -1.0, ry: 0.4, rz: -0.25 },
          upperarm_r: { rx: -1.0, ry: -0.4, rz: 0.25 },
          thigh_l: { rx: -0.75, rz: 0.28 },
          calf_l: { rx: 1.25 },
          thigh_r: { rx: -0.65, rz: -0.28 },
          calf_r: { rx: 1.15 },
        };
      }

      case 'pin_pinned':
      case 'knockdown_back': {
        const breathe = Math.sin(t * 4.0) * 0.04;
        return {
          pelvis: { dy: -0.82, rx: -1.52 },
          spine_02: { rx: 0.05 + breathe },
          head: { rx: 0.15, ry: 0.18 },
          upperarm_l: { rx: -0.15, rz: 0.45 },
          upperarm_r: { rx: -0.15, rz: -0.45 },
          thigh_l: { rx: -0.08, rz: 0.12 },
          calf_l: { rx: 0.16 },
          thigh_r: { rx: -0.08, rz: -0.12 },
          calf_r: { rx: 0.16 },
        };
      }

      case 'kickout': {
        const k = Math.sin(p * Math.PI);
        return {
          pelvis: { dy: -0.78 + k * 0.22, rx: -1.48 + k * 0.55, rz: k * 0.35 },
          spine_02: { rx: k * 0.45 },
          upperarm_l: { rx: -1.2 * k, rz: 0.7 * k },
          upperarm_r: { rx: -1.2 * k, rz: -0.7 * k },
          thigh_l: { rx: -0.65 * k },
          calf_l: { rx: 0.8 * k },
        };
      }

      case 'victim_slammed':
      case 'victim_suplexed':
      case 'victim_powerbombed': {
        const lift = p < 0.55 ? smooth(p / 0.55) : 1 - smooth((p - 0.55) / 0.3);
        const down = p > 0.65 ? smooth((p - 0.65) / 0.35) : 0;
        const flip = clip === 'victim_suplexed' ? -2.8 : -1.55;
        return {
          pelvis: { dy: lift * 0.95 - down * 0.82, rx: lift * flip - down * 1.52 },
          upperarm_l: { rx: -0.4, rz: 0.85 },
          upperarm_r: { rx: -0.4, rz: -0.85 },
          thigh_l: { rx: -0.35 * lift },
          calf_l: { rx: 0.6 * lift },
          thigh_r: { rx: -0.35 * lift },
          calf_r: { rx: 0.6 * lift },
        };
      }

      case 'victim_ddt': {
        const drop = smooth(p);
        return {
          pelvis: { dy: -0.78 * drop, rx: 1.52 * drop },
          spine_02: { rx: 0.35 * (1 - drop) },
          upperarm_l: { rx: -0.4, rz: 0.6 },
          upperarm_r: { rx: -0.4, rz: -0.6 },
        };
      }

      case 'hit_stagger': {
        const s = Math.sin(p * Math.PI);
        return {
          ...guard,
          pelvis: { dy: -0.06, rx: -0.22 * s, ry: 0.25 * s, dz: -0.18 * s },
          spine_02: { rx: -0.28 * s },
          head: { rx: -0.38 * s, ry: 0.3 * s },
        };
      }

      case 'reversal': {
        const s = Math.sin(p * Math.PI);
        return {
          ...guard,
          pelvis: { dy: -0.12 * s, ry: 0.85 * s },
          spine_02: { ry: -0.4 * s },
          upperarm_l: { rx: -1.15 * s, ry: 0.45, rz: 0.25 },
          upperarm_r: { rx: -1.15 * s, ry: -0.45, rz: -0.25 },
        };
      }

      case 'getup': {
        const g = smooth(p);
        return {
          pelvis: { dy: lerp(-0.80, -0.05, g), rx: lerp(-1.45, 0.08, g) },
          spine_02: { rx: lerp(0.35, 0.06, g) },
          thigh_l: { rx: lerp(-0.9, -0.2, g) },
          calf_l: { rx: lerp(1.2, 0.3, g) },
          thigh_r: { rx: lerp(-0.6, 0.1, g) },
          calf_r: { rx: lerp(0.9, 0.2, g) },
        };
      }

      case 'taunt':
      case 'victory':
      case 'entrance_pose': {
        // Athletic bent-elbow raised fists / champion flex (NO stiff T-pose!)
        const wave = Math.sin(t * 3.8) * 0.08;
        return {
          pelvis: { dy: -0.01, rx: -0.05 },
          spine_02: { rx: -0.08 },
          head: { rx: -0.10, ry: Math.sin(t * 1.4) * 0.14 },
          upperarm_l: { rx: -0.48, ry: -0.22, rz: 1.35 + wave },
          lowerarm_l: { rx: -0.58, ry: -0.52, rz: 0.38 },
          upperarm_r: { rx: -0.48, ry: 0.22, rz: -1.35 - wave },
          lowerarm_r: { rx: -0.58, ry: 0.52, rz: -0.38 },
          thigh_l: { rx: -0.10, rz: 0.08 },
          calf_l: { rx: 0.14 },
          thigh_r: { rx: -0.06, rz: -0.08 },
          calf_r: { rx: 0.10 },
        };
      }

      case 'ref_count':
      case 'ref_slide_count': {
        const slap = Math.abs(Math.sin(t * 4.8));
        const slideBias = clip === 'ref_slide_count' ? 0.22 : 0;
        return {
          pelvis: { dy: -0.62, rx: 1.08 + slideBias, dz: slideBias * 0.5 },
          spine_02: { rx: 0.32 },
          upperarm_r: { rx: -1.65 + slap * 1.25, rz: 0.25 },
          upperarm_l: { rx: -0.85, rz: -0.45 },
          thigh_l: { rx: -1.05, rz: 0.28 },
          calf_l: { rx: 1.65 },
          thigh_r: { rx: -1.05, rz: -0.28 },
          calf_r: { rx: 1.65 },
        };
      }

      case 'ref_raise_hand': {
        return {
          pelvis: { dy: 0, rx: 0 },
          upperarm_r: { rx: -0.35, ry: 0.15, rz: -1.45 },
          lowerarm_r: { rx: -0.35, ry: 0.42 },
          upperarm_l: { rx: -0.18, ry: -0.1, rz: -0.68 },
          lowerarm_l: { rx: -0.38, ry: -0.35 },
        };
      }

      case 'entrance_champion': {
        const cyc = Math.sin(t * 5.2);
        return {
          pelvis: { dy: -0.015 + Math.abs(Math.cos(t * 5.2)) * 0.02, rx: -0.03, ry: cyc * 0.07 },
          spine_02: { rx: -0.05, ry: -cyc * 0.06 },
          head: { rx: -0.05, ry: Math.sin(t * 1.5) * 0.22 },
          upperarm_l: { rx: cyc * 0.32 - 0.12, ry: -0.12, rz: -0.68 },
          lowerarm_l: { rx: -0.45, ry: -0.42, rz: 0.06 },
          upperarm_r: { rx: -0.45, ry: 0.18, rz: -1.22 + Math.sin(t * 2.4) * 0.18 },
          lowerarm_r: { rx: -0.52, ry: 0.48, rz: -0.25 },
          thigh_l: { rx: -cyc * 0.38 - 0.04 },
          calf_l: { rx: Math.max(0.06, cyc * 0.48 + 0.14) },
          thigh_r: { rx: cyc * 0.38 - 0.04 },
          calf_r: { rx: Math.max(0.06, -cyc * 0.48 + 0.14) },
        };
      }

      case 'entrance_heavyweight': {
        const cyc = Math.sin(t * 4.5);
        return {
          pelvis: { dy: -0.035, rx: 0.08, ry: cyc * 0.11, rz: cyc * 0.04 },
          spine_02: { rx: 0.08, ry: -cyc * 0.08 },
          upperarm_l: { rx: cyc * 0.30 - 0.10, ry: -0.12, rz: -0.64 },
          lowerarm_l: { rx: -0.46, ry: -0.42, rz: 0.06 },
          upperarm_r: { rx: -cyc * 0.30 - 0.10, ry: 0.12, rz: 0.64 },
          lowerarm_r: { rx: -0.46, ry: 0.42, rz: -0.06 },
          thigh_l: { rx: -cyc * 0.40, rz: 0.07 },
          calf_l: { rx: Math.max(0.06, cyc * 0.48 + 0.16) },
          thigh_r: { rx: cyc * 0.40, rz: -0.07 },
          calf_r: { rx: Math.max(0.06, -cyc * 0.48 + 0.16) },
        };
      }

      case 'entrance_high_energy': {
        const cyc = Math.sin(t * 9.0);
        const hop = Math.abs(Math.sin(t * 4.5)) * 0.09;
        return {
          pelvis: { dy: hop - 0.02, rx: 0.12, ry: cyc * 0.15 },
          spine_02: { ry: -cyc * 0.12 },
          upperarm_l: { rx: cyc * 0.65 - 0.25, ry: -0.16, rz: -0.58 },
          lowerarm_l: { rx: -0.95, ry: -0.50, rz: 0.12 },
          upperarm_r: { rx: -cyc * 0.65 - 0.25, ry: 0.16, rz: 0.58 },
          lowerarm_r: { rx: -0.95, ry: 0.50, rz: -0.12 },
          thigh_l: { rx: -cyc * 0.62 - 0.1 },
          calf_l: { rx: Math.max(0.1, cyc * 0.78 + 0.28) },
          thigh_r: { rx: cyc * 0.62 - 0.1 },
          calf_r: { rx: Math.max(0.1, -cyc * 0.78 + 0.28) },
        };
      }

      case 'entrance_technical': {
        const cyc = Math.sin(t * 6.0);
        return {
          pelvis: { dy: -0.02, ry: cyc * 0.06 },
          spine_02: { rx: 0.04, ry: -cyc * 0.05 },
          upperarm_l: { rx: cyc * 0.36 - 0.08, ry: -0.10, rz: -0.68 },
          lowerarm_l: { rx: -0.44, ry: -0.40, rz: 0.06 },
          upperarm_r: { rx: -cyc * 0.36 - 0.08, ry: 0.10, rz: 0.68 },
          lowerarm_r: { rx: -0.44, ry: 0.40, rz: -0.06 },
          thigh_l: { rx: -cyc * 0.42 },
          calf_l: { rx: Math.max(0.06, cyc * 0.50 + 0.14) },
          thigh_r: { rx: cyc * 0.42 },
          calf_r: { rx: Math.max(0.06, -cyc * 0.50 + 0.14) },
        };
      }

      case 'entrance_female': {
        const cyc = Math.sin(t * 5.8);
        return {
          pelvis: { dy: -0.01, ry: cyc * 0.14, rz: cyc * 0.065 },
          spine_02: { rx: -0.04, ry: -cyc * 0.10 },
          head: { rx: -0.04, ry: Math.sin(t * 2.0) * 0.18 },
          upperarm_l: { rx: cyc * 0.28 - 0.06, ry: -0.10, rz: -0.70 },
          lowerarm_l: { rx: -0.38, ry: -0.38, rz: 0.05 },
          upperarm_r: { rx: -cyc * 0.28 - 0.06, ry: 0.10, rz: 0.70 },
          lowerarm_r: { rx: -0.48, ry: 0.44, rz: -0.05 },
          thigh_l: { rx: -cyc * 0.40, rz: -0.04 },
          calf_l: { rx: Math.max(0.05, cyc * 0.46 + 0.14) },
          thigh_r: { rx: cyc * 0.40, rz: 0.04 },
          calf_r: { rx: Math.max(0.05, -cyc * 0.46 + 0.14) },
        };
      }

      case 'entrance_tag': {
        const cyc = Math.sin(t * 6.4);
        return {
          pelvis: { dy: Math.abs(Math.cos(t * 6.4)) * 0.025 - 0.015, ry: cyc * 0.10 },
          spine_02: { rx: 0.04, ry: -cyc * 0.08 },
          upperarm_l: { rx: -0.42, ry: -0.18, rz: 1.15 + cyc * 0.22 },
          lowerarm_l: { rx: -0.55, ry: -0.45, rz: 0.28 },
          upperarm_r: { rx: -cyc * 0.42 - 0.08, ry: 0.12, rz: 0.68 },
          lowerarm_r: { rx: -0.48, ry: 0.40, rz: -0.06 },
          thigh_l: { rx: -cyc * 0.44 },
          calf_l: { rx: Math.max(0.06, cyc * 0.52 + 0.15) },
          thigh_r: { rx: cyc * 0.44 },
          calf_r: { rx: Math.max(0.06, -cyc * 0.52 + 0.15) },
        };
      }

      case 'stage_dance':
      case 'cheerleader_routine': {
        const beat = Math.sin(t * 7.4);
        const beat2 = Math.cos(t * 3.7);
        const cheer = clip === 'cheerleader_routine';
        return {
          pelvis: { dy: Math.abs(beat) * (cheer ? 0.10 : 0.05), ry: beat2 * 0.24, rz: beat * 0.06 },
          spine_02: { ry: -beat2 * 0.20 },
          upperarm_l: { rx: -0.35, ry: -0.18, rz: (cheer ? 1.45 : 1.15) + beat * 0.35 },
          lowerarm_l: { rx: -0.42, ry: -0.38, rz: 0.25 },
          upperarm_r: { rx: -0.35, ry: 0.18, rz: (cheer ? -1.45 : -1.15) + beat * 0.35 },
          lowerarm_r: { rx: -0.42, ry: 0.38, rz: -0.25 },
          thigh_l: { rx: -0.22 + beat * 0.20 },
          calf_l: { rx: 0.28 },
          thigh_r: { rx: -0.22 - beat * 0.20 },
          calf_r: { rx: 0.28 },
        };
      }

      default:
        return guard;
    }
  }
}
