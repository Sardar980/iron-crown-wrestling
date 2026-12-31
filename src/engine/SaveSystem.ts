import { INITIAL_TITLES } from '../data/matchTypes';
import rosterData from '../data/rosterData.json';
import type { GameSettings, GraphicsQuality, PlayerProfileData, WrestlerProfile } from '../types/game';

const STORAGE_SETTINGS = 'icwr_settings_v20';
const STORAGE_PROFILE = 'icwr_profile_autosave_v11';
const STORAGE_SLOT_PREFIX = 'icwr_save_slot_';

/**
 * Auto-detect optimal graphics preset on first launch (mid-range Android Mali/Adreno optimization).
 */
export function detectHardwarePreset(): { graphics: GraphicsQuality; fpsCap: 30 | 60; cheerleaders: boolean } {
  try {
    const cores = navigator.hardwareConcurrency || 4;
    const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
    const isAndroid = /Android/i.test(navigator.userAgent || '');
    if (isAndroid && (mem <= 4 || cores <= 4)) {
      return { graphics: 'medium', fpsCap: 30, cheerleaders: true };
    }
    if (isAndroid && mem <= 6) {
      return { graphics: 'high', fpsCap: 60, cheerleaders: true };
    }
    return { graphics: 'high', fpsCap: 60, cheerleaders: true };
  } catch {
    return { graphics: 'high', fpsCap: 60, cheerleaders: true };
  }
}

export function createDefaultSettings(): GameSettings {
  const hw = detectHardwarePreset();
  return {
    graphics: hw.graphics,
    fpsCap: hw.fpsCap,
    dynamicResolution: true,
    difficulty: 'pro',
    entrancesEnabled: true,
    stagePerformersEnabled: true,
    cheerleadersEnabled: hw.cheerleaders,
    slowMoReplayEnabled: true,
    audio: {
      entranceMusic: 0.80,
      music: 0.62,
      crowd: 0.74,
      commentary: 0.75,
      announcer: 0.85,
      sfx: 0.94,
      menu: 0.68,
      announcerVoice: 'stinger_only',
    },
    controls: {
      joystickSensitivity: 1.0,
      hapticsEnabled: true,
      autoLandscape: true,
      showControlHints: true,
      showTouchControlsOnDesktop: false,
      // Strictly tucked into outer bottom-right corner — keeps ring center 100% clear!
      buttonLayout: {
        strike: { id: 'strike', xPct: 88, yPct: 86, scale: 0.94 },
        heavy: { id: 'heavy', xPct: 95, yPct: 76, scale: 0.90 },
        grapple: { id: 'grapple', xPct: 82, yPct: 76, scale: 0.90 },
        reverse: { id: 'reverse', xPct: 88, yPct: 66, scale: 0.88 },
        finisher: { id: 'finisher', xPct: 76, yPct: 88, scale: 0.92 },
        pin: { id: 'pin', xPct: 95, yPct: 89, scale: 0.86 },
        action: { id: 'action', xPct: 76, yPct: 75, scale: 0.82 },
        taunt: { id: 'taunt', xPct: 95, yPct: 63, scale: 0.78 },
        switch: { id: 'switch', xPct: 82, yPct: 63, scale: 0.78 },
      },
    },
  };
}

export const DEFAULT_SETTINGS: GameSettings = createDefaultSettings();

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
      'iron_pulse_weekly',
      'grand_crown_stadium',
      'iron_crown_grand',
      'steel_cage_arena',
      'iron_hell_cell_arena',
      'womens_gala_arena',
      'underground_pit',
    ],
    achievements: [],
    customWrestlers: [],
    wrestlerOutfits: {},
    titleHistory: JSON.parse(JSON.stringify(INITIAL_TITLES)),
    ironCase: {
      holderId: 'tariq-al-mansoor',
      holderName: 'Tariq Al-Mansoor',
      available: true,
      cashedInCount: 0,
    },
    eventHistory: [],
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
      contractTier: 'Iron Pulse Developmental Contract',
      currentObjective: 'Win your Iron Pulse Weekly debut match to climb the rankings.',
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
    const def = createDefaultSettings();
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      return {
        ...def,
        ...parsed,
        audio: { ...def.audio, ...(parsed.audio || {}) },
        controls: {
          ...def.controls,
          ...(parsed.controls || {}),
          buttonLayout: {
            ...def.controls.buttonLayout,
            ...(parsed.controls?.buttonLayout || {}),
          },
        },
      };
    } catch {
      return def;
    }
  }

  public saveSettings(settings: GameSettings): void {
    try {
      localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(settings));
    } catch { /* ignore */ }
  }

  public loadProfile(): PlayerProfileData {
    const def = createDefaultProfile();
    try {
      const raw = localStorage.getItem(STORAGE_PROFILE);
      if (!raw) return def;
      const parsed = JSON.parse(raw) as Partial<PlayerProfileData>;
      return {
        ...def,
        ...parsed,
        wrestlerOutfits: { ...(parsed.wrestlerOutfits || {}) },
        ironCase: { ...def.ironCase, ...(parsed.ironCase || {}) },
        career: { ...def.career, ...(parsed.career || {}) },
        tournament: { ...def.tournament, ...(parsed.tournament || {}) },
      };
    } catch {
      return def;
    }
  }

  public saveProfile(profile: PlayerProfileData): void {
    try {
      localStorage.setItem(STORAGE_PROFILE, JSON.stringify(profile));
    } catch { /* ignore */ }
  }

  public saveSlot(slot: number, profile: PlayerProfileData): void {
    try {
      localStorage.setItem(`${STORAGE_SLOT_PREFIX}${slot}`, JSON.stringify({ savedAt: new Date().toISOString(), profile }));
    } catch { /* ignore */ }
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
    } catch { /* ignore */ }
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
}
