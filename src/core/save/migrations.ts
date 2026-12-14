import type { GameConfig } from '../config/loadConfig';
import type { ProfileV2 } from '../types';
import { createDefaultProfile, createDefaultSettings } from './defaults';

interface LegacyV1Save {
  version?: number;
  settings?: Partial<ProfileV2['settings']>;
  levels?: Record<string, { cleared?: boolean }>;
  clearedLevels?: string[];
  shards?: number;
  talents?: Record<string, number>;
}

export function migrateV1ToV2(
  rawV1: unknown,
  config: GameConfig,
  now: number,
): ProfileV2 {
  const base = createDefaultProfile(config, now);
  if (typeof rawV1 !== 'object' || rawV1 === null) {
    return base;
  }

  const v1 = rawV1 as LegacyV1Save;
  const defSettings = createDefaultSettings();
  if (v1.settings && typeof v1.settings === 'object') {
    base.settings = {
      masterVolume:
        typeof v1.settings.masterVolume === 'number'
          ? v1.settings.masterVolume
          : defSettings.masterVolume,
      musicVolume:
        typeof v1.settings.musicVolume === 'number'
          ? v1.settings.musicVolume
          : defSettings.musicVolume,
      sfxVolume:
        typeof v1.settings.sfxVolume === 'number'
          ? v1.settings.sfxVolume
          : defSettings.sfxVolume,
      fullscreen:
        typeof v1.settings.fullscreen === 'boolean'
          ? v1.settings.fullscreen
          : defSettings.fullscreen,
      defaultSpeed:
        v1.settings.defaultSpeed === 1 || v1.settings.defaultSpeed === 2
          ? v1.settings.defaultSpeed
          : defSettings.defaultSpeed,
      screenShake:
        typeof v1.settings.screenShake === 'boolean'
          ? v1.settings.screenShake
          : defSettings.screenShake,
      showDamageNumbers:
        typeof v1.settings.showDamageNumbers === 'boolean'
          ? v1.settings.showDamageNumbers
          : defSettings.showDamageNumbers,
    };
  }

  let anyCleared = false;
  if (v1.levels && typeof v1.levels === 'object') {
    for (const entry of Object.values(v1.levels)) {
      if (entry && entry.cleared === true) {
        anyCleared = true;
        break;
      }
    }
  }
  if (Array.isArray(v1.clearedLevels) && v1.clearedLevels.length > 0) {
    anyCleared = true;
  }

  base.prologueDone = anyCleared;
  base.run = null;
  return base;
}

/**
 * Migrate ProfileV2 -> ProfileV3 (CR-01):
 * Preserves account progress, keeper mastery, unlocks, codex, achievements, history, daily & settings;
 * clears incompatible in-progress v2 expedition run (lacks deterministic LightState).
 */
export function migrateV2ToV3(
  rawV2: Record<string, unknown>,
  config: GameConfig,
  now: number,
): ProfileV2 {
  const base = createDefaultProfile(config, now);
  return {
    ...base,
    ...(rawV2 as Partial<ProfileV2>),
    version: 3,
    updatedAt: now,
    run: null,
  };
}
