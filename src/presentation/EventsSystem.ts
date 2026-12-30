import type { ArenaId, MatchSetupConfig, MatchTypeId } from '../types/game';

export interface LiveShowEvent {
  id: string;
  posterId: string;
  title: string;
  subtitle: string;
  cadence: 'Weekly TV' | 'Monthly Special' | 'Annual Mega-Event';
  arenaId: ArenaId;
  matchType: MatchTypeId;
  championshipTitle?: string;
  featuredCard: string;
  backstagePromo: string;
  participants: Array<{ wrestlerId: string; team: number; control: 'player1' | 'ai' }>;
}

export const LIVE_SHOW_EVENTS: LiveShowEvent[] = [
  {
    id: 'iron_pulse_ep1',
    posterId: 'iron_pulse',
    title: 'IRON PULSE WEEKLY SHOW',
    subtitle: 'LIVE FLAGSHIP TELEVISION BROADCAST',
    cadence: 'Weekly TV',
    arenaId: 'iron_pulse_weekly',
    matchType: 'one_on_one',
    featuredCard: 'Main Event: Darius Cole vs Julian Mercer • Plus Tag Team Action',
    backstagePromo: 'Claire Sinclair backstage: "Julian Mercer claims nobody on Iron Pulse can match his technical precision — Darius Cole just kicked open the locker room door!"',
    participants: [
      { wrestlerId: 'darius-cole', team: 0, control: 'player1' },
      { wrestlerId: 'julian-mercer', team: 1, control: 'ai' },
    ],
  },
  {
    id: 'grand_crown_mega',
    posterId: 'grand_crown',
    title: 'GRAND CROWN: THE BIGGEST NIGHT',
    subtitle: 'ANNUAL OPEN-AIR STADIUM MEGA-EVENT',
    cadence: 'Annual Mega-Event',
    arenaId: 'grand_crown_stadium',
    matchType: 'championship',
    championshipTitle: 'Iron Crown World Heavyweight',
    featuredCard: 'Main Event: Tariq Al-Mansoor challenges Vektor Kron for the World Heavyweight Title (75,000 Fans)',
    backstagePromo: 'Vektor Kron in VIP Lounge: "75,000 fans packed Grand Crown Stadium just to watch the Iron Sovereign remain undisputed!"',
    participants: [
      { wrestlerId: 'tariq-al-mansoor', team: 0, control: 'player1' },
      { wrestlerId: 'vektor-kron', team: 1, control: 'ai' },
    ],
  },
  {
    id: 'womens_revolution_gala',
    posterId: 'womens_revolution',
    title: "WOMEN'S REVOLUTION",
    subtitle: 'ALL-WOMEN CHAMPIONSHIP GALA',
    cadence: 'Monthly Special',
    arenaId: 'womens_gala_arena',
    matchType: 'championship',
    championshipTitle: "Iron Crown Women's World",
    featuredCard: "Main Event: Valeria Sterling (c) vs Nadia Volkov for the Women's World Title",
    backstagePromo: 'Valeria Sterling: "Tonight we prove why the Women\'s Division headlines every arena on earth!"',
    participants: [
      { wrestlerId: 'valeria-sterling', team: 0, control: 'player1' },
      { wrestlerId: 'nadia-volkov', team: 1, control: 'ai' },
    ],
  },
  {
    id: 'hardcore_domination_ppv',
    posterId: 'hardcore_domination',
    title: 'HARDCORE DOMINATION',
    subtitle: 'NO DISQUALIFICATION • ALL WEAPONS LEGAL',
    cadence: 'Monthly Special',
    arenaId: 'underground_pit',
    matchType: 'no_dq',
    championshipTitle: 'Iron Crown Hardcore',
    featuredCard: 'Main Event: Darius Cole (c) vs Marcus Vance — Chairs, Tables, Kendo Sticks & Sledgehammers!',
    backstagePromo: 'Marcus Vance holding a steel chair: "No rules, no disqualifications, no mercy in Osaka!"',
    participants: [
      { wrestlerId: 'darius-cole', team: 0, control: 'player1' },
      { wrestlerId: 'marcus-vance', team: 1, control: 'ai' },
    ],
  },
  {
    id: 'championship_night_ppv',
    posterId: 'championship_night',
    title: 'CHAMPIONSHIP NIGHT',
    subtitle: 'EVERY IRON CROWN TITLE DEFENDED',
    cadence: 'Monthly Special',
    arenaId: 'iron_crown_grand',
    matchType: 'six_person',
    championshipTitle: 'Iron Crown Tag Team',
    featuredCard: '6-Person 3v3 Blockbuster Tag: Iron Syndicate & Darius Cole vs Highland Guard & Vektor Kron',
    backstagePromo: 'Jax Holloway: "Six superstars, one ring — Championship Night belongs to the Iron Syndicate!"',
    participants: [
      { wrestlerId: 'jax-holloway', team: 0, control: 'player1' },
      { wrestlerId: 'rico-vega', team: 0, control: 'ai' },
      { wrestlerId: 'darius-cole', team: 0, control: 'ai' },
      { wrestlerId: 'callum-macleod', team: 1, control: 'ai' },
      { wrestlerId: 'owen-macleod', team: 1, control: 'ai' },
      { wrestlerId: 'vektor-kron', team: 1, control: 'ai' },
    ],
  },
  {
    id: 'royal_crown_rumble_ppv',
    posterId: 'royal_crown_rumble',
    title: 'ROYAL CROWN RUMBLE',
    subtitle: 'OVER-THE-TOP-ROPE ROAD TO GRAND CROWN',
    cadence: 'Annual Mega-Event',
    arenaId: 'grand_crown_stadium',
    matchType: 'royal_rumble',
    featuredCard: '8-Superstar Royal Crown Rumble — Winner earns a Grand Crown World Title Shot!',
    backstagePromo: 'Zane Morales: "Draw any entry number you want — I am flying straight to the Grand Crown main event!"',
    participants: [
      { wrestlerId: 'zane-morales', team: 0, control: 'player1' },
      { wrestlerId: 'kenji-takahashi', team: 1, control: 'ai' },
      { wrestlerId: 'marcus-vance', team: 2, control: 'ai' },
      { wrestlerId: 'rafael-delgado', team: 3, control: 'ai' },
      { wrestlerId: 'devon-carter', team: 4, control: 'ai' },
      { wrestlerId: 'tariq-al-mansoor', team: 5, control: 'ai' },
      { wrestlerId: 'callum-macleod', team: 6, control: 'ai' },
      { wrestlerId: 'vektor-kron', team: 7, control: 'ai' },
    ],
  },
];

export const OFFICIAL_POSTERS = [
  { id: 'main_revolution', title: 'IRON CROWN: WRESTLING REVOLUTION', subtitle: 'Official Flagship Key Art' },
  { id: 'grand_crown', title: 'GRAND CROWN: THE BIGGEST NIGHT', subtitle: 'Annual Mega-Stadium Event' },
  { id: 'iron_pulse', title: 'IRON PULSE WEEKLY SHOW', subtitle: 'Weekly Flagship TV Broadcast' },
  { id: 'womens_revolution', title: "WOMEN'S REVOLUTION", subtitle: 'Empresses of the Ring Gala' },
  { id: 'hardcore_domination', title: 'HARDCORE DOMINATION', subtitle: 'No Disqualification Special' },
  { id: 'championship_night', title: 'CHAMPIONSHIP NIGHT', subtitle: 'Every Title Defended' },
  { id: 'royal_crown_rumble', title: 'ROYAL CROWN RUMBLE', subtitle: 'Over-the-Top-Rope Battle' },
];

export function buildLiveEventMatch(ev: LiveShowEvent): MatchSetupConfig {
  return {
    matchType: ev.matchType,
    arenaId: ev.arenaId,
    championshipTitle: ev.championshipTitle,
    eventTitle: ev.title,
    modeContext: 'live_event',
    participants: ev.participants.map((p) => ({
      ...p,
      outfitOverride: ev.arenaId === 'grand_crown_stadium' ? 'ppv_grand_crown' : ev.arenaId === 'underground_pit' ? 'street_hardcore' : undefined,
    })),
  };
}

export function buildIronCaseCashInMatch(
  briefcaseHolderId: string,
  defendingChampionId: string,
  championshipTitle: string,
  arenaId: ArenaId
): MatchSetupConfig {
  return {
    matchType: 'championship',
    arenaId,
    championshipTitle,
    eventTitle: 'IRON CASE BRIEFCASE CASH-IN!',
    modeContext: 'iron_case_cashin',
    skipEntrances: false,
    participants: [
      { wrestlerId: briefcaseHolderId, team: 0, control: 'player1', outfitOverride: 'ppv_grand_crown' },
      { wrestlerId: defendingChampionId, team: 1, control: 'ai' },
    ],
  };
}
