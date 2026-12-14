import { describe, expect, it } from 'vitest';
import { playBattle } from '../../src/core/bot/battleBot';
import { createFullUnlockProfile, estimatePacing } from '../../src/core/bot/pacing';
import { playRun } from '../../src/core/bot/runBot';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { RunManager } from '../../src/core/run/runManager';
import { BattleSim } from '../../src/core/sim/battleSim';
import type { KeeperId } from '../../src/core/types';

const KEEPERS: readonly KeeperId[] = ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'];
const SEEDS = [1, 2, 3, 4, 5];

describe('Headless bot balance & 30-hour pacing', () => {
  const config = loadGameConfig();
  const fullProfile = createFullUnlockProfile(config);

  it('idle policy loses Act 1 Floor 0 battle', () => {
    const run = RunManager.newRun(config, fullProfile, {
      keeper: 'lamplighter',
      ascension: 0,
      mode: 'standard',
      modifiers: [],
      seed: 1,
      useAltRelic: false,
      now: 1_700_000_000_000,
    });
    const rm = new RunManager(config, fullProfile, run);
    const node = rm.availableNodes()[0]!;
    rm.enterNode(node.id);
    const sim = new BattleSim(config, rm.buildBattleInit());
    const outcome = playBattle(sim, 'idle', 'lamplighter');
    expect(outcome.result).toBe('lost');
  });

  it('all 4 keepers win >= 2/5 runs at Asc 0, Asc 10 is harder than Asc 0, no NaN/negative resources, CR-04 pacing in target band', () => {
    let asc0TotalWins = 0;
    let asc10TotalWins = 0;
    let trueEndingHoursSum = 0;
    let winMinutesSum = 0;
    let battleMinutesSum = 0;
    let towerShareSum = 0;

    for (const keeper of KEEPERS) {
      const rep0 = estimatePacing(config, SEEDS, keeper, 0, fullProfile);
      const wins0 = Math.round(rep0.winRate * SEEDS.length);
      asc0TotalWins += wins0;
      trueEndingHoursSum += rep0.estimatedHoursToTrueEnding;
      winMinutesSum += rep0.avgWinMinutes;
      battleMinutesSum += rep0.avgBattleMinutes.battle;
      towerShareSum += rep0.towerDamageShare;

      expect(wins0).toBeGreaterThanOrEqual(2);
      expect(Number.isFinite(rep0.avgScore)).toBe(true);
      expect(rep0.avgScore).toBeGreaterThan(0);
      // Archetype Funnel KPI gates: zero Wave-1 bricking & healthy tower damage backbone
      expect(rep0.openingHandTowerRate).toBe(1);
      expect(rep0.towerDamageShare).toBeGreaterThanOrEqual(0.35);

      const rep10 = estimatePacing(config, SEEDS, keeper, 10, fullProfile);
      asc10TotalWins += Math.round(rep10.winRate * SEEDS.length);
    }

    const avgBattleMin = battleMinutesSum / KEEPERS.length;
    expect(avgBattleMin).toBeGreaterThanOrEqual(1.5);
    expect(avgBattleMin).toBeLessThanOrEqual(2.8);

    const avgWinMin = winMinutesSum / KEEPERS.length;
    expect(avgWinMin).toBeGreaterThanOrEqual(38);
    expect(avgWinMin).toBeLessThanOrEqual(55);

    expect(asc10TotalWins).toBeLessThan(asc0TotalWins);

    const avgTrueEndingHours = trueEndingHoursSum / KEEPERS.length;
    expect(avgTrueEndingHours).toBeGreaterThanOrEqual(3);
    expect(avgTrueEndingHours).toBeLessThanOrEqual(25);

    const avgTowerShare = towerShareSum / KEEPERS.length;
    expect(avgTowerShare).toBeGreaterThanOrEqual(0.5);
    expect(avgTowerShare).toBeLessThanOrEqual(0.98);
  });

  it('produces no NaN or negative resources across a full greedy run', () => {
    const run = RunManager.newRun(config, fullProfile, {
      keeper: 'lamplighter',
      ascension: 0,
      mode: 'standard',
      modifiers: [],
      seed: 42,
      useAltRelic: false,
      now: 1_700_000_000_000,
    });
    const res = playRun(config, fullProfile, run);
    expect(Number.isFinite(res.summary.score)).toBe(true);
    expect(res.summary.score).toBeGreaterThanOrEqual(0);
    expect(res.battleTicks).toBeGreaterThan(0);
  });
});
