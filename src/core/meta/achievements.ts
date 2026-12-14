import type { GameConfig } from '../config/loadConfig';
import type { AchievementCondition, ProfileV2, RunSummary } from '../types';
import { codexCompletionPercent } from './codex';
import { masteryLevelFromXp } from './unlocks';

function isWinSummary(summary: RunSummary | undefined): boolean {
  return summary !== undefined && (summary.result === 'won' || summary.result === 'trueEnding');
}

function matchesCondition(
  cond: AchievementCondition,
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  summary: RunSummary | undefined,
): boolean {
  switch (cond.kind) {
    case 'winWithKeeper':
      if (!isWinSummary(summary)) return false;
      return cond.keeper === 'any' || summary!.keeper === cond.keeper;

    case 'winAscension':
      if (!isWinSummary(summary)) return false;
      return (
        summary!.ascension >= cond.level &&
        (cond.keeper === 'any' || summary!.keeper === cond.keeper)
      );

    case 'reachAct':
      return summary !== undefined && summary.act >= cond.act;

    case 'defeatBoss':
      return summary !== undefined && summary.stats.bossesKilled.includes(cond.boss);

    case 'winWithDeckAtMost':
      return isWinSummary(summary) && summary!.deck.length <= cond.size;

    case 'winWithDeckAtLeast':
      return isWinSummary(summary) && summary!.deck.length >= cond.size;

    case 'winWithRelicsAtLeast':
      return isWinSummary(summary) && summary!.relics.length >= cond.count;

    case 'winWithoutRest':
      return isWinSummary(summary) && summary!.stats.restsUsed === 0;

    case 'winWithoutTowerCards':
      return isWinSummary(summary) && summary!.stats.towerCardsPlayed === 0;

    case 'winFullHp':
      return isWinSummary(summary) && !summary!.stats.tookDamage;

    case 'totalKills':
      return profile.totals.kills >= cond.count;

    case 'totalRuns':
      return profile.totals.runs >= cond.count;

    case 'killsInBattle':
      return summary !== undefined && summary.stats.maxKillsInBattle >= cond.count;

    case 'damageInHit':
      return summary !== undefined && summary.stats.maxHit >= cond.amount;

    case 'maxChargeReached':
      return summary !== undefined && summary.stats.maxCharge >= config.balance.battle.maxCharge;

    case 'hexStacksOnEnemy':
      return summary !== undefined && summary.stats.maxHex >= cond.stacks;

    case 'barricadeBlockedDamage':
      return summary !== undefined && summary.stats.barricadeDamage >= cond.amount;

    case 'suppliesInBattle':
      return summary !== undefined && summary.stats.maxSuppliesInBattle >= cond.amount;

    case 'trueEnding':
      return profile.trueEndingSeen || summary?.result === 'trueEnding';

    case 'accountLevel':
      return profile.account.level >= cond.level;

    case 'masteryLevel': {
      if (cond.keeper === 'any') {
        for (const ks of Object.values(profile.keepers)) {
          if (masteryLevelFromXp(ks.masteryXp, config.balance) >= cond.level) {
            return true;
          }
        }
        return false;
      }
      const ks = profile.keepers[cond.keeper];
      return ks !== undefined && masteryLevelFromXp(ks.masteryXp, config.balance) >= cond.level;
    }

    case 'codexPercent':
      return codexCompletionPercent(profile, config) >= cond.pct;

    case 'dailyCompleted':
      return profile.totals.dailyCompleted >= cond.count;
  }
}

export function checkAchievements(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  ctx: { summary?: RunSummary },
): string[] {
  if (ctx.summary?.mode === 'custom') {
    return [];
  }

  const newlyUnlocked: string[] = [];
  for (const ach of config.achievements) {
    if (profile.achievements[ach.id] !== undefined) {
      continue;
    }
    if (matchesCondition(ach.condition, profile, config, ctx.summary)) {
      newlyUnlocked.push(ach.id);
    }
  }
  return newlyUnlocked;
}
