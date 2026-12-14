import { describe, expect, it } from 'vitest';
import { WaveSpawner } from '../../src/core/sim/spawner';
import type { WaveDef } from '../../src/core/types';

describe('WaveSpawner', () => {
  it('spawns first enemy at tick 0 when delayTicks=0 and respects intervalTicks', () => {
    const wave: WaveDef = {
      groups: [
        { enemy: 'wisp', count: 3, intervalTicks: 20, delayTicks: 0, spawn: 0 },
      ],
    };
    const spawner = new WaveSpawner(wave);

    expect(spawner.done).toBe(false);
    // Tick 0: first enemy spawns immediately
    const t0 = spawner.step();
    expect(t0).toHaveLength(1);
    expect(t0[0]!.enemyId).toBe('wisp');
    expect(spawner.done).toBe(false);

    // Ticks 1..19: empty
    for (let t = 1; t < 20; t++) {
      expect(spawner.step()).toHaveLength(0);
    }

    // Tick 20: second enemy
    expect(spawner.step()).toHaveLength(1);
    expect(spawner.done).toBe(false);

    // Ticks 21..39: empty
    for (let t = 21; t < 40; t++) {
      expect(spawner.step()).toHaveLength(0);
    }

    // Tick 40: third enemy -> done
    expect(spawner.step()).toHaveLength(1);
    expect(spawner.done).toBe(true);
    expect(spawner.step()).toHaveLength(0);
  });

  it('spawns all enemies in one tick when intervalTicks=0 and passes elite/hpMul', () => {
    const wave: WaveDef = {
      groups: [
        {
          enemy: 'crawler',
          count: 4,
          intervalTicks: 0,
          delayTicks: 10,
          spawn: 1,
          elite: { affixes: ['armored', 'swift'] },
          hpMul: 0.75,
        },
      ],
    };
    const spawner = new WaveSpawner(wave);

    for (let t = 0; t < 10; t++) {
      expect(spawner.step()).toHaveLength(0);
      expect(spawner.done).toBe(false);
    }

    const burst = spawner.step();
    expect(burst).toHaveLength(4);
    expect(spawner.done).toBe(true);
    for (const entry of burst) {
      expect(entry.enemyId).toBe('crawler');
      expect(entry.pathIndex).toBe(1);
      expect(entry.elite).toBe(true);
      expect(entry.affixes).toEqual(['armored', 'swift']);
      expect(entry.hpMul).toBe(0.75);
    }
  });
});
