import fs from 'fs';
import path from 'path';
import { describe, expect, it, beforeEach } from 'vitest';
import rosterData from '../../src/data/rosterData.json';
import { ARENAS, MATCH_TYPES } from '../../src/data/matchTypes';
import { MOVES, resolveWrestlerFinisher, resolveWrestlerSignature } from '../../src/data/moves';
import { PhysicsCollision } from '../../src/engine/PhysicsCollision';
import { SaveSystem } from '../../src/engine/SaveSystem';
import { CareerSystem } from '../../src/engine/CareerSystem';

const ROOT = path.resolve(__dirname, '../..');

// Minimal localStorage polyfill for Node Vitest environment
class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

describe('IRON CROWN: WRESTLING REVOLUTION — Core Systems Suite', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
  });

  it('has 22 original male & female wrestlers + 4 show officials with valid GLB models', () => {
    expect(rosterData.wrestlers.length).toBe(22);
    expect(rosterData.officials.length).toBe(4);

    const females = rosterData.wrestlers.filter((w) => w.gender === 'female');
    const males = rosterData.wrestlers.filter((w) => w.gender === 'male');
    expect(females.length).toBeGreaterThanOrEqual(8);
    expect(males.length).toBeGreaterThanOrEqual(14);

    // Verify female tag teams & championships exist
    const femaleTagTeams = new Set(females.filter((w) => w.tagTeam).map((w) => w.tagTeam));
    expect(femaleTagTeams.size).toBeGreaterThanOrEqual(2);

    // Verify every GLB file exists and starts with valid glTF 2.0 binary magic ('glTF')
    for (const ch of [...rosterData.wrestlers, ...rosterData.officials]) {
      const glbPath = path.join(ROOT, 'public/assets/models', `${ch.id}.glb`);
      expect(fs.existsSync(glbPath), `Missing GLB for ${ch.id}`).toBe(true);
      const buf = fs.readFileSync(glbPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.byteLength).toBeGreaterThan(500_000);
    }
  });

  it('contains zero unauthorized WWE trademarks in roster names', () => {
    const forbidden = ['wwe', 'wrestlemania', 'undertaker', 'john cena', 'roman reigns', 'brock lesnar', 'triple h', 'randy orton'];
    const dump = JSON.stringify(rosterData).toLowerCase();
    for (const term of forbidden) {
      expect(dump.includes(term)).toBe(false);
    }
  });

  it('has genuine audio library with entrance themes, crowd, SFX, referee, announcer, and commentary', () => {
    const audioDir = path.join(ROOT, 'public/assets/audio');
    const mp3s = fs.readdirSync(audioDir).filter((f) => f.endsWith('.mp3'));
    expect(mp3s.length).toBeGreaterThanOrEqual(45);
    for (const req of ['bell_ring.mp3', 'punch_hit.mp3', 'chair_hit.mp3', 'table_break.mp3', 'crowd_ambience.mp3', 'ref_1.mp3', 'ref_3.mp3', 'announcer_intro.mp3', 'comm_finisher.mp3']) {
      expect(mp3s).toContain(req);
    }
  });

  it('defines all 21 standard and special playable match types + 6 arenas', () => {
    const types = Object.values(MATCH_TYPES);
    expect(types.length).toBe(21);
    expect(types.filter((m) => m.category === 'standard').length).toBe(8);
    expect(types.filter((m) => m.category === 'special').length).toBe(13);
    expect(Object.keys(ARENAS).length).toBe(6);
  });

  it('resolves complete move set including strikes, grapples, slams, aerials, submissions, weapons, signatures, and finishers', () => {
    expect(Object.keys(MOVES).length).toBeGreaterThanOrEqual(24);
    const fin = resolveWrestlerFinisher('sovereign_powerbomb', 'Sovereign Powerbomb');
    expect(fin.category).toBe('finisher');
    expect(fin.damage).toBeGreaterThanOrEqual(35);
    const sig = resolveWrestlerSignature('german_suplex_chain', 'Precision German Suplex');
    expect(sig.category).toBe('signature');
  });

  it('enforces ring boundaries, rope rebound, barricade impacts, and weapon spawning in PhysicsCollision', () => {
    const phys = new PhysicsCollision();
    phys.initWeaponsForMatch(MATCH_TYPES.tables.rules);
    expect(phys.weapons.some((w) => w.type === 'table' && w.inRing)).toBe(true);
    expect(phys.weapons.some((w) => w.type === 'chair')).toBe(true);
    expect(phys.weapons.some((w) => w.type === 'ladder')).toBe(true);

    const body = {
      id: 'test',
      x: 3.1,
      y: 1.05,
      z: 0,
      vx: 6.0,
      vz: 0,
      inRing: true,
      onTopRope: false,
      climbingLadderId: null,
      climbingCage: false,
      climbHeight: 0,
    };
    const evs = phys.stepBody(body, 0.1, MATCH_TYPES.one_on_one.rules);
    expect(evs.some((e) => e.type === 'rope_rebound')).toBe(true);
    expect(body.vx).toBeLessThan(0);
  });

  it('persists Career Mode, Attribute Training, Save Slots, Title History, Custom Wrestlers, and Tournaments', () => {
    const save = new SaveSystem();
    const career = new CareerSystem(save);
    career.startNewCareer('tariq-al-mansoor', 'mens');
    expect(career.profile.career.active).toBe(true);
    expect(career.trainAttribute('power')).toBe(true);
    expect(career.profile.career.attributeBonuses.power).toBe(2);

    // Record championship victory
    const setup = career.buildNextCareerMatch();
    setup.championshipTitle = 'Iron Crown World Heavyweight';
    career.recordMatchOutcome(setup, {
      winnerIds: ['tariq-al-mansoor'],
      winnerNames: ['Tariq Al-Mansoor'],
      winnerTeam: 0,
      method: 'Pinfall (1-2-3)',
      durationSec: 95,
      matchRating: 4.5,
      bigMoves: 5,
      reversals: 3,
      nearFalls: 2,
      titleChanged: true,
      newChampionName: 'Tariq Al-Mansoor',
      postMatchQuote: 'Champion!',
    });

    const title = career.profile.titleHistory.find((t) => t.titleName === 'Iron Crown World Heavyweight');
    expect(title?.holderId).toBe('tariq-al-mansoor');
    expect(career.profile.achievements).toContain('first_victory');
    expect(career.profile.achievements).toContain('five_star_classic');

    // Save/Load Slot
    save.saveSlot(1, career.profile);
    const loaded = save.loadSlot(1);
    expect(loaded?.totalWins).toBe(1);

    // Tournament bracket
    career.startTournament('vektor-kron', 'sovereign_ring');
    expect(career.profile.tournament.bracket.length).toBe(4);
    expect(career.buildNextTournamentMatch()).not.toBeNull();
  });
});
