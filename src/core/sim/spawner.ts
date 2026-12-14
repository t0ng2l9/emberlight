import type { AffixId, EnemyId, WaveDef } from '../types';

export interface SpawnEntry {
  enemyId: EnemyId;
  pathIndex: number;
  elite: boolean;
  affixes: AffixId[];
  hpMul: number;
}

export class WaveSpawner {
  private readonly wave: WaveDef;
  private readonly spawnedPerGroup: number[];
  private tick = 0;

  constructor(wave: WaveDef, initialTick = 0) {
    this.wave = wave;
    this.spawnedPerGroup = wave.groups.map(() => 0);
    this.tick = initialTick;
    if (initialTick > 0) {
      for (let g = 0; g < wave.groups.length; g++) {
        const group = wave.groups[g]!;
        let count = 0;
        for (let k = 0; k < group.count; k++) {
          if (initialTick > group.delayTicks + k * group.intervalTicks) {
            count += 1;
          } else {
            break;
          }
        }
        this.spawnedPerGroup[g] = count;
      }
    }
  }

  get currentTick(): number {
    return this.tick;
  }

  get done(): boolean {
    for (let g = 0; g < this.wave.groups.length; g++) {
      if ((this.spawnedPerGroup[g] ?? 0) < this.wave.groups[g]!.count) {
        return false;
      }
    }
    return true;
  }

  step(): SpawnEntry[] {
    const out: SpawnEntry[] = [];
    const t = this.tick;

    for (let g = 0; g < this.wave.groups.length; g++) {
      const group = this.wave.groups[g]!;
      let spawned = this.spawnedPerGroup[g] ?? 0;
      while (spawned < group.count) {
        const dueTick = group.delayTicks + spawned * group.intervalTicks;
        if (t < dueTick) {
          break;
        }
        out.push({
          enemyId: group.enemy,
          pathIndex: group.spawn,
          elite: Boolean(group.elite),
          affixes: group.elite ? [...group.elite.affixes] : [],
          hpMul: group.hpMul ?? 1,
        });
        spawned += 1;
      }
      this.spawnedPerGroup[g] = spawned;
    }

    this.tick += 1;
    return out;
  }
}
