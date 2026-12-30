import type { MatchRules, WeaponEntity } from '../types/game';
import { ARENA_FLOOR_LIMIT, RING_DECK_Y, RING_HALF } from '../arenas/ArenaSystem';

export interface SpatialBody {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  inRing: boolean;
  onTopRope: boolean;
  climbingLadderId: string | null;
  climbingCage: boolean;
  climbHeight: number;
}

export interface CollisionEvent {
  type: 'rope_rebound' | 'barricade_hit' | 'ring_steps_hit' | 'announce_table_hit' | 'cage_hit' | 'table_break';
  bodyId: string;
  weaponId?: string;
}

export class PhysicsCollision {
  public weapons: WeaponEntity[] = [];

  public initWeaponsForMatch(rules: MatchRules): void {
    this.weapons = [];
    if (!rules.weaponsEnabled) return;

    // Ringside Steel Chairs
    this.weapons.push(
      {
        id: 'chair_1',
        type: 'chair',
        position: { x: -4.8, y: 0.04, z: 2.2 },
        rotationY: 0.4,
        durability: 4,
        broken: false,
        heldById: null,
        setupStanding: false,
        inRing: false,
      },
      {
        id: 'chair_2',
        type: 'chair',
        position: { x: 4.9, y: 0.04, z: -2.4 },
        rotationY: -0.6,
        durability: 4,
        broken: false,
        heldById: null,
        setupStanding: false,
        inRing: false,
      }
    );

    // Kendo Stick (bamboo splinter weapon — placed in ring for No-DQ/Hardcore, ringside otherwise)
    this.weapons.push({
      id: 'kendo_1',
      type: 'kendo_stick',
      position: !rules.disqualification ? { x: -2.2, y: RING_DECK_Y + 0.04, z: 2.1 } : { x: -4.5, y: 0.04, z: -0.4 },
      rotationY: 0.8,
      durability: 5,
      broken: false,
      heldById: null,
      setupStanding: false,
      inRing: !rules.disqualification,
    });

    // Heavy Sledgehammer (high KO risk)
    this.weapons.push({
      id: 'sledge_1',
      type: 'sledgehammer',
      position: !rules.disqualification ? { x: 2.3, y: RING_DECK_Y + 0.04, z: -2.1 } : { x: 4.6, y: 0.04, z: 3.1 },
      rotationY: -0.5,
      durability: 3,
      broken: false,
      heldById: null,
      setupStanding: false,
      inRing: !rules.disqualification,
    });

    // Tables
    this.weapons.push({
      id: 'table_1',
      type: 'table',
      position: rules.tableBreakWin ? { x: 1.75, y: RING_DECK_Y, z: 0.2 } : { x: -5.4, y: 0, z: -1.6 },
      rotationY: 0,
      durability: 1,
      broken: false,
      heldById: null,
      setupStanding: true,
      inRing: rules.tableBreakWin,
    });
    if (rules.tableBreakWin) {
      this.weapons.push({
        id: 'table_2',
        type: 'table',
        position: { x: -1.75, y: RING_DECK_Y, z: -0.5 },
        rotationY: Math.PI / 2,
        durability: 1,
        broken: false,
        heldById: null,
        setupStanding: true,
        inRing: true,
      });
    }

    // Ladder
    this.weapons.push({
      id: 'ladder_1',
      type: 'ladder',
      position: rules.ladderObjective ? { x: 0.0, y: RING_DECK_Y, z: 0.0 } : { x: 0.0, y: 0, z: 5.8 },
      rotationY: 0,
      durability: 8,
      broken: false,
      heldById: null,
      setupStanding: rules.ladderObjective,
      inRing: rules.ladderObjective,
    });
  }

  public stepBody(body: SpatialBody, dt: number, rules: MatchRules): CollisionEvent[] {
    const events: CollisionEvent[] = [];
    if (body.climbingLadderId || body.climbingCage) return events;

    const speed = Math.hypot(body.vx, body.vz);
    body.x += body.vx * dt;
    body.z += body.vz * dt;
    const damp = Math.exp(-5.5 * dt);
    body.vx *= damp;
    body.vz *= damp;

    const ringEdge = RING_HALF - 0.36;

    if (body.inRing) {
      body.y = body.onTopRope ? RING_DECK_Y + 1.38 : RING_DECK_Y;
      const limit = ringEdge;

      if (Math.abs(body.x) > limit) {
        const sgn = Math.sign(body.x);
        body.x = sgn * limit;
        if (rules.cageEscape) {
          body.vx = -body.vx * 0.45;
          if (speed > 2.2) events.push({ type: 'cage_hit', bodyId: body.id });
        } else if (speed > 3.2) {
          body.vx = -Math.sign(body.vx || sgn) * Math.max(3.5, Math.abs(body.vx) * 0.85);
          events.push({ type: 'rope_rebound', bodyId: body.id });
        } else {
          body.vx = 0;
        }
      }
      if (Math.abs(body.z) > limit) {
        const sgn = Math.sign(body.z);
        body.z = sgn * limit;
        if (rules.cageEscape) {
          body.vz = -body.vz * 0.45;
          if (speed > 2.2) events.push({ type: 'cage_hit', bodyId: body.id });
        } else if (speed > 3.2) {
          body.vz = -Math.sign(body.vz || sgn) * Math.max(3.5, Math.abs(body.vz) * 0.85);
          events.push({ type: 'rope_rebound', bodyId: body.id });
        } else {
          body.vz = 0;
        }
      }
    } else {
      body.y = 0;
      const outerLimit = rules.enclosedCell ? RING_HALF + 2.45 : ARENA_FLOOR_LIMIT - 0.55;
      const apronHalf = RING_HALF + 0.65;
      if (Math.abs(body.x) < apronHalf && Math.abs(body.z) < apronHalf) {
        const dx = apronHalf - Math.abs(body.x);
        const dz = apronHalf - Math.abs(body.z);
        if (dx < dz) {
          body.x = Math.sign(body.x || 1) * apronHalf;
          body.vx = 0;
        } else {
          body.z = Math.sign(body.z || 1) * apronHalf;
          body.vz = 0;
        }
      }

      if (Math.abs(body.x) > outerLimit) {
        body.x = Math.sign(body.x) * outerLimit;
        if (speed > 2.4) events.push({ type: rules.enclosedCell ? 'cage_hit' : 'barricade_hit', bodyId: body.id });
        body.vx = -body.vx * 0.35;
      }
      if (Math.abs(body.z) > outerLimit) {
        body.z = Math.sign(body.z) * outerLimit;
        if (speed > 2.4) events.push({ type: rules.enclosedCell ? 'cage_hit' : 'barricade_hit', bodyId: body.id });
        body.vz = -body.vz * 0.35;
      }

      if (body.x > 5.4 && body.x < 7.3 && body.z > -0.4 && body.z < 2.8 && speed > 2.8) {
        events.push({ type: 'announce_table_hit', bodyId: body.id });
      }
    }

    return events;
  }

  public separatePair(a: SpatialBody, b: SpatialBody, minDist = 0.72): void {
    if (a.inRing !== b.inRing || a.climbingLadderId || b.climbingLadderId) return;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    if (dist < minDist && dist > 0.001) {
      const push = (minDist - dist) * 0.5;
      const nx = dx / dist;
      const nz = dz / dist;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
    }
  }

  public isNearCorner(body: SpatialBody): { near: boolean; cornerX: number; cornerZ: number } {
    if (!body.inRing) return { near: false, cornerX: 0, cornerZ: 0 };
    const c = RING_HALF - 0.5;
    for (const cx of [-c, c]) {
      for (const cz of [-c, c]) {
        if (Math.hypot(body.x - cx, body.z - cz) < 1.05) {
          return { near: true, cornerX: cx, cornerZ: cz };
        }
      }
    }
    return { near: false, cornerX: 0, cornerZ: 0 };
  }

  public isNearRingEdge(body: SpatialBody): boolean {
    if (body.inRing) {
      return Math.abs(body.x) > RING_HALF - 0.95 || Math.abs(body.z) > RING_HALF - 0.95;
    }
    return Math.abs(body.x) < RING_HALF + 1.45 && Math.abs(body.z) < RING_HALF + 1.45;
  }

  public findNearestWeapon(body: SpatialBody, maxDist = 1.65, filterType?: WeaponEntity['type']): WeaponEntity | null {
    let best: WeaponEntity | null = null;
    let bestDist = maxDist;
    for (const w of this.weapons) {
      if (w.broken || w.heldById !== null) continue;
      if (w.inRing !== body.inRing) continue;
      if (filterType && w.type !== filterType) continue;
      const d = Math.hypot(w.position.x - body.x, w.position.z - body.z);
      if (d < bestDist) {
        bestDist = d;
        best = w;
      }
    }
    return best;
  }

  public findStandingTableNear(body: SpatialBody, maxDist = 1.85): WeaponEntity | null {
    for (const w of this.weapons) {
      if (w.type === 'table' && !w.broken && w.setupStanding && w.inRing === body.inRing) {
        if (Math.hypot(w.position.x - body.x, w.position.z - body.z) <= maxDist) return w;
      }
    }
    return null;
  }
}
