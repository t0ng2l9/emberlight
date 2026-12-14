import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { buildPrologueBattleInit } from '../../src/core/meta/battleInit';
import { BattleSim } from '../../src/core/sim/battleSim';
import type { SimEvent } from '../../src/core/types';
import { MAX_STEPS_PER_FRAME, SimLoop } from '../../src/render/battle/simLoop';

describe('SimLoop', () => {
  const config = loadGameConfig();

  function makeWaveSim(): BattleSim {
    const sim = new BattleSim(config, buildPrologueBattleInit(config, 0));
    sim.dispatch({ type: 'startWave' });
    return sim;
  }

  it('steps at 1x, 2x, and 8x speed and respects pause', () => {
    const sim = makeWaveSim();
    const received: SimEvent[] = [];
    const loop = new SimLoop(sim, (e) => received.push(...e));

    // 1x: 100ms = 2 ticks (TICK_MS=50)
    loop.speed = 1;
    loop.update(100);
    expect(sim.state.tick).toBe(2);

    // 2x: 100ms = 4 ticks
    loop.speed = 2;
    loop.update(100);
    expect(sim.state.tick).toBe(6);

    // 8x: 50ms = 8 ticks
    loop.speed = 8;
    loop.update(50);
    expect(sim.state.tick).toBe(14);

    // Paused: 0 ticks
    loop.paused = true;
    loop.update(500);
    expect(sim.state.tick).toBe(14);
  });

  it('applies timeScale (0.3 slow-mo) and caps steps per frame at 10', () => {
    const sim = makeWaveSim();
    const loop = new SimLoop(sim, () => undefined);

    loop.speed = 1;
    loop.timeScale = 0.3;
    // 100ms * 0.3 = 30ms -> 0 ticks, alpha = 0.6
    loop.update(100);
    expect(sim.state.tick).toBe(0);
    expect(loop.alpha).toBeCloseTo(0.6, 5);

    // Another 100ms * 0.3 = 30ms -> total 60ms -> 1 tick, remainder 10ms -> alpha 0.2
    loop.update(100);
    expect(sim.state.tick).toBe(1);
    expect(loop.alpha).toBeCloseTo(0.2, 5);

    // Huge delta spike is capped to MAX_STEPS_PER_FRAME (10)
    loop.timeScale = 1;
    loop.update(5000);
    expect(sim.state.tick).toBe(1 + MAX_STEPS_PER_FRAME);
  });

  it('composes inputScale and fxScale via min() so FX recovery never clobbers targeting bullet-time', () => {
    const sim = makeWaveSim();
    const loop = new SimLoop(sim, () => undefined);

    // Player enters 0.25x targeting bullet-time
    loop.inputScale = 0.25;
    expect(loop.timeScale).toBe(0.25);

    // Boss phase slow-mo (0.3) starts and finishes -> must not override 0.25x
    loop.fxScale = 0.3;
    expect(loop.timeScale).toBe(0.25);

    // Hitstop (0.08) temporarily slows further -> takes min = 0.08
    loop.fxScale = 0.08;
    expect(loop.timeScale).toBe(0.08);

    // FX finishes (returns to 1) -> inputScale 0.25x remains intact
    loop.fxScale = 1;
    expect(loop.timeScale).toBe(0.25);

    // Player cancels targeting -> returns to 1
    loop.inputScale = 1;
    expect(loop.timeScale).toBe(1);
  });
});
