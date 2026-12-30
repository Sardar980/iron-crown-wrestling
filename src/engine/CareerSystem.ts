import rosterData from '../data/rosterData.json';
import type {
  MatchResultSummary,
  MatchSetupConfig,
  OutfitVariant,
  PlayerProfileData,
  WrestlerProfile,
  WrestlerStats,
} from '../types/game';
import type { SaveSystem } from './SaveSystem';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_victory', title: 'First Pinfall', description: 'Win your first match in Iron Crown: Wrestling Revolution.' },
  { id: 'five_star_classic', title: 'Five-Star Classic', description: 'Earn a 4.5-star or higher match rating.' },
  { id: 'champion_crowned', title: 'Crowned Sovereign', description: 'Win any official Iron Crown Championship match.' },
  { id: 'womens_champion', title: 'Empress of the Ring', description: "Win a Women's Division match or Women's Championship." },
  { id: 'reversal_master', title: 'Counter Artist', description: 'Land 3 or more reversals in a single match.' },
  { id: 'career_contender', title: 'Rising Star', description: 'Reach Regional Contender or higher in Career Mode.' },
  { id: 'sovereign_winner', title: 'Sovereign of the Ring', description: 'Win the 8-Wrestler Sovereign of the Ring Tournament.' },
  { id: 'iron_case_cashin', title: 'Ultimate Opportunist', description: 'Successfully cash in the Iron Case briefcase for a Championship!' },
  { id: 'creator_debut', title: 'Custom Superstar', description: 'Create and save your own custom wrestler.' },
];

export class CareerSystem {
  public profile: PlayerProfileData;
  private save: SaveSystem;

  constructor(save: SaveSystem) {
    this.save = save;
    this.profile = save.loadProfile();
  }

  public getAllWrestlers(): WrestlerProfile[] {
    const base = (rosterData.wrestlers as unknown as WrestlerProfile[]).map((w) => {
      const unlocked = w.unlocked || this.profile.unlockedWrestlers.includes(w.id);
      const reign = this.profile.titleHistory.find((t) => t.holderId === w.id);
      const savedOutfit = this.profile.wrestlerOutfits?.[w.id] ?? 'default';
      return {
        ...w,
        unlocked,
        championship: reign ? reign.titleName : null,
        selectedOutfit: savedOutfit,
      };
    });
    return [...base, ...this.profile.customWrestlers];
  }

  public getWrestlerById(id: string): WrestlerProfile {
    return this.getAllWrestlers().find((w) => w.id === id) ?? this.getAllWrestlers()[0];
  }

  public setWrestlerOutfit(wrestlerId: string, outfit: OutfitVariant): void {
    this.profile.wrestlerOutfits[wrestlerId] = outfit;
    this.save.saveProfile(this.profile);
  }

  public startNewCareer(wrestlerId: string, division: 'mens' | 'womens' | 'tag'): void {
    const w = this.getWrestlerById(wrestlerId);
    const rivalPool = this.getAllWrestlers().filter(
      (o) => o.id !== w.id && (division === 'womens' ? o.gender === 'female' : o.gender === 'male')
    );
    const rival = rivalPool[Math.floor(Math.random() * rivalPool.length)] ?? rivalPool[0];
    this.profile.career = {
      active: true,
      wrestlerId: w.id,
      wrestlerName: w.name,
      division,
      week: 1,
      tier: 'Rookie Circuit',
      reputation: 60,
      fans: 1500,
      trainingPoints: 6,
      wins: 0,
      losses: 0,
      winStreak: 0,
      rivalId: rival.id,
      rivalHeat: 35,
      contractTier: 'Iron Pulse Developmental Contract',
      currentObjective: `Defeat ${rival.name} on Iron Pulse Weekly Episode 1!`,
      completedEvents: [],
      attributeBonuses: { power: 0, speed: 0, technical: 0, stamina: 0, toughness: 0, charisma: 0 },
    };
    this.save.saveProfile(this.profile);
  }

  public trainAttribute(stat: keyof WrestlerStats): boolean {
    if (this.profile.career.trainingPoints <= 0) return false;
    if (this.profile.career.attributeBonuses[stat] >= 15) return false;
    this.profile.career.trainingPoints -= 1;
    this.profile.career.attributeBonuses[stat] += 2;
    this.save.saveProfile(this.profile);
    return true;
  }

  public buildNextCareerMatch(): MatchSetupConfig {
    const c = this.profile.career;
    const isTitleShot = c.week % 4 === 0;
    const isRivalClash = c.week % 2 === 0 && !isTitleShot;

    if (c.division === 'tag') {
      const me = this.getWrestlerById(c.wrestlerId);
      const partnerId = me.tagPartnerId || 'rico-vega';
      return {
        matchType: 'tag_team_2v2',
        arenaId: isTitleShot ? 'grand_crown_stadium' : 'iron_pulse_weekly',
        modeContext: 'career',
        eventTitle: isTitleShot ? 'GRAND CROWN TAG TITLE MATCH' : `IRON PULSE WEEKLY — EPISODE ${c.week}`,
        championshipTitle: isTitleShot ? 'Iron Crown Tag Team' : undefined,
        participants: [
          { wrestlerId: me.id, team: 0, control: 'player1' },
          { wrestlerId: partnerId, team: 0, control: 'ai' },
          { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
          { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
        ],
      };
    }

    const oppId = isTitleShot
      ? c.division === 'womens'
        ? this.profile.titleHistory.find((t) => t.titleName.includes("Women's World"))?.holderId ?? 'valeria-sterling'
        : this.profile.titleHistory.find((t) => t.titleName.includes('World Heavyweight'))?.holderId ?? 'vektor-kron'
      : isRivalClash
        ? c.rivalId
        : this.pickCareerOpponent(c.wrestlerId, c.division);

    return {
      matchType: isTitleShot ? 'championship' : c.week % 3 === 0 ? 'no_dq' : 'one_on_one',
      arenaId: isTitleShot ? 'grand_crown_stadium' : c.division === 'womens' ? 'womens_gala_arena' : 'iron_pulse_weekly',
      modeContext: 'career',
      eventTitle: isTitleShot ? 'GRAND CROWN CHAMPIONSHIP MAIN EVENT' : `IRON PULSE WEEKLY — EPISODE ${c.week}`,
      championshipTitle: isTitleShot
        ? c.division === 'womens'
          ? "Iron Crown Women's World"
          : 'Iron Crown World Heavyweight'
        : undefined,
      participants: [
        { wrestlerId: c.wrestlerId, team: 0, control: 'player1' },
        { wrestlerId: oppId === c.wrestlerId ? 'marcus-vance' : oppId, team: 1, control: 'ai' },
      ],
    };
  }

  private pickCareerOpponent(playerId: string, division: 'mens' | 'womens' | 'tag'): string {
    const pool = this.getAllWrestlers().filter(
      (w) => w.id !== playerId && (division === 'womens' ? w.gender === 'female' : w.gender === 'male')
    );
    return pool[(this.profile.career.week * 3) % pool.length]?.id ?? 'marcus-vance';
  }

  public startTournament(playerWrestlerId: string, style: 'standard' | 'sovereign_ring'): void {
    const player = this.getWrestlerById(playerWrestlerId);
    const others = this.getAllWrestlers()
      .filter((w) => w.id !== player.id && w.gender === player.gender)
      .slice(0, 7);
    const field = [player, ...others];
    const bracket = [
      { id: 'QF1', p1: field[0].id, p2: field[1].id, winner: null as string | null },
      { id: 'QF2', p1: field[2].id, p2: field[3].id, winner: null as string | null },
      { id: 'QF3', p1: field[4].id, p2: field[5].id, winner: null as string | null },
      { id: 'QF4', p1: field[6].id, p2: field[7].id, winner: null as string | null },
    ];
    this.profile.tournament = {
      active: true,
      name: style === 'sovereign_ring' ? 'Sovereign of the Ring' : 'Iron Crown Grand Tournament',
      style,
      playerWrestlerId: player.id,
      round: 0,
      bracket,
    };
    this.save.saveProfile(this.profile);
  }

  public buildNextTournamentMatch(): MatchSetupConfig | null {
    const t = this.profile.tournament;
    if (!t.active || t.round > 2) return null;
    const match = t.bracket.find((m) => (m.p1 === t.playerWrestlerId || m.p2 === t.playerWrestlerId) && !m.winner);
    if (!match) return null;
    const oppId = match.p1 === t.playerWrestlerId ? match.p2 : match.p1;
    return {
      matchType: t.round === 2 ? 'championship' : 'one_on_one',
      arenaId: t.round === 2 ? 'grand_crown_stadium' : 'iron_pulse_weekly',
      modeContext: t.style === 'sovereign_ring' ? 'sovereign_ring' : 'tournament',
      eventTitle: `${t.name.toUpperCase()} — ROUND ${t.round + 1}`,
      participants: [
        { wrestlerId: t.playerWrestlerId, team: 0, control: 'player1' },
        { wrestlerId: oppId, team: 1, control: 'ai' },
      ],
    };
  }

  public buildJourneyMatch(mode: 'championship_journey' | 'womens_journey' | 'tag_career'): MatchSetupConfig {
    if (mode === 'womens_journey') {
      const stages = ['sora-hayashi', 'camila-reyes', 'nadia-volkov', 'valeria-sterling'];
      const st = Math.min(this.profile.womensJourneyStage, stages.length - 1);
      return {
        matchType: st === stages.length - 1 ? 'championship' : 'one_on_one',
        arenaId: 'womens_gala_arena',
        modeContext: 'womens_journey',
        eventTitle: "WOMEN'S REVOLUTION JOURNEY",
        championshipTitle: st === stages.length - 1 ? "Iron Crown Women's World" : undefined,
        participants: [
          { wrestlerId: 'camila-reyes' === stages[st] ? 'brianna-brooks' : 'camila-reyes', team: 0, control: 'player1' },
          { wrestlerId: stages[st], team: 1, control: 'ai' },
        ],
      };
    }
    if (mode === 'tag_career') {
      const st = this.profile.tagCareerStage;
      return {
        matchType: st >= 2 ? 'six_person' : 'tag_team_2v2',
        arenaId: st >= 2 ? 'grand_crown_stadium' : 'iron_pulse_weekly',
        modeContext: 'tag_career',
        eventTitle: 'TAG TEAM DYNASTY CAREER',
        championshipTitle: st >= 2 ? 'Iron Crown Tag Team' : undefined,
        participants:
          st >= 2
            ? [
                { wrestlerId: 'jax-holloway', team: 0, control: 'player1' },
                { wrestlerId: 'rico-vega', team: 0, control: 'ai' },
                { wrestlerId: 'darius-cole', team: 0, control: 'ai' },
                { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
                { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
                { wrestlerId: 'vektor-kron', team: 1, control: 'ai' },
              ]
            : [
                { wrestlerId: 'jax-holloway', team: 0, control: 'player1' },
                { wrestlerId: 'rico-vega', team: 0, control: 'ai' },
                { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
                { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
              ],
      };
    }
    const stages = ['devon-carter', 'kenji-takahashi', 'julian-mercer', 'marcus-vance', 'vektor-kron'];
    const st = Math.min(this.profile.championshipJourneyStage, stages.length - 1);
    return {
      matchType: st === stages.length - 1 ? 'championship' : st === 3 ? 'steel_cage' : 'one_on_one',
      arenaId: st === stages.length - 1 ? 'grand_crown_stadium' : 'iron_pulse_weekly',
      modeContext: 'championship_journey',
      eventTitle: 'ROAD TO GRAND CROWN',
      championshipTitle: st === stages.length - 1 ? 'Iron Crown World Heavyweight' : undefined,
      participants: [
        { wrestlerId: 'tariq-al-mansoor', team: 0, control: 'player1' },
        { wrestlerId: stages[st], team: 1, control: 'ai' },
      ],
    };
  }

  public recordMatchOutcome(setup: MatchSetupConfig, result: MatchResultSummary): string[] {
    const unlockedNow: string[] = [];
    const p1Setup = setup.participants.find((p) => p.control === 'player1');
    const p1Won = p1Setup ? result.winnerTeam === p1Setup.team : false;

    this.profile.totalMatches++;
    this.profile.reversalsLanded += result.reversals;
    if (p1Won) {
      this.profile.totalWins++;
      if (this.unlockAchievement('first_victory')) unlockedNow.push('First Pinfall');
    }
    if (result.matchRating >= 4.5 && this.unlockAchievement('five_star_classic')) unlockedNow.push('Five-Star Classic');
    if (result.reversals >= 3 && this.unlockAchievement('reversal_master')) unlockedNow.push('Counter Artist');

    if (setup.modeContext === 'iron_case_cashin') {
      this.profile.ironCase.available = false;
      this.profile.ironCase.cashedInCount++;
      if (p1Won && this.unlockAchievement('iron_case_cashin')) unlockedNow.push('Ultimate Opportunist (Iron Case Cash-In)');
    }

    if (setup.eventTitle) {
      this.profile.eventHistory.unshift({
        eventId: setup.modeContext || 'event',
        eventName: setup.eventTitle,
        date: new Date().toISOString().slice(0, 10),
        winnerName: result.winnerNames.join(' & '),
        rating: result.matchRating,
      });
      this.profile.eventHistory = this.profile.eventHistory.slice(0, 20);
    }

    if (this.profile.totalWins >= 3 && !this.profile.unlockedWrestlers.includes('bram-lindqvist')) {
      this.profile.unlockedWrestlers.push('bram-lindqvist');
      unlockedNow.push('Unlocked Legend: Bram "The Mountain" Lindqvist');
    }
    const involvesWomen = setup.participants.some((p) => this.getWrestlerById(p.wrestlerId).gender === 'female');
    if (p1Won && involvesWomen) {
      if (this.unlockAchievement('womens_champion')) unlockedNow.push('Empress of the Ring');
      if (!this.profile.unlockedWrestlers.includes('elena-novak')) {
        this.profile.unlockedWrestlers.push('elena-novak');
        unlockedNow.push('Unlocked Superstar: Elena "Frost" Novak');
      }
    }

    const titleName = setup.championshipTitle || (setup.matchType === 'championship' ? 'Iron Crown World Heavyweight' : undefined);
    if (titleName && result.winnerIds.length > 0) {
      const winnerId = result.winnerIds[0];
      const winnerName = result.winnerNames.join(' & ');
      const reign = this.profile.titleHistory.find((t) => t.titleName === titleName);
      if (reign) {
        if (reign.holderId === winnerId) reign.defenses++;
        else {
          reign.previousHolders.unshift(reign.holderName);
          reign.holderId = winnerId;
          reign.holderName = winnerName;
          reign.defenses = 0;
          reign.wonDate = new Date().toISOString().slice(0, 10);
        }
      }
      if (p1Won && this.unlockAchievement('champion_crowned')) unlockedNow.push('Crowned Sovereign');
    }

    if (setup.modeContext === 'career') {
      const c = this.profile.career;
      c.week++;
      if (p1Won) {
        c.wins++;
        c.winStreak++;
        c.reputation += Math.round(45 + result.matchRating * 15);
        c.fans += Math.round(1400 + result.matchRating * 600);
        c.trainingPoints += 3;
      } else {
        c.losses++;
        c.winStreak = 0;
        c.reputation += 15;
        c.trainingPoints += 1;
      }
      c.rivalHeat = Math.min(100, c.rivalHeat + 18);
      if (c.reputation >= 500) { c.tier = 'Iron Crown Legend'; c.contractTier = 'Grand Crown Hall of Fame Contract'; }
      else if (c.reputation >= 340) { c.tier = 'PPV Headliner'; c.contractTier = 'Grand Crown Main Event Contract'; }
      else if (c.reputation >= 210) { c.tier = 'Main Roster'; c.contractTier = 'Iron Pulse Prime Contract'; }
      else if (c.reputation >= 120) {
        c.tier = 'Regional Contender';
        c.contractTier = 'Iron Pulse Full-Time Contract';
        if (this.unlockAchievement('career_contender')) unlockedNow.push('Rising Star');
      }
      c.currentObjective =
        c.week % 4 === 0
          ? 'GRAND CROWN TITLE SHOT! Win your upcoming Championship Match!'
          : `Week ${c.week}: Build momentum and defend your spot in ${c.tier}.`;
    }

    if (setup.modeContext === 'championship_journey' && p1Won) this.profile.championshipJourneyStage++;
    if (setup.modeContext === 'womens_journey' && p1Won) this.profile.womensJourneyStage++;
    if (setup.modeContext === 'tag_career' && p1Won) this.profile.tagCareerStage++;
    if (setup.modeContext === 'training' && !this.profile.trainingCompleted.includes('core_academy')) {
      this.profile.trainingCompleted.push('core_academy');
    }

    if ((setup.modeContext === 'tournament' || setup.modeContext === 'sovereign_ring') && this.profile.tournament.active) {
      this.advanceTournamentBracket(p1Won, unlockedNow);
    }

    this.save.saveProfile(this.profile);
    return unlockedNow;
  }

  private advanceTournamentBracket(playerWon: boolean, unlockedNow: string[]): void {
    const t = this.profile.tournament;
    if (!playerWon) {
      t.active = false;
      return;
    }
    const roundMatches = t.bracket.filter((m) => !m.winner);
    const winners: string[] = [];
    for (const m of roundMatches) {
      if (m.p1 === t.playerWrestlerId || m.p2 === t.playerWrestlerId) m.winner = t.playerWrestlerId;
      else m.winner = Math.random() < 0.5 ? m.p1 : m.p2;
      winners.push(m.winner);
    }
    if (winners.length <= 1) {
      t.round = 3;
      t.active = false;
      if (this.unlockAchievement('sovereign_winner')) unlockedNow.push('Sovereign of the Ring');
    } else {
      t.round++;
      for (let i = 0; i < winners.length; i += 2) {
        t.bracket.push({ id: `R${t.round}_${i / 2 + 1}`, p1: winners[i], p2: winners[i + 1] ?? winners[0], winner: null });
      }
    }
  }

  public saveCustomWrestler(custom: WrestlerProfile): void {
    const idx = this.profile.customWrestlers.findIndex((w) => w.id === custom.id);
    if (idx >= 0) this.profile.customWrestlers[idx] = custom;
    else this.profile.customWrestlers.push(custom);
    this.unlockAchievement('creator_debut');
    this.save.saveProfile(this.profile);
  }

  private unlockAchievement(id: string): boolean {
    if (this.profile.achievements.includes(id)) return false;
    this.profile.achievements.push(id);
    return true;
  }
}
