import type { GameConfig } from '../config/loadConfig';
import { createDefaultProfile } from '../meta/profile';
import { RunManager } from '../run/runManager';
import type { KeeperId, ProfileV2, UnlockToken } from '../types';
import { playRun } from './runBot';

export interface PacingReport {
  runs: number;
  winRate: number;
  avgWinMinutes: number;
  avgLossMinutes: number;
  avgBattleMinutes: Record<'battle' | 'elite' | 'boss', number>;
  avgScore: number;
  estimatedHoursToMaxLevel: number;
  /** @deprecated Alias of estimatedHoursToMaxLevel kept for backward compatibility */
  estimatedHoursToLevel30: number;
  estimatedHoursToTrueEnding: number;
  towerDamageShare: number;
  spellDamageShare: number;
  openingHandTowerRate: number;
}

const HUMAN_TIME_FACTOR = 1.25;
const NON_BATTLE_NODE_MINUTES = 1.0;
const RUN_OVERHEAD_MINUTES = 1.5;
const WIN_RATE_FLOOR = 0.25;

export function xpForAccountLevel(targetLevel: number, config: GameConfig): number {
  const { accountXpBase, accountXpStep } = config.balance.progression;
  let total = 0;
  for (let lvl = 1; lvl < targetLevel; lvl++) {
    total += accountXpBase + (lvl - 1) * accountXpStep;
  }
  return total;
}

export function getKeeperUnlockLevel(keeper: KeeperId, config: GameConfig): number {
  const def = config.keepers.get(keeper);
  if (!def || def.unlock.type === 'default') return 1;
  if (def.unlock.type === 'account') return def.unlock.level;
  // bossClear: Act 1 Boss clear happens around account level (act + 1) => level 2 for Act 1
  return Math.min(config.balance.progression.accountMaxLevel, def.unlock.act + 1);
}

export function getAllKeepersUnlockLevel(config: GameConfig): number {
  let maxLvl = 1;
  for (const kId of config.keepers.keys()) {
    maxLvl = Math.max(maxLvl, getKeeperUnlockLevel(kId, config));
  }
  return maxLvl;
}

export function createFullUnlockProfile(config: GameConfig): ProfileV2 {
  const profile = createDefaultProfile(config, 1_700_000_000_000);
  const maxLevel = config.balance.progression.accountMaxLevel;
  profile.account.xp = xpForAccountLevel(maxLevel, config);
  profile.account.level = maxLevel;
  profile.prologueDone = true;
  const tokens = new Set<UnlockToken>();
  for (const lvl of config.unlocks) {
    for (const token of lvl.tokens) {
      tokens.add(token);
    }
  }
  for (const kId of config.keepers.keys()) {
    tokens.add(`keeper:${kId}`);
  }
  profile.unlocks = Array.from(tokens);
  return profile;
}

function ticksToBattleMinutes(ticks: number): number {
  return (ticks / 20 / 60) * HUMAN_TIME_FACTOR;
}

export function estimatePacing(
  config: GameConfig,
  seeds: number[],
  keeper: KeeperId,
  ascension: number,
  profileOverride?: Readonly<ProfileV2>,
): PacingReport {
  const profile = profileOverride ?? createFullUnlockProfile(config);
  const runs = seeds.length;

  let wins = 0;
  let winMinutesSum = 0;
  let lossMinutesSum = 0;
  let totalMinutesSum = 0;
  let scoreSum = 0;

  const battleSum: Record<'battle' | 'elite' | 'boss', number> = {
    battle: 0,
    elite: 0,
    boss: 0,
  };
  const battleCount: Record<'battle' | 'elite' | 'boss', number> = {
    battle: 0,
    elite: 0,
    boss: 0,
  };
  let totalTowerDmg = 0;
  let totalSpellDmg = 0;
  let totalStructureDmg = 0;
  let openingTowerCount = 0;
  let totalBattlesSeen = 0;

  for (const seed of seeds) {
    const run = RunManager.newRun(config, profile, {
      keeper,
      ascension,
      mode: 'standard',
      modifiers: [],
      seed,
      useAltRelic: false,
      now: 1_700_000_000_000,
    });
    const res = playRun(config, profile, run);
    const battleCountInRun = res.battles.length;
    const nonBattleNodes = Math.max(0, res.nodes - battleCountInRun);
    const runMinutes =
      ticksToBattleMinutes(res.battleTicks) +
      nonBattleNodes * NON_BATTLE_NODE_MINUTES +
      RUN_OVERHEAD_MINUTES;

    totalMinutesSum += runMinutes;
    scoreSum += res.summary.score;

    const isWin = res.summary.result === 'won' || res.summary.result === 'trueEnding';
    if (isWin) {
      wins += 1;
      winMinutesSum += runMinutes;
    } else {
      lossMinutesSum += runMinutes;
    }

    for (const b of res.battles) {
      totalTowerDmg += b.towerDamage;
      totalSpellDmg += b.spellDamage;
      totalStructureDmg += b.structureDamage;
      totalBattlesSeen += 1;
      if (b.openingHandHasTower) openingTowerCount += 1;
      if (b.nodeType === 'battle' || b.nodeType === 'elite' || b.nodeType === 'boss') {
        battleSum[b.nodeType] += ticksToBattleMinutes(b.ticks);
        battleCount[b.nodeType] += 1;
      }
    }
  }

  const winRate = runs > 0 ? wins / runs : 0;
  const avgRunMinutes = runs > 0 ? totalMinutesSum / runs : 0;
  const avgWinMinutes = wins > 0 ? winMinutesSum / wins : avgRunMinutes;
  const avgLossMinutes = runs - wins > 0 ? lossMinutesSum / (runs - wins) : 0;
  const avgScore = runs > 0 ? scoreSum / runs : 1;

  const avgBattleMinutes: Record<'battle' | 'elite' | 'boss', number> = {
    battle: battleCount.battle > 0 ? battleSum.battle / battleCount.battle : 0,
    elite: battleCount.elite > 0 ? battleSum.elite / battleCount.elite : 0,
    boss: battleCount.boss > 0 ? battleSum.boss / battleCount.boss : 0,
  };

  const safeAvgScore = Math.max(1, avgScore);
  const maxLevelXp = xpForAccountLevel(config.balance.progression.accountMaxLevel, config);
  const estimatedHoursToMaxLevel = ((maxLevelXp / safeAvgScore) * avgRunMinutes) / 60;

  const xpToUnlockAllKeepers = xpForAccountLevel(getAllKeepersUnlockLevel(config), config);
  const hoursToUnlockAllKeepers = ((xpToUnlockAllKeepers / safeAvgScore) * avgRunMinutes) / 60;
  const effectiveWinRate = Math.max(WIN_RATE_FLOOR, winRate);
  const estimatedHoursToTrueEnding =
    hoursToUnlockAllKeepers + (4 * (1 / effectiveWinRate) * avgWinMinutes) / 60;

  const totalDmg = Math.max(1, totalTowerDmg + totalSpellDmg + totalStructureDmg);
  const towerDamageShare = totalTowerDmg / totalDmg;
  const spellDamageShare = totalSpellDmg / totalDmg;
  const openingHandTowerRate = totalBattlesSeen > 0 ? openingTowerCount / totalBattlesSeen : 1;

  return {
    runs,
    winRate,
    avgWinMinutes,
    avgLossMinutes,
    avgBattleMinutes,
    avgScore,
    estimatedHoursToMaxLevel,
    estimatedHoursToLevel30: estimatedHoursToMaxLevel,
    estimatedHoursToTrueEnding,
    towerDamageShare,
    spellDamageShare,
    openingHandTowerRate,
  };
}
