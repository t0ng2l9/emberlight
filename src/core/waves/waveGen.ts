import type { GameConfig } from '../config/loadConfig';
import { clamp } from '../math';
import { Rng } from '../rng';
import type { BattleMap } from '../sim/battleMap';
import type {
  ActDef,
  AffixId,
  EnemyId,
  HookEffect,
  SpawnGroup,
  WaveDef,
} from '../types';

export interface GenerateWavesParams {
  config: GameConfig;
  act: ActDef;
  floor: number;
  nodeType: 'battle' | 'elite' | 'boss';
  map: BattleMap;
  bossIds: EnemyId[];
  ascEffects: HookEffect[];
  seed: number;
}

function pickSpawnPath(map: BattleMap, rng: Rng): number {
  const count = map.spawns.length;
  if (count <= 1) {
    return 0;
  }
  const indices: number[] = [];
  for (let i = 0; i < count; i++) {
    indices.push(i);
  }
  return rng.weighted(indices, (i) => Math.max(1, map.pathLength(i)));
}

function buildNormalGroup(
  budget: number,
  delayTicks: number,
  p: GenerateWavesParams,
  rng: Rng,
): SpawnGroup {
  const wg = p.config.balance.waveGen;
  const floorEligible = p.act.pool.filter((entry) => entry.minFloor <= p.floor);
  const basePool = floorEligible.length > 0 ? floorEligible : p.act.pool;

  const affordable = basePool.filter((entry) => {
    const def = p.config.enemies.get(entry.enemy);
    return def !== undefined && def.cost <= budget;
  });

  let pickedEnemyId: EnemyId;
  if (affordable.length > 0) {
    pickedEnemyId = rng.weighted(affordable, (entry) => entry.weight).enemy;
  } else {
    let minCost = Infinity;
    let fallbackId = basePool[0]!.enemy;
    for (const entry of basePool) {
      const def = p.config.enemies.get(entry.enemy);
      if (def && def.cost < minCost) {
        minCost = def.cost;
        fallbackId = entry.enemy;
      }
    }
    pickedEnemyId = fallbackId;
  }

  const def = p.config.enemies.get(pickedEnemyId)!;
  const unitCost = Math.max(1, def.cost);
  const count = clamp(Math.floor(budget / unitCost), 1, wg.maxGroupCount);
  const jitterMul = 1 - wg.intervalJitter / 2 + wg.intervalJitter * rng.next();
  const intervalTicks = Math.max(
    wg.minIntervalTicks,
    Math.round(def.spawnIntervalTicks * jitterMul),
  );

  return {
    enemy: pickedEnemyId,
    count,
    intervalTicks,
    delayTicks,
    spawn: pickSpawnPath(p.map, rng),
  };
}

function countEliteAffixAdd(ascEffects: readonly HookEffect[]): number {
  let add = 0;
  for (const eff of ascEffects) {
    if (eff.kind === 'eliteAffixAdd') {
      add += eff.value;
    }
  }
  return add;
}

function pickDistinctAffixes(
  config: GameConfig,
  count: number,
  rng: Rng,
): AffixId[] {
  const allIds = Array.from(config.affixes.keys());
  rng.shuffle(allIds);
  return allIds.slice(0, clamp(count, 1, allIds.length));
}

export function generateWaves(p: GenerateWavesParams): WaveDef[] {
  const rng = new Rng(p.seed);
  const wg = p.config.balance.waveGen;

  const battleBudget =
    p.act.baseBudget *
    (1 + p.act.floorGrowth * p.floor) *
    wg.budgetMulByNode[p.nodeType];

  const totalWaves = wg.wavesByNode[p.nodeType];
  const eliteAffixCount = 1 + countEliteAffixAdd(p.ascEffects);
  const isDoubleBossAct3 =
    p.act.index === 3 && p.ascEffects.some((e) => e.kind === 'doubleBossAct3');

  const waves: WaveDef[] = [];

  for (let w = 0; w < totalWaves; w++) {
    const waveBudget = battleBudget * (wg.waveBudgetBase + wg.waveBudgetStep * w);
    const groups: SpawnGroup[] = [];

    if (p.nodeType === 'boss' && w === totalWaves - 1) {
      if (isDoubleBossAct3) {
        const bosses = p.bossIds.length >= 2 ? p.bossIds : p.act.bosses;
        for (const bossId of bosses) {
          groups.push({
            enemy: bossId,
            count: 1,
            intervalTicks: 0,
            delayTicks: 0,
            spawn: 0,
            hpMul: 0.75,
          });
        }
      } else {
        const bossId = p.bossIds[0] ?? p.act.bosses[0]!;
        groups.push({
          enemy: bossId,
          count: 1,
          intervalTicks: 0,
          delayTicks: 0,
          spawn: 0,
        });
      }

      const escortBudget = waveBudget * wg.bossEscortBudgetMul;
      groups.push(buildNormalGroup(escortBudget, wg.bossEscortDelayTicks, p, rng));
    } else {
      const groupCount =
        w === 0 ? 1 : rng.int(1, Math.min(wg.maxGroups, 1 + Math.floor(w / 2)));
      const groupBudget = waveBudget / groupCount;

      for (let gi = 0; gi < groupCount; gi++) {
        groups.push(buildNormalGroup(groupBudget, gi * wg.groupDelayTicks, p, rng));
      }

      if (p.nodeType === 'elite' && (w === 1 || w === totalWaves - 1)) {
        const elitePick = rng.weighted(p.act.elitePool, (e) => e.weight);
        const affixes = pickDistinctAffixes(p.config, eliteAffixCount, rng);
        groups.push({
          enemy: elitePick.enemy,
          count: 1,
          intervalTicks: 0,
          delayTicks: wg.eliteDelayTicks,
          spawn: pickSpawnPath(p.map, rng),
          elite: { affixes },
        });
      }
    }

    waves.push({ groups });
  }

  return waves;
}
