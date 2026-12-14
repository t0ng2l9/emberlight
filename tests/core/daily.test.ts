import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { buildPrologueBattleInit } from '../../src/core/meta/battleInit';
import { dailyConfig } from '../../src/core/meta/daily';
import { BattleSim } from '../../src/core/sim/battleSim';

describe('dailyConfig & prologue battleInit', () => {
  const cfg = loadGameConfig();

  it('produces identical dailyConfig for the same date with 2 distinct valid modifiers', () => {
    const d1 = dailyConfig(20261205, cfg);
    const d2 = dailyConfig(20261205, cfg);
    const d3 = dailyConfig(20261206, cfg);

    expect(d1).toEqual(d2);
    expect(d1.seed).not.toBe(d3.seed);
    expect(cfg.keepers.has(d1.keeper)).toBe(true);
    expect(d1.modifiers[0]).not.toBe(d1.modifiers[1]);
    expect(cfg.modifiers.has(d1.modifiers[0])).toBe(true);
    expect(cfg.modifiers.has(d1.modifiers[1])).toBe(true);
  });

  it('builds valid BattleInit for streamlined guided prologue battle(s)', () => {
    expect(cfg.prologue.battles.length).toBeGreaterThanOrEqual(1);
    for (let i = 0; i < cfg.prologue.battles.length; i++) {
      const init = buildPrologueBattleInit(cfg, i);
      const sim = new BattleSim(cfg, init);
      expect(sim.state.phase).toBe('build');
      expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);
    }
  });
});
