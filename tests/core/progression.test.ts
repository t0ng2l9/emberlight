import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { createDefaultProfile } from '../../src/core/meta/profile';
import {
  accountLevelFromXp,
  applyRunEnd,
  cardPoolFor,
  masteryLevelFromXp,
  relicPoolFor,
} from '../../src/core/meta/progression';
import { createEmptyRunStats } from '../../src/core/run/runState';
import type { RunSummary } from '../../src/core/types';

function makeSummary(overrides?: Partial<RunSummary>): RunSummary {
  return {
    seed: 1,
    keeper: 'lamplighter',
    ascension: 0,
    mode: 'standard',
    result: 'won',
    act: 3,
    floor: 10,
    score: 400,
    deck: ['arrow_tower', 'fireball'],
    relics: ['oil_flask'],
    endedAt: 2000,
    killedBy: null,
    stats: createEmptyRunStats(),
    ...overrides,
  };
}

describe('meta progression & unlocks', () => {
  const cfg = loadGameConfig();

  it('computes exact account level and mastery boundaries', () => {
    expect(accountLevelFromXp(0, cfg.balance)).toEqual({ level: 1, intoLevel: 0, needed: 80 });
    expect(accountLevelFromXp(79, cfg.balance)).toEqual({ level: 1, intoLevel: 79, needed: 80 });
    expect(accountLevelFromXp(80, cfg.balance)).toEqual({ level: 2, intoLevel: 0, needed: 95 });
    expect(accountLevelFromXp(4085, cfg.balance)).toEqual({ level: 20, intoLevel: 0, needed: 0 });
    expect(accountLevelFromXp(99999, cfg.balance)).toEqual({ level: 20, intoLevel: 0, needed: 0 });

    expect(masteryLevelFromXp(0, cfg.balance)).toBe(1);
    expect(masteryLevelFromXp(100, cfg.balance)).toBe(2);
    expect(masteryLevelFromXp(1620, cfg.balance)).toBe(10);
  });

  it('unlocks act4 after all 4 keepers win once, unlocks ascension 1 after asc 0 win, and grants 0 XP in custom mode', () => {
    let profile = createDefaultProfile(cfg, 1000);

    // Custom mode grants nothing
    const customRes = applyRunEnd(
      profile,
      cfg,
      makeSummary({ mode: 'custom', score: 999 }),
      2000,
    );
    expect(customRes.xpGained).toBe(0);
    expect(customRes.profile.account.xp).toBe(0);
    expect(customRes.profile.history).toHaveLength(0);
    expect(customRes.newAchievements).toHaveLength(0);

    // Win with each of the 4 keepers
    for (const keeper of ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'] as const) {
      const res = applyRunEnd(profile, cfg, makeSummary({ keeper, ascension: 0, score: 300 }), 3000);
      profile = res.profile;
      expect(profile.keepers[keeper]!.maxAscension).toBe(1);
      expect(profile.keepers[keeper]!.wins).toBe(1);
    }

    expect(profile.act4Unlocked).toBe(true);
    expect(profile.account.level).toBeGreaterThan(1);
    expect(profile.unlocks.length).toBeGreaterThan(0);
  });

  it('filters cardPoolFor and relicPoolFor by unlocks in standard mode and unlocks all in daily mode', () => {
    const fresh = createDefaultProfile(cfg, 1000);
    const stdCards = cardPoolFor(fresh, cfg, 'lamplighter', 'standard');
    const dailyCards = cardPoolFor(fresh, cfg, 'lamplighter', 'daily');

    // thermal_core requires account level 2; workshop requires mastery level 2
    expect(stdCards).not.toContain('thermal_core');
    expect(stdCards).not.toContain('workshop');
    expect(dailyCards).toContain('thermal_core');
    expect(dailyCards).toContain('workshop');

    const stdRelics = relicPoolFor(fresh, cfg, 'lamplighter', 'standard');
    const dailyRelics = relicPoolFor(fresh, cfg, 'lamplighter', 'daily');
    expect(stdRelics).not.toContain('quick_satchel');
    expect(dailyRelics).toContain('quick_satchel');
  });
});
