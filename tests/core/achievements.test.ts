import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { checkAchievements } from '../../src/core/meta/achievements';
import { createDefaultProfile } from '../../src/core/meta/profile';
import { createEmptyRunStats } from '../../src/core/run/runState';
import type { AchievementDef, ProfileV2, RunSummary } from '../../src/core/types';

function makeBaseSummary(): RunSummary {
  return {
    seed: 1,
    keeper: 'lamplighter',
    ascension: 0,
    mode: 'standard',
    result: 'lost',
    act: 1,
    floor: 0,
    score: 50,
    deck: Array.from({ length: 20 }, () => 'arrow_tower'),
    relics: ['oil_flask'],
    endedAt: 2000,
    killedBy: 'wisp',
    stats: {
      ...createEmptyRunStats(),
      restsUsed: 1,
      towerCardsPlayed: 5,
      tookDamage: true,
    },
  };
}

function satisfyAchievement(
  ach: AchievementDef,
  profile: ProfileV2,
  summary: RunSummary,
): void {
  const cond = ach.condition;
  switch (cond.kind) {
    case 'winWithKeeper':
      summary.result = 'won';
      summary.keeper = cond.keeper === 'any' ? 'lamplighter' : cond.keeper;
      break;
    case 'winAscension':
      summary.result = 'won';
      summary.ascension = cond.level;
      if (cond.keeper !== 'any') summary.keeper = cond.keeper;
      break;
    case 'reachAct':
      summary.act = cond.act;
      break;
    case 'defeatBoss':
      summary.stats.bossesKilled = [cond.boss];
      break;
    case 'winWithDeckAtMost':
      summary.result = 'won';
      summary.deck = Array.from({ length: cond.size }, () => 'arrow_tower');
      break;
    case 'winWithDeckAtLeast':
      summary.result = 'won';
      summary.deck = Array.from({ length: cond.size }, () => 'arrow_tower');
      break;
    case 'winWithRelicsAtLeast':
      summary.result = 'won';
      summary.relics = Array.from({ length: cond.count }, (_, i) => `r_${i}`);
      break;
    case 'winWithoutRest':
      summary.result = 'won';
      summary.stats.restsUsed = 0;
      break;
    case 'winWithoutTowerCards':
      summary.result = 'won';
      summary.stats.towerCardsPlayed = 0;
      break;
    case 'winFullHp':
      summary.result = 'won';
      summary.stats.tookDamage = false;
      break;
    case 'totalKills':
      profile.totals.kills = cond.count;
      break;
    case 'totalRuns':
      profile.totals.runs = cond.count;
      break;
    case 'killsInBattle':
      summary.stats.maxKillsInBattle = cond.count;
      break;
    case 'damageInHit':
      summary.stats.maxHit = cond.amount;
      break;
    case 'maxChargeReached':
      summary.stats.maxCharge = 10;
      break;
    case 'hexStacksOnEnemy':
      summary.stats.maxHex = cond.stacks;
      break;
    case 'barricadeBlockedDamage':
      summary.stats.barricadeDamage = cond.amount;
      break;
    case 'suppliesInBattle':
      summary.stats.maxSuppliesInBattle = cond.amount;
      break;
    case 'trueEnding':
      summary.result = 'trueEnding';
      break;
    case 'accountLevel':
      profile.account.level = cond.level;
      break;
    case 'masteryLevel': {
      const k = cond.keeper === 'any' ? 'lamplighter' : cond.keeper;
      profile.keepers[k]!.masteryXp = 1620;
      break;
    }
    case 'codexPercent':
      break;
    case 'dailyCompleted':
      profile.totals.dailyCompleted = cond.count;
      break;
  }
}

describe('all 40 achievements', () => {
  const cfg = loadGameConfig();

  it('has exactly 40 achievements and triggers each one individually without duplicates', () => {
    expect(cfg.achievements).toHaveLength(40);

    for (const ach of cfg.achievements) {
      const profile = createDefaultProfile(cfg, 1000);
      const summary = makeBaseSummary();

      // Should not unlock before condition is met
      expect(checkAchievements(profile, cfg, { summary })).not.toContain(ach.id);

      // Satisfy condition -> unlocks
      satisfyAchievement(ach, profile, summary);
      expect(checkAchievements(profile, cfg, { summary })).toContain(ach.id);

      // Already unlocked -> must not re-unlock
      profile.achievements[ach.id] = 2000;
      expect(checkAchievements(profile, cfg, { summary })).not.toContain(ach.id);
    }
  });
});
