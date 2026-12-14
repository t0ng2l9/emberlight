import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createFullUnlockProfile,
  estimatePacing,
  getAllKeepersUnlockLevel,
  getKeeperUnlockLevel,
  type PacingReport,
  xpForAccountLevel,
} from '../src/core/bot/pacing';
import { playRun } from '../src/core/bot/runBot';
import { loadGameConfig } from '../src/core/config/loadConfig';
import { createDefaultProfile } from '../src/core/meta/profile';
import { applyRunEnd } from '../src/core/meta/progression';
import { RunManager } from '../src/core/run/runManager';
import type { KeeperId, ProfileV2, UnlockToken } from '../src/core/types';

const KEEPERS: readonly KeeperId[] = ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'];
const SEEDS = [1, 2, 3, 4, 5];

function fmt(n: number, digits = 2): string {
  return Number.isFinite(n) ? n.toFixed(digits) : '0.00';
}

function renderTable(title: string, rows: Array<{ keeper: KeeperId; report: PacingReport }>): string {
  const lines: string[] = [
    `## ${title}`,
    '',
    '| 守夜人 | 场次 | 胜率 | 塔伤占比 | 首手有塔 | 普通战均时(分) | 精英战均时(分) | Boss战均时(分) | 胜局均时(分) | 均分 | 真结局预估(时) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];

  let sumWin = 0;
  let sumTower = 0;
  let sumOpenTower = 0;
  let sumScore = 0;
  let sumTrue = 0;

  for (const { keeper, report } of rows) {
    sumWin += report.winRate;
    sumTower += report.towerDamageShare;
    sumOpenTower += report.openingHandTowerRate;
    sumScore += report.avgScore;
    sumTrue += report.estimatedHoursToTrueEnding;

    lines.push(
      `| ${keeper} | ${report.runs} | ${fmt(report.winRate * 100, 0)}% | ${fmt(report.towerDamageShare * 100, 1)}% | ${fmt(report.openingHandTowerRate * 100, 0)}% | ${fmt(report.avgBattleMinutes.battle)} | ${fmt(report.avgBattleMinutes.elite)} | ${fmt(report.avgBattleMinutes.boss)} | ${fmt(report.avgWinMinutes)} | ${fmt(report.avgScore, 0)} | ${fmt(report.estimatedHoursToTrueEnding)} |`,
    );
  }

  const n = Math.max(1, rows.length);
  lines.push(
    `| **均值** | ${SEEDS.length * n} | **${fmt((sumWin / n) * 100, 0)}%** | **${fmt((sumTower / n) * 100, 1)}%** | **${fmt((sumOpenTower / n) * 100, 0)}%** | — | — | — | — | **${fmt(sumScore / n, 0)}** | **${fmt(sumTrue / n)}** |`,
  );
  lines.push('');
  return lines.join('\n');
}

function runProgressiveEstimate(keeper: KeeperId): PacingReport {
  const config = loadGameConfig();
  let profile: ProfileV2 = createDefaultProfile(config, 1_700_000_000_000);
  // Start progressive run at the level where the keeper becomes available (aligned with keepers.json)
  const startLvl = getKeeperUnlockLevel(keeper, config);
  const tokens = new Set<UnlockToken>();
  for (const lvl of config.unlocks) {
    if (lvl.level <= startLvl) {
      for (const token of lvl.tokens) tokens.add(token);
    }
  }
  tokens.add(`keeper:${keeper}`);
  profile.account.level = startLvl;
  profile.account.xp = xpForAccountLevel(startLvl, config);
  profile.unlocks = Array.from(tokens);

  // Advance profile progressively across the 5 seeds
  let wins = 0;
  let winMinSum = 0;
  let lossMinSum = 0;
  let totalMinSum = 0;
  let scoreSum = 0;
  const battleSum = { battle: 0, elite: 0, boss: 0 };
  const battleCnt = { battle: 0, elite: 0, boss: 0 };
  let totalTowerDmg = 0;
  let totalSpellDmg = 0;
  let totalStructDmg = 0;
  let openTowerCnt = 0;
  let totalBattles = 0;

  for (const seed of SEEDS) {
    const run = RunManager.newRun(config, profile, {
      keeper,
      ascension: 0,
      mode: 'standard',
      modifiers: [],
      seed,
      useAltRelic: false,
      now: 1_700_000_000_000,
    });
    const res = playRun(config, profile, run);
    const nonBattle = Math.max(0, res.nodes - res.battles.length);
    const runMin = (res.battleTicks / 20 / 60) * 1.25 + nonBattle * 1.0 + 1.5;
    totalMinSum += runMin;
    scoreSum += res.summary.score;
    const isWin = res.summary.result === 'won' || res.summary.result === 'trueEnding';
    if (isWin) {
      wins += 1;
      winMinSum += runMin;
    } else {
      lossMinSum += runMin;
    }
    for (const b of res.battles) {
      totalTowerDmg += b.towerDamage;
      totalSpellDmg += b.spellDamage;
      totalStructDmg += b.structureDamage;
      totalBattles += 1;
      if (b.openingHandHasTower) openTowerCnt += 1;
      if (b.nodeType === 'battle' || b.nodeType === 'elite' || b.nodeType === 'boss') {
        battleSum[b.nodeType] += (b.ticks / 20 / 60) * 1.25;
        battleCnt[b.nodeType] += 1;
      }
    }
    profile = applyRunEnd(profile, config, res.summary, res.summary.endedAt).profile;
  }

  const runs = SEEDS.length;
  const winRate = wins / runs;
  const avgRunMin = totalMinSum / runs;
  const avgWinMin = wins > 0 ? winMinSum / wins : avgRunMin;
  const avgLossMin = runs - wins > 0 ? lossMinSum / (runs - wins) : 0;
  const avgScore = Math.max(1, scoreSum / runs);
  const maxLevelXp = xpForAccountLevel(config.balance.progression.accountMaxLevel, config);
  const unlockAllKeepersXp = xpForAccountLevel(getAllKeepersUnlockLevel(config), config);
  const estimatedHoursToMaxLevel = ((maxLevelXp / avgScore) * avgRunMin) / 60;
  const hoursToUnlock = ((unlockAllKeepersXp / avgScore) * avgRunMin) / 60;
  const estimatedHoursToTrueEnding =
    hoursToUnlock + (4 * (1 / Math.max(0.25, winRate)) * avgWinMin) / 60;

  const totalDmg = Math.max(1, totalTowerDmg + totalSpellDmg + totalStructDmg);
  return {
    runs,
    winRate,
    avgWinMinutes: avgWinMin,
    avgLossMinutes: avgLossMin,
    avgBattleMinutes: {
      battle: battleCnt.battle > 0 ? battleSum.battle / battleCnt.battle : 0,
      elite: battleCnt.elite > 0 ? battleSum.elite / battleCnt.elite : 0,
      boss: battleCnt.boss > 0 ? battleSum.boss / battleCnt.boss : 0,
    },
    avgScore,
    estimatedHoursToMaxLevel,
    estimatedHoursToLevel30: estimatedHoursToMaxLevel,
    estimatedHoursToTrueEnding,
    towerDamageShare: totalTowerDmg / totalDmg,
    spellDamageShare: totalSpellDmg / totalDmg,
    openingHandTowerRate: totalBattles > 0 ? openTowerCnt / totalBattles : 1,
  };
}

function main(): void {
  const config = loadGameConfig();
  const fullProfile = createFullUnlockProfile(config);

  const fullRows = KEEPERS.map((keeper) => ({
    keeper,
    report: estimatePacing(config, SEEDS, keeper, 0, fullProfile),
  }));

  const progRows = KEEPERS.map((keeper) => ({
    keeper,
    report: runProgressiveEstimate(keeper),
  }));

  const asc10Rows = KEEPERS.map((keeper) => ({
    keeper,
    report: estimatePacing(config, SEEDS, keeper, 10, fullProfile),
  }));

  const md = [
    '# 《余烬灯塔 EMBERLIGHT》无头机器人平衡与 30 小时节奏报告',
    '',
    '> 由 `npm run pacing` (`scripts/pacing-report.ts`) 自动生成。种子：`1..5`，策略：`greedy`。',
    '',
    renderTable('全解锁环境（誓约 0）', fullRows),
    renderTable('渐进解锁环境（誓约 0）', progRows),
    renderTable('高压对照（全解锁 · 誓约 10）', asc10Rows),
  ].join('\n');

  const outPath = resolve(process.cwd(), 'docs/PACING.md');
  writeFileSync(outPath, md, 'utf-8');
  process.stdout.write(`Wrote pacing report to ${outPath}\n`);
}

main();
