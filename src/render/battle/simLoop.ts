import { TICK_MS } from '../../core/constants';
import type { BattleSim } from '../../core/sim/battleSim';
import type { SimEvent } from '../../core/types';

export const MAX_STEPS_PER_FRAME = 10;

export class SimLoop {
  private readonly sim: BattleSim;
  private readonly onEvents: (events: SimEvent[]) => void;
  private accumulator = 0;

  speed: 0.5 | 1 | 2 | 8 = 1;
  paused = false;
  inputScale = 1;
  fxScale = 1;

  get timeScale(): number {
    return Math.min(Math.max(0, this.inputScale), Math.max(0, this.fxScale));
  }

  set timeScale(value: number) {
    this.inputScale = value;
  }

  constructor(sim: BattleSim, onEvents: (events: SimEvent[]) => void) {
    this.sim = sim;
    this.onEvents = onEvents;
  }

  get alpha(): number {
    return Math.max(0, Math.min(1, this.accumulator / TICK_MS));
  }

  resetAccumulator(): void {
    this.accumulator = 0;
  }

  update(deltaMs: number): void {
    if (this.paused || deltaMs <= 0) return;
    if (this.sim.state.phase !== 'wave') {
      this.accumulator = 0;
      return;
    }

    const scaled = deltaMs * this.speed * Math.max(0, this.timeScale);
    this.accumulator += scaled;

    let steps = 0;
    const batch: SimEvent[] = [];

    while (this.accumulator >= TICK_MS && steps < MAX_STEPS_PER_FRAME) {
      if (this.sim.state.phase !== 'wave') {
        this.accumulator = 0;
        break;
      }
      this.accumulator -= TICK_MS;
      const evs = this.sim.step();
      if (evs.length > 0) {
        batch.push(...evs);
      }
      steps += 1;
    }

    // Drop excess accumulator if capped at MAX_STEPS_PER_FRAME to avoid spiral of death
    if (steps >= MAX_STEPS_PER_FRAME && this.accumulator > TICK_MS) {
      this.accumulator = TICK_MS * 0.99;
    }

    if (batch.length > 0) {
      this.onEvents(batch);
    }
  }
}
