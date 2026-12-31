import fs from 'fs';
import path from 'path';
import { beforeEach, describe, expect, it } from 'vitest';
import { MOVES, resolveWrestlerFinisher, resolveWrestlerSignature } from '../../src/combat/moves';
import { ARENAS, MATCH_TYPES } from '../../src/data/matchTypes';
import rosterData from '../../src/data/rosterData.json';
import { CareerSystem } from '../../src/engine/CareerSystem';
import { PhysicsCollision } from '../../src/engine/PhysicsCollision';
import { SaveSystem } from '../../src/engine/SaveSystem';
import {
  buildIronCaseCashInMatch,
  buildLiveEventMatch,
  LIVE_SHOW_EVENTS,
  OFFICIAL_POSTERS,
} from '../../src/presentation/EventsSystem';

const ROOT = path.resolve(__dirname, '../..');

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

describe('IRON CROWN: WRESTLING REVOLUTION v2.0.0 — Core Systems Suite', () => {
  beforeEach(() => {
    (globalThis as unknown as { localStorage: MemoryStorage }).localStorage = new MemoryStorage();
  });

  it('has 22 original male & female wrestlers + 6 show officials with 29-bone, 4-morph GLBs & 66 alt skins', () => {
    expect(rosterData.wrestlers.length).toBe(22);
    expect(rosterData.officials.length).toBe(6);

    const females = rosterData.wrestlers.filter((w) => w.gender === 'female');
    const males = rosterData.wrestlers.filter((w) => w.gender === 'male');
    expect(females.length).toBeGreaterThanOrEqual(8);
    expect(males.length).toBeGreaterThanOrEqual(14);

    const femaleTagTeams = new Set(females.filter((w) => w.tagTeam).map((w) => w.tagTeam));
    expect(femaleTagTeams.size).toBeGreaterThanOrEqual(2);

    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/manifest.json'), 'utf8'));
    expect(manifest.models.length).toBe(28);
    for (const ch of manifest.models) {
      expect(ch.bones).toBe(29);
      expect(ch.morphTargets).toBe(4);
      expect(ch.vertices).toBeGreaterThan(10000);
      expect(ch.triangles).toBeGreaterThan(20000);
    }

    for (const ch of [...rosterData.wrestlers, ...rosterData.officials]) {
      const glbPath = path.join(ROOT, 'public/assets/models', `${ch.id}.glb`);
      expect(fs.existsSync(glbPath), `Missing GLB for ${ch.id}`).toBe(true);
      const buf = fs.readFileSync(glbPath);
      expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');
      expect(buf.byteLength).toBeGreaterThan(500_000);
    }

    // Verify 66 selectable alternate outfit skins (3 alt skins x 22 wrestlers)
    const skins = fs.readdirSync(path.join(ROOT, 'public/assets/skins')).filter((f) => f.endsWith('.jpg'));
    expect(skins.length).toBe(66);
  });

  it('contains zero unauthorized WWE/UFC/AEW trademarks in roster & event definitions', () => {
    const forbidden = ['wwe', 'wrestlemania', 'undertaker', 'john cena', 'roman reigns', 'brock lesnar', 'triple h', 'randy orton', 'aew', 'ufc'];
    const dump = (JSON.stringify(rosterData) + JSON.stringify(LIVE_SHOW_EVENTS) + JSON.stringify(OFFICIAL_POSTERS)).toLowerCase();
    for (const term of forbidden) {
      expect(dump.includes(term), `Forbidden trademark found: ${term}`).toBe(false);
    }
  });

  it('ships complete metallic Brand Identity Kit, 7 Official Event Posters & 6 SHA256 Asset Pack manifests', () => {
    const brandDir = path.join(ROOT, 'public/assets/brand');
    for (const f of [
      'iron-crown-logo-primary.png',
      'iron-crown-logo-primary.svg',
      'iron-crown-logo-horizontal.png',
      'iron-crown-app-icon.png',
      'iron-crown-logo-mono.png',
    ]) {
      expect(fs.existsSync(path.join(brandDir, f)), `Missing brand file ${f}`).toBe(true);
    }

    const posterDir = path.join(ROOT, 'public/assets/posters');
    expect(OFFICIAL_POSTERS.length).toBe(7);
    for (const p of OFFICIAL_POSTERS) {
      expect(fs.existsSync(path.join(posterDir, `${p.id}.jpg`)), `Missing poster ${p.id}`).toBe(true);
    }

    const packsManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/assets/packs-manifest.json'), 'utf8'));
    expect(packsManifest.packs.length).toBe(6);
    expect(packsManifest.totalOptionalBytes).toBeGreaterThan(50_000_000);
    for (const pk of packsManifest.packs) {
      expect(pk.sha256.length).toBe(64);
      expect(pk.fileCount).toBeGreaterThan(0);
      expect(pk.totalBytes).toBeGreaterThan(0);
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

  it('defines all 22 standard and special playable match types (incl. TLC) across 5 UI categories + 7 arenas', () => {
    const types = Object.values(MATCH_TYPES);
    expect(types.length).toBe(22);
    expect(types.filter((m) => m.category === 'standard').length).toBe(8);
    expect(types.filter((m) => m.category === 'special').length).toBe(14);
    expect(MATCH_TYPES.tlc).toBeDefined();
    expect(MATCH_TYPES.tlc.uiGroup).toBe('weapons');
    expect(MATCH_TYPES.tlc.rules.ladderObjective).toBe(true);
    expect(MATCH_TYPES.tlc.rules.weaponsEnabled).toBe(true);
    const groups = new Set(types.map((m) => m.uiGroup));
    expect(groups.has('standard')).toBe(true);
    expect(groups.has('weapons')).toBe(true);
    expect(groups.has('hardcore')).toBe(true);
    expect(groups.has('cage')).toBe(true);
    expect(groups.has('special')).toBe(true);
    expect(Object.keys(ARENAS).length).toBe(7);
    expect(ARENAS.iron_pulse_weekly.venueStyle).toBe('tv_flagship');
    expect(ARENAS.grand_crown_stadium.venueStyle).toBe('mega_stadium');
  });

  it('uses humanoid crowd meshes (ZERO CapsuleGeometry pills) and 7 independent audio channels with robotic TTS disabled by default', () => {
    const arenaSrc = fs.readFileSync(path.join(ROOT, 'src/arenas/ArenaSystem.ts'), 'utf8');
    expect(arenaSrc.includes('CapsuleGeometry')).toBe(false);
    expect(arenaSrc.includes('crowdTorso')).toBe(true);
    expect(arenaSrc.includes('crowdHead')).toBe(true);
    expect(arenaSrc.includes('crowdArmL')).toBe(true);

    const save = new SaveSystem();
    const settings = save.loadSettings();
    expect(settings.audio.announcerVoice).toBe('stinger_only');
    expect(typeof settings.audio.entranceMusic).toBe('number');
    expect(typeof settings.audio.music).toBe('number');
    expect(typeof settings.audio.sfx).toBe('number');
    expect(typeof settings.audio.announcer).toBe('number');
    expect(typeof settings.audio.crowd).toBe('number');
    expect(typeof settings.audio.commentary).toBe('number');
    expect(typeof settings.audio.menu).toBe('number');
    expect(settings.controls.showTouchControlsOnDesktop).toBe(false);
  });

  it('resolves complete move set including Kendo Stick, Sledgehammer, double-team, signatures, and finishers', () => {
    expect(Object.keys(MOVES).length).toBeGreaterThanOrEqual(27);
    expect(MOVES.kendo_shot).toBeDefined();
    expect(MOVES.sledgehammer_smash).toBeDefined();
    expect(MOVES.double_team_doomsday).toBeDefined();
    const fin = resolveWrestlerFinisher('sovereign_powerbomb', 'Sovereign Powerbomb');
    expect(fin.category).toBe('finisher');
    expect(fin.damage).toBeGreaterThanOrEqual(35);
    const sig = resolveWrestlerSignature('german_suplex_chain', 'Precision German Suplex');
    expect(sig.category).toBe('signature');
  });

  it('enforces ring boundaries, rope rebound, and all 5 weapon types (Chair/Table/Ladder/Kendo/Sledgehammer)', () => {
    const phys = new PhysicsCollision();
    phys.initWeaponsForMatch(MATCH_TYPES.no_dq.rules);
    expect(phys.weapons.some((w) => w.type === 'table')).toBe(true);
    expect(phys.weapons.some((w) => w.type === 'chair')).toBe(true);
    expect(phys.weapons.some((w) => w.type === 'ladder')).toBe(true);
    expect(phys.weapons.some((w) => w.type === 'kendo_stick')).toBe(true);
    expect(phys.weapons.some((w) => w.type === 'sledgehammer')).toBe(true);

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

  it('persists Career Mode, 6 Championships, Outfits, Live Events, Iron Case Cash-In, Save Slots, and Tournaments', () => {
    const save = new SaveSystem();
    const career = new CareerSystem(save);
    expect(career.profile.titleHistory.length).toBe(6);
    expect(career.profile.ironCase.available).toBe(true);

    // Outfit selection persistence
    career.setWrestlerOutfit('vektor-kron', 'ppv_grand_crown');
    expect(career.getWrestlerById('vektor-kron').selectedOutfit).toBe('ppv_grand_crown');

    // Live Event & Iron Case match builders
    const evMatch = buildLiveEventMatch(LIVE_SHOW_EVENTS[1]);
    expect(evMatch.arenaId).toBe('grand_crown_stadium');
    const cashMatch = buildIronCaseCashInMatch('darius-cole', 'vektor-kron', 'Iron Crown World Heavyweight', 'grand_crown_stadium');
    expect(cashMatch.modeContext).toBe('iron_case_cashin');

    career.startNewCareer('tariq-al-mansoor', 'mens');
    expect(career.profile.career.active).toBe(true);
    expect(career.trainAttribute('power')).toBe(true);
    expect(career.profile.career.attributeBonuses.power).toBe(2);

    career.recordMatchOutcome(cashMatch, {
      winnerIds: ['darius-cole'],
      winnerNames: ['Darius Cole'],
      winnerTeam: 0,
      method: 'Pinfall (1-2-3)',
      durationSec: 65,
      matchRating: 4.8,
      bigMoves: 5,
      reversals: 3,
      nearFalls: 2,
      titleChanged: true,
      championshipTitle: 'Iron Crown World Heavyweight',
      newChampionName: 'Darius Cole',
      postMatchQuote: 'Cash-in complete!',
    });

    const title = career.profile.titleHistory.find((t) => t.titleName === 'Iron Crown World Heavyweight');
    expect(title?.holderId).toBe('darius-cole');
    expect(career.profile.ironCase.available).toBe(false);
    expect(career.profile.achievements).toContain('iron_case_cashin');
    expect(career.profile.eventHistory.length).toBe(1);

    save.saveSlot(1, career.profile);
    const loaded = save.loadSlot(1);
    expect(loaded?.totalWins).toBe(1);

    career.startTournament('vektor-kron', 'sovereign_ring');
    expect(career.profile.tournament.bracket.length).toBe(4);
    expect(career.buildNextTournamentMatch()).not.toBeNull();
  });
});
