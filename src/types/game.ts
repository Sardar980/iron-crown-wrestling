export type Gender = 'male' | 'female';
export type WrestlingStyle = 'Powerhouse' | 'Technical' | 'High-Flyer' | 'Submission';
export type EntranceStyle =
  | 'champion'
  | 'heavyweight'
  | 'high_energy'
  | 'technical'
  | 'female_superstar'
  | 'tag_team';

export type OutfitVariant = 'default' | 'ppv_grand_crown' | 'street_hardcore' | 'entrance_jacket';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type DifficultyLevel = 'rookie' | 'pro' | 'champion' | 'legend';
export type FacialExpression = 'neutral' | 'roar_angry' | 'pain_sell' | 'blink' | 'victory_smile';

export interface WrestlerStats {
  power: number;
  speed: number;
  technical: number;
  stamina: number;
  toughness: number;
  charisma: number;
}

export interface WrestlerAppearance {
  ethnicity: 'caucasian' | 'african' | 'asian';
  muscle: number;
  weight: number;
  skinTone: [number, number, number];
  hairStyle: string;
  hairColor: [number, number, number];
  facialHair: string;
  gearStyle: string;
  primaryColor: [number, number, number];
  secondaryColor: [number, number, number];
  accentColor: [number, number, number];
  tattoos: string;
  faceMorphs?: {
    headShape?: string;
    jaw?: number;
    chin?: number;
    cheek?: number;
    nose?: string;
    noseAmt?: number;
    brow?: number;
    age?: number;
    eyeColor?: [number, number, number];
    scar?: string;
  };
}

export interface WrestlerProfile {
  id: string;
  name: string;
  nickname: string;
  gender: Gender;
  division: string;
  archetype: string;
  style: WrestlingStyle;
  alignment: 'face' | 'heel';
  heightCm: number;
  weightLbs: number;
  hometown: string;
  championship: string | null;
  unlocked: boolean;
  unlockRequirement?: string;
  tagTeam?: string;
  tagPartnerId?: string;
  entranceStyle: EntranceStyle;
  themeTrack: string;
  entranceColors: [string, string];
  pyroType: string;
  signatureMove: string;
  signatureName: string;
  finisherMove: string;
  finisherName: string;
  stats: WrestlerStats;
  appearance: WrestlerAppearance;
  outfits?: OutfitVariant[];
  selectedOutfit?: OutfitVariant;
  isCustom?: boolean;
  baseModelId?: string;
}

export type MoveCategory =
  | 'strike'
  | 'grapple'
  | 'slam'
  | 'aerial'
  | 'submission'
  | 'irish_whip'
  | 'weapon'
  | 'signature'
  | 'finisher'
  | 'double_team'
  | 'taunt'
  | 'pin';

export interface MoveDefinition {
  id: string;
  name: string;
  category: MoveCategory;
  damage: number;
  staminaCost: number;
  momentumGain: number;
  range: number;
  duration: number;
  impactTime: number;
  knockdown: boolean;
  reversalWindow: [number, number];
  minWeightRatio?: number;
  requiresCorner?: boolean;
  requiresTopRope?: boolean;
  requiresRunning?: boolean;
  requiresWeapon?: boolean;
  sfx: string;
  animKey: string;
  victimAnimKey: string;
  crowdPop: number;
  hitStopMs?: number;
}

export type MatchTypeId =
  | 'one_on_one'
  | 'tag_team_2v2'
  | 'mixed_tag'
  | 'triple_threat'
  | 'fatal_four_way'
  | 'five_person'
  | 'six_person'
  | 'handicap'
  | 'royal_rumble'
  | 'battle_royal'
  | 'steel_cage'
  | 'iron_hell_cell'
  | 'ladder'
  | 'tables'
  | 'tlc'
  | 'no_dq'
  | 'falls_count_anywhere'
  | 'submission'
  | 'iron_man'
  | 'last_man_standing'
  | 'elimination'
  | 'championship';

export type MatchUiGroup = 'standard' | 'weapons' | 'hardcore' | 'cage' | 'special';

export interface MatchRules {
  pinfall: boolean;
  submission: boolean;
  disqualification: boolean;
  countOut: boolean;
  fallsCountAnywhere: boolean;
  overTopRopeElimination: boolean;
  cageEscape: boolean;
  enclosedCell: boolean;
  ladderObjective: boolean;
  tableBreakWin: boolean;
  lastManStandingCount: boolean;
  ironManDurationSec: number;
  eliminationMode: boolean;
  tagTeamRules: boolean;
  mixedGenderTag: boolean;
  weaponsEnabled: boolean;
  championshipTitle?: string;
}

export interface MatchTypeConfig {
  id: MatchTypeId;
  name: string;
  category: 'standard' | 'special';
  uiGroup: MatchUiGroup;
  description: string;
  minParticipants: number;
  maxParticipants: number;
  defaultParticipants: number;
  teamMode: 'ffa' | 'two_teams' | 'handicap';
  rules: MatchRules;
  recommendedArena: ArenaId;
}

export type ArenaId =
  | 'iron_pulse_weekly'
  | 'grand_crown_stadium'
  | 'iron_crown_grand'
  | 'steel_cage_arena'
  | 'iron_hell_cell_arena'
  | 'womens_gala_arena'
  | 'underground_pit';

export interface ArenaConfig {
  id: ArenaId;
  name: string;
  showBrand: string;
  location: string;
  capacity: string;
  primaryColor: string;
  accentColor: string;
  ambientIntensity: number;
  spotlightColor: string;
  unlocked: boolean;
  hasStagePerformers: boolean;
  cageType: 'none' | 'steel_cage' | 'hell_cell';
  venueStyle: 'tv_flagship' | 'mega_stadium' | 'gala' | 'hardcore' | 'cage';
}

export type WeaponType = 'chair' | 'table' | 'ladder' | 'kendo_stick' | 'sledgehammer';

export interface WeaponEntity {
  id: string;
  type: WeaponType;
  position: { x: number; y: number; z: number };
  rotationY: number;
  durability: number;
  broken: boolean;
  heldById: string | null;
  setupStanding: boolean;
  inRing: boolean;
}

export interface AudioSettings {
  entranceMusic: number;
  music: number;
  crowd: number;
  commentary: number;
  announcer: number;
  sfx: number;
  menu: number;
  announcerVoice: 'stinger_only' | 'female_synth' | 'male_synth';
}

export interface TouchLayoutButton {
  id: string;
  xPct: number;
  yPct: number;
  scale: number;
}

export interface ControlSettings {
  joystickSensitivity: number;
  hapticsEnabled: boolean;
  autoLandscape: boolean;
  showControlHints: boolean;
  showTouchControlsOnDesktop: boolean;
  buttonLayout: Record<string, TouchLayoutButton>;
}

export interface GameSettings {
  graphics: GraphicsQuality;
  fpsCap: 30 | 60;
  dynamicResolution: boolean;
  difficulty: DifficultyLevel;
  entrancesEnabled: boolean;
  stagePerformersEnabled: boolean;
  cheerleadersEnabled: boolean;
  slowMoReplayEnabled: boolean;
  audio: AudioSettings;
  controls: ControlSettings;
}

export interface MatchParticipantSetup {
  wrestlerId: string;
  team: number;
  control: 'player1' | 'player2' | 'ai' | 'remote';
  remotePeerId?: string;
  entranceOverride?: EntranceStyle;
  outfitOverride?: OutfitVariant;
}

export interface MatchSetupConfig {
  matchType: MatchTypeId;
  arenaId: ArenaId;
  participants: MatchParticipantSetup[];
  rulesOverride?: Partial<MatchRules>;
  modeContext?:
    | 'exhibition'
    | 'career'
    | 'championship_journey'
    | 'womens_journey'
    | 'tag_career'
    | 'tournament'
    | 'sovereign_ring'
    | 'live_event'
    | 'iron_case_cashin'
    | 'training'
    | 'practice'
    | 'multiplayer';
  eventTitle?: string;
  championshipTitle?: string;
  trainingLessonId?: string;
  skipEntrances?: boolean;
}

export interface TitleReign {
  titleName: string;
  holderId: string;
  holderName: string;
  defenses: number;
  wonDate: string;
  previousHolders: string[];
  beltAccentHex: string;
}

export interface IronCaseState {
  holderId: string;
  holderName: string;
  available: boolean;
  cashedInCount: number;
}

export interface LiveEventHistoryEntry {
  eventId: string;
  eventName: string;
  date: string;
  winnerName: string;
  rating: number;
}

export interface CareerState {
  active: boolean;
  wrestlerId: string;
  wrestlerName: string;
  division: 'mens' | 'womens' | 'tag';
  week: number;
  tier: 'Rookie Circuit' | 'Regional Contender' | 'Main Roster' | 'PPV Headliner' | 'Iron Crown Legend';
  reputation: number;
  fans: number;
  trainingPoints: number;
  wins: number;
  losses: number;
  winStreak: number;
  rivalId: string;
  rivalHeat: number;
  contractTier: string;
  currentObjective: string;
  completedEvents: string[];
  attributeBonuses: WrestlerStats;
}

export interface TournamentState {
  active: boolean;
  name: string;
  style: 'standard' | 'sovereign_ring';
  playerWrestlerId: string;
  round: number;
  bracket: Array<{ id: string; p1: string; p2: string; winner: string | null }>;
}

export interface PlayerProfileData {
  displayName: string;
  tag: string;
  totalMatches: number;
  totalWins: number;
  finisherCount: number;
  reversalsLanded: number;
  weaponsUsed: number;
  unlockedWrestlers: string[];
  unlockedArenas: ArenaId[];
  achievements: string[];
  customWrestlers: WrestlerProfile[];
  wrestlerOutfits: Record<string, OutfitVariant>;
  titleHistory: TitleReign[];
  ironCase: IronCaseState;
  eventHistory: LiveEventHistoryEntry[];
  career: CareerState;
  womensJourneyStage: number;
  championshipJourneyStage: number;
  tagCareerStage: number;
  tournament: TournamentState;
  trainingCompleted: string[];
}

export interface MatchResultSummary {
  winnerIds: string[];
  winnerNames: string[];
  winnerTeam: number;
  method: string;
  durationSec: number;
  matchRating: number;
  bigMoves: number;
  reversals: number;
  nearFalls: number;
  titleChanged: boolean;
  championshipTitle?: string;
  newChampionName?: string;
  canCashInIronCase?: boolean;
  ironManScores?: Record<number, number>;
  postMatchQuote: string;
}

export interface InputState {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  strike: boolean;
  heavyStrike: boolean;
  grapple: boolean;
  reverse: boolean;
  finisher: boolean;
  pin: boolean;
  taunt: boolean;
  contextAction: boolean;
  switchTarget: boolean;
}
