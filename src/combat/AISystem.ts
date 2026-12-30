import type { DifficultyLevel, InputState, MatchRules, WeaponEntity } from '../types/game';
import type { WrestlerFighter } from './CombatEngine';

const DIFFICULTY_PARAMS: Record<
  DifficultyLevel,
  { reactionSec: number; reversalChance: number; aggression: number; blockChance: number }
> = {
  rookie: { reactionSec: 0.42, reversalChance: 0.14, aggression: 0.55, blockChance: 0.18 },
  pro: { reactionSec: 0.28, reversalChance: 0.28, aggression: 0.72, blockChance: 0.30 },
  champion: { reactionSec: 0.18, reversalChance: 0.42, aggression: 0.86, blockChance: 0.42 },
  legend: { reactionSec: 0.11, reversalChance: 0.55, aggression: 0.95, blockChance: 0.52 },
};

export class AISystem {
  private decisionTimers = new Map<string, number>();
  private strafeDirs = new Map<string, number>();

  public reset(): void {
    this.decisionTimers.clear();
    this.strafeDirs.clear();
  }

  public computeInput(
    fighter: WrestlerFighter,
    allFighters: WrestlerFighter[],
    weapons: WeaponEntity[],
    rules: MatchRules,
    difficulty: DifficultyLevel,
    dt: number,
    isPracticeDummy = false
  ): InputState {
    const empty: InputState = {
      moveX: 0,
      moveZ: 0,
      sprint: false,
      strike: false,
      heavyStrike: false,
      grapple: false,
      reverse: false,
      finisher: false,
      pin: false,
      taunt: false,
      contextAction: false,
      switchTarget: false,
    };

    if (isPracticeDummy || fighter.eliminated || !fighter.legal) return empty;

    const cfg = DIFFICULTY_PARAMS[difficulty];
    const timer = (this.decisionTimers.get(fighter.id) ?? 0) - dt;
    this.decisionTimers.set(fighter.id, timer);
    const target = this.pickTarget(fighter, allFighters);
    if (!target) return empty;

    if (fighter.state === 'pinned' || fighter.state === 'submission_trapped') {
      if (Math.random() < 0.16 + cfg.aggression * 0.22) {
        empty.strike = true;
        empty.reverse = true;
      }
      return empty;
    }

    if (
      target.activeMove &&
      target.actionTargetId === fighter.id &&
      target.state === 'attacking' &&
      target.actionTimer >= target.activeMove.reversalWindow[0] &&
      target.actionTimer <= target.activeMove.reversalWindow[1]
    ) {
      if (timer <= 0) {
        this.decisionTimers.set(fighter.id, cfg.reactionSec * 1.4);
        if (Math.random() < cfg.reversalChance) {
          empty.reverse = true;
          return empty;
        }
      }
    }

    if (rules.ladderObjective) {
      if (fighter.climbingLadderId) {
        empty.moveZ = -1;
        empty.contextAction = true;
        return empty;
      }
      const ladder = weapons.find((w) => w.type === 'ladder' && w.setupStanding && w.inRing);
      if (ladder && target.state === 'downed' && fighter.inRing) {
        const dx = ladder.position.x - fighter.x;
        const dz = ladder.position.z - fighter.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.15) empty.contextAction = true;
        else {
          empty.moveX = dx / dist;
          empty.moveZ = dz / dist;
          empty.sprint = true;
        }
        return empty;
      }
    }

    if (rules.cageEscape && fighter.climbingCage) {
      empty.moveZ = -1;
      empty.contextAction = true;
      return empty;
    }

    // 2v2 / 3v3 Hot Tag logic when injured
    if (rules.tagTeamRules && fighter.hp < 36 && fighter.inRing) {
      const freshPartner = allFighters.find(
        (f) => f.team === fighter.team && f.id !== fighter.id && !f.eliminated && f.hp > fighter.hp + 18
      );
      if (freshPartner) {
        const pd = Math.hypot(freshPartner.x - fighter.x, freshPartner.z - fighter.z);
        if (pd < 2.4) {
          empty.switchTarget = true;
          return empty;
        } else if (fighter.hp < 26) {
          empty.moveX = (freshPartner.x - fighter.x) / pd;
          empty.moveZ = (freshPartner.z - fighter.z) / pd;
          empty.sprint = true;
          return empty;
        }
      }
    }

    if (fighter.inRing !== target.inRing && !rules.cageEscape) {
      const targetEdgeX = Math.sign(fighter.x || 1) * 3.1;
      const dx = targetEdgeX - fighter.x;
      const dz = -fighter.z * 0.25;
      const d = Math.hypot(dx, dz) || 1;
      empty.moveX = dx / d;
      empty.moveZ = dz / d;
      if (Math.abs(Math.abs(fighter.x) - 3.35) < 1.1 || Math.abs(Math.abs(fighter.z) - 3.35) < 1.1) {
        empty.contextAction = true;
      }
      return empty;
    }

    const dx = target.x - fighter.x;
    const dz = target.z - fighter.z;
    const dist = Math.hypot(dx, dz);
    const nx = dist > 0.01 ? dx / dist : 0;
    const nz = dist > 0.01 ? dz / dist : 1;

    if (target.state === 'downed') {
      if (dist > 1.3) {
        empty.moveX = nx;
        empty.moveZ = nz;
        empty.sprint = dist > 2.4;
      } else if (timer <= 0) {
        this.decisionTimers.set(fighter.id, cfg.reactionSec * 2.2);
        if (rules.pinfall && target.hp < 34 && (fighter.inRing || rules.fallsCountAnywhere)) empty.pin = true;
        else if (rules.submission && target.hp < 42) empty.pin = true;
        else if (fighter.momentum < 80 && Math.random() < 0.35) empty.taunt = true;
        else empty.heavyStrike = true;
      }
      return empty;
    }

    if (!rules.disqualification && !fighter.heldWeaponId && timer <= 0 && Math.random() < 0.16) {
      const nearW = weapons.find(
        (w) =>
          (w.type === 'chair' || w.type === 'kendo_stick' || w.type === 'sledgehammer') &&
          !w.broken &&
          w.heldById === null &&
          w.inRing === fighter.inRing &&
          Math.hypot(w.position.x - fighter.x, w.position.z - fighter.z) < 1.65
      );
      if (nearW) {
        this.decisionTimers.set(fighter.id, cfg.reactionSec);
        empty.contextAction = true;
        return empty;
      }
    }

    const style = fighter.profile.style;
    const preferredRange = style === 'High-Flyer' ? 1.85 : style === 'Powerhouse' ? 1.45 : 1.55;

    if (dist > preferredRange + 0.35) {
      empty.moveX = nx;
      empty.moveZ = nz;
      empty.sprint = dist > 3.1 && fighter.stamina > 28;
      if (dist < 2.2 && empty.sprint && timer <= 0 && Math.random() < cfg.aggression * 0.45) {
        this.decisionTimers.set(fighter.id, cfg.reactionSec * 1.5);
        empty.strike = true;
      }
    } else {
      let strafe = this.strafeDirs.get(fighter.id) ?? 1;
      if (Math.random() < 0.03) {
        strafe = -strafe;
        this.strafeDirs.set(fighter.id, strafe);
      }
      empty.moveX = -nz * strafe * 0.35 + nx * 0.3;
      empty.moveZ = nx * strafe * 0.35 + nz * 0.3;

      if (timer <= 0) {
        this.decisionTimers.set(fighter.id, cfg.reactionSec * (0.9 + Math.random() * 0.8));
        const roll = Math.random();
        if (fighter.momentum >= 100 && dist < 2.3 && roll < 0.78) empty.finisher = true;
        else if (fighter.momentum >= 75 && dist < 2.0 && roll < 0.42) empty.finisher = true;
        else if (fighter.heldWeaponId && roll < 0.75) empty.strike = true;
        else if (roll < cfg.aggression) {
          if (style === 'Powerhouse') {
            if (roll < 0.45) empty.grapple = true;
            else if (roll < 0.72) empty.heavyStrike = true;
            else empty.strike = true;
          } else if (style === 'Submission') {
            if (target.hp < 50 && roll < 0.32) empty.pin = true;
            else if (roll < 0.55) empty.grapple = true;
            else empty.strike = true;
          } else if (style === 'High-Flyer') {
            if (roll < 0.48) empty.strike = true;
            else if (roll < 0.76) empty.heavyStrike = true;
            else empty.grapple = true;
          } else {
            if (roll < 0.40) empty.grapple = true;
            else if (roll < 0.72) empty.strike = true;
            else empty.heavyStrike = true;
          }
        }
      }
    }

    return empty;
  }

  private pickTarget(me: WrestlerFighter, all: WrestlerFighter[]): WrestlerFighter | null {
    let best: WrestlerFighter | null = null;
    let bestDist = Infinity;
    for (const f of all) {
      if (f.id === me.id || f.eliminated || !f.legal || f.team === me.team) continue;
      const d = Math.hypot(f.x - me.x, f.z - me.z);
      if (d < bestDist) {
        bestDist = d;
        best = f;
      }
    }
    return best;
  }
}
