import type { GameConfig } from '../config/loadConfig';
import { CURRENT_SAVE_VERSION } from '../constants';
import type { KeeperId, ProfileV2, Settings } from '../types';

export function createDefaultSettings(): Settings {
  return {
    masterVolume: 0.8,
    musicVolume: 0.6,
    sfxVolume: 0.8,
    fullscreen: false,
    defaultSpeed: 1,
    screenShake: true,
    showDamageNumbers: true,
  };
}

export function createDefaultProfile(config: GameConfig, now: number): ProfileV2 {
  const keepers: ProfileV2['keepers'] = {};
  for (const keeperId of config.keepers.keys()) {
    keepers[keeperId] = {
      masteryXp: 0,
      maxAscension: 0,
      wins: 0,
      runs: 0,
      bestScore: 0,
    };
  }

  return {
    version: CURRENT_SAVE_VERSION,
    createdAt: now,
    updatedAt: now,
    settings: createDefaultSettings(),
    account: { level: 1, xp: 0 },
    keepers,
    unlocks: [],
    codex: {
      cardsSeen: [],
      cardsOwned: [],
      relicsSeen: [],
      relicsOwned: [],
      enemies: [],
      events: [],
      consumables: [],
    },
    achievements: {},
    history: [],
    daily: {},
    prologueDone: false,
    act4Unlocked: false,
    trueEndingSeen: false,
    totals: {
      runs: 0,
      wins: 0,
      kills: 0,
      playTimeSec: 0,
      dailyCompleted: 0,
    },
    run: null,
  };
}

export function ensureKeeperStats(
  profile: ProfileV2,
  keeper: KeeperId,
): ProfileV2['keepers'][string] {
  let entry = profile.keepers[keeper];
  if (!entry) {
    entry = { masteryXp: 0, maxAscension: 0, wins: 0, runs: 0, bestScore: 0 };
    profile.keepers[keeper] = entry;
  }
  return entry;
}
