import { INITIAL_TITLES } from '../data/matchTypes';
import rosterData from '../data/rosterData.json';
import type { GameSettings, PlayerProfileData, WrestlerProfile } from '../types/game';

const STORAGE_SETTINGS = 'icwr_settings_v1';
const STORAGE_PROFILE = 'icwr_profile_autosave_v1';
const STORAGE_SLOT_PREFIX = 'icwr_save_slot_';

export const DEFAULT_SETTINGS: GameSettings = {
  graphics: 'high',
  difficulty: 'pro',
  entrancesEnabled: true,
  stagePerformersEnabled: true,
  audio: {
    music: 0.72,
    crowd: 0.68,
    commentary: 0.85,
    announcer: 0.90,
    sfx: 0.92,
    menu: 0.75,
  },
  controls: {
    joystickSensitivity: 1.0,
    hapticsEnabled: true,
    autoLandscape: true,
    showControlHints: true,
    buttonLayout: {
      strike: { id: 'strike', xPct: 84, yPct: 72, scale: 1.0 },
      heavy: { id: 'heavy', xPct: 92, yPct: 60, scale: 1.0 },
      grapple: { id: 'grapple', xPct: 76, yPct: 60, scale: 1.0 },
      reverse: { id: 'reverse', xPct: 84, yPct: 48, scale: 1.0 },
      finisher: { id: 'finisher', xPct: 72, yPct: 78, scale: 1.05 },
      pin: { id: 'pin', xPct: 92, yPct: 78, scale: 1.0 },
      action: { id: 'action', xPct: 65, yPct: 64, scale: 0.95 },
      taunt: { id: 'taunt', xPct: 93, yPct: 42, scale: 0.88 },
      switch: { id: 'switch', xPct: 73, yPct: 44, scale: 0.88 },
    },
  },
};

export function createDefaultProfile(): PlayerProfileData {
  const initialUnlocked = (rosterData.wrestlers as unknown as WrestlerProfile[])
    .filter((w) => w.unlocked)
    .map((w) => w.id);

  return {
    displayName: 'Sardar Mobeen',
    tag: 'MDS-PRO',
    totalMatches: 0,
    totalWins: 0,
    finisherCount: 0,
    reversalsLanded: 0,
    weaponsUsed: 0,
    unlockedWrestlers: initialUnlocked,
    unlockedArenas: [
      'iron_crown_grand',
      'championship_stadium',
      'steel_cage_arena',
      'iron_hell_cell_arena',
      'womens_gala_arena',
      'underground_pit',
    ],
    achievements: [],
    customWrestlers: [],
    titleHistory: JSON.parse(JSON.stringify(INITIAL_TITLES)),
    career: {
      active: false,
      wrestlerId: 'tariq-al-mansoor',
      wrestlerName: 'Tariq Al-Mansoor',
      division: 'mens',
      week: 1,
      tier: 'Rookie Circuit',
      reputation: 50,
      fans: 1200,
      trainingPoints: 5,
      wins: 0,
      losses: 0,
      winStreak: 0,
      rivalId: 'julian-mercer',
      rivalHeat: 25,
      currentObjective: 'Win your Rookie Circuit debut match to build arena reputation.',
      completedEvents: [],
      attributeBonuses: { power: 0, speed: 0, technical: 0, stamina: 0, toughness: 0, charisma: 0 },
    },
    womensJourneyStage: 0,
    championshipJourneyStage: 0,
    tagCareerStage: 0,
    tournament: {
      active: false,
      name: 'Sovereign of the Ring',
      style: 'sovereign_ring',
      playerWrestlerId: 'vektor-kron',
      round: 0,
      bracket: [],
    },
    trainingCompleted: [],
  };
}

export interface SaveSlotSummary {
  slot: number;
  exists: boolean;
  savedAt?: string;
  displayName?: string;
  careerWeek?: number;
  wins?: number;
}

export class SaveSystem {
  public loadSettings(): GameSettings {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      if (!raw) return structuredClone(DEFAULT_SETTINGS);
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...DEFAULT_SETTINGS,
        ...parsed,
        audio: { ...DEFAULT_SETTINGS.audio, ...(parsed.audio || {}) },
        controls: {
          ...DEFAULT_SETTINGS.controls,
          ...(parsed.controls || {}),
          buttonLayout: {
            ...DEFAULT_SETTINGS.controls.buttonLayout,
            ...(parsed.controls?.buttonLayout || {}),
          },
        },
      };
    } catch {
      return structuredClone(DEFAULT_SETTINGS);
    }
  }

  public saveSettings(settings: GameSettings): void {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore quota error
    }
  }

  public loadProfile(): PlayerProfileData {
    try {
      const raw = localStorage.getItem(STORAGE_PROFILE);
      if (!raw) return createDefaultProfile();
      const parsed = JSON.parse(raw) as Partial<PlayerProfileData>;
      const def = createDefaultProfile();
      return {
        ...def,
        ...parsed,
        career: { ...def.career, ...(parsed.career || {}) },
        tournament: { ...def.tournament, ...(parsed.tournament || {}) },
      };
    } catch {
      return createDefaultProfile();
    }
  }

  public saveProfile(profile: PlayerProfileData): void {
    try {
      localStorage.setItem(STORAGE_PROFILE, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }

  public saveSlot(slot: number, profile: PlayerProfileData): void {
    try {
      const payload = {
        savedAt: new Date().toISOString(),
        profile,
      };
      localStorage.setItem(`${STORAGE_SLOT_PREFIX}${slot}`, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  public loadSlot(slot: number): PlayerProfileData | null {
    try {
      const raw = localStorage.getItem(`${STORAGE_SLOT_PREFIX}${slot}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { profile: PlayerProfileData };
      if (!parsed.profile) return null;
      this.saveProfile(parsed.profile);
      return parsed.profile;
    } catch {
      return null;
    }
  }

  public deleteSlot(slot: number): void {
    try {
      localStorage.removeItem(`${STORAGE_SLOT_PREFIX}${slot}`);
    } catch {
      // ignore
    }
  }

  public listSlots(): SaveSlotSummary[] {
    return [1, 2, 3].map((slot) => {
      try {
        const raw = localStorage.getItem(`${STORAGE_SLOT_PREFIX}${slot}`);
        if (!raw) return { slot, exists: false };
        const parsed = JSON.parse(raw) as { savedAt: string; profile: PlayerProfileData };
        return {
          slot,
          exists: true,
          savedAt: parsed.savedAt,
          displayName: parsed.profile.displayName,
          careerWeek: parsed.profile.career?.week ?? 1,
          wins: parsed.profile.totalWins ?? 0,
        };
      } catch {
        return { slot, exists: false };
      }
    });
  }

  public exportProfileJson(profile: PlayerProfileData): string {
    return JSON.stringify({ game: 'IRON CROWN: WRESTLING REVOLUTION', version: '1.0.0', profile }, null, 2);
  }

  public importProfileJson(jsonStr: string): PlayerProfileData | null {
    try {
      const parsed = JSON.parse(jsonStr) as { profile?: PlayerProfileData };
      if (!parsed.profile || typeof parsed.profile.displayName !== 'string') return null;
      this.saveProfile(parsed.profile);
      return parsed.profile;
    } catch {
      return null;
    }
  }
}
