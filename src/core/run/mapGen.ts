import type { GameConfig } from '../config/loadConfig';
import { clamp } from '../math';
import { Rng } from '../rng';
import type { HookEffect, MapNode, NodeType, RunMap } from '../types';

function makeNodeId(act: number, floor: number, col: number): string {
  return `a${act}f${floor}c${col}`;
}

interface Edge {
  from: number;
  to: number;
}

function crosses(from: number, to: number, existing: readonly Edge[]): boolean {
  for (const e of existing) {
    if ((from < e.from && to > e.to) || (from > e.from && to < e.to)) {
      return true;
    }
  }
  return false;
}

function generateAct4Map(): RunMap {
  return {
    act: 4,
    nodes: [
      { id: 'a4f0', floor: 0, col: 3, type: 'rest', next: ['a4f1'] },
      { id: 'a4f1', floor: 1, col: 3, type: 'shop', next: ['a4f2'] },
      { id: 'a4f2', floor: 2, col: 3, type: 'elite', next: ['a4f3'] },
      { id: 'a4f3', floor: 3, col: 3, type: 'boss', next: [] },
    ],
  };
}

export function generateRunMap(
  config: GameConfig,
  act: number,
  seed: number,
  ascEffects: HookEffect[],
): RunMap {
  if (act === 4) {
    return generateAct4Map();
  }

  const rng = new Rng(seed);
  const runBal = config.balance.run;
  const floors = runBal.floorsPerAct; // 11 (0..10)
  const cols = runBal.mapColumns; // 7 (0..6)
  const walks = runBal.mapWalks; // 6

  const removePreBossRest = ascEffects.some((e) => e.kind === 'removePreBossRest');
  const noShops = ascEffects.some((e) => e.kind === 'noShops');
  let eliteWeightMul = 1;
  for (const eff of ascEffects) {
    if (eff.kind === 'eliteWeightMul') {
      eliteWeightMul *= eff.value;
    }
  }

  // Edges per floor transition f -> f+1 (0..8)
  const edgesByFloor: Edge[][] = Array.from({ length: floors - 2 }, () => []);
  const visitedCols: Array<Set<number>> = Array.from({ length: floors - 1 }, () => new Set());

  let walk0StartCol = -1;

  for (let w = 0; w < walks; w++) {
    let col = rng.int(0, cols - 1);
    if (w === 1) {
      while (col === walk0StartCol) {
        col = rng.int(0, cols - 1);
      }
    }
    if (w === 0) {
      walk0StartCol = col;
    }

    visitedCols[0]!.add(col);

    for (let f = 0; f < floors - 2; f++) {
      const floorEdges = edgesByFloor[f]!;
      const primaryDelta = rng.int(-1, 1);
      const candidates: number[] = [primaryDelta];
      for (const d of [-1, 0, 1]) {
        if (d !== primaryDelta) {
          candidates.push(d);
        }
      }

      let chosenTo: number | null = null;
      for (const d of candidates) {
        const nextCol = clamp(col + d, 0, cols - 1);
        if (!crosses(col, nextCol, floorEdges)) {
          chosenTo = nextCol;
          break;
        }
      }

      if (chosenTo === null) {
        // Fallback: merge onto a crossing edge's destination column
        for (const e of floorEdges) {
          if ((col < e.from && col > e.to) || (col > e.from && col < e.to)) {
            chosenTo = e.to;
            break;
          }
        }
        if (chosenTo === null) {
          chosenTo = floorEdges[0]?.to ?? col;
        }
      }

      if (!floorEdges.some((e) => e.from === col && e.to === chosenTo)) {
        floorEdges.push({ from: col, to: chosenTo! });
      }
      col = chosenTo!;
      visitedCols[f + 1]!.add(col);
    }
  }

  const bossId = makeNodeId(act, floors - 1, 3);
  const nodes: MapNode[] = [];
  const nodeById = new Map<string, MapNode>();
  const parentsById = new Map<string, MapNode[]>();

  for (let f = 0; f < floors - 1; f++) {
    const floorCols = Array.from(visitedCols[f]!).sort((a, b) => a - b);
    for (const c of floorCols) {
      const id = makeNodeId(act, f, c);
      let nextIds: string[];
      if (f === floors - 2) {
        nextIds = [bossId];
      } else {
        const outs = edgesByFloor[f]!
          .filter((e) => e.from === c)
          .map((e) => e.to)
          .sort((a, b) => a - b);
        nextIds = outs.map((toCol) => makeNodeId(act, f + 1, toCol));
      }
      const node: MapNode = {
        id,
        floor: f,
        col: c,
        type: 'battle',
        next: nextIds,
      };
      nodes.push(node);
      nodeById.set(id, node);
      parentsById.set(id, []);
    }
  }

  const bossNode: MapNode = {
    id: bossId,
    floor: floors - 1,
    col: 3,
    type: 'boss',
    next: [],
  };
  nodes.push(bossNode);
  nodeById.set(bossId, bossNode);
  parentsById.set(bossId, []);

  for (const node of nodes) {
    for (const nextId of node.next) {
      parentsById.get(nextId)?.push(node);
    }
  }

  // Assign node types in (floor, col) order
  const wCfg = runBal.nodeWeights;
  const restrictedParentTypes = new Set<NodeType>(['elite', 'rest', 'shop']);

  for (const node of nodes) {
    if (node.floor === 0) {
      node.type = 'battle';
      continue;
    }
    if (node.floor === runBal.treasureFloor) {
      node.type = 'treasure';
      continue;
    }
    if (node.floor === runBal.restFloor) {
      node.type = removePreBossRest ? 'battle' : 'rest';
      continue;
    }
    if (node.floor === floors - 1) {
      node.type = 'boss';
      continue;
    }

    const pool: Array<{ type: NodeType; weight: number }> = [
      { type: 'battle', weight: wCfg.battle },
      { type: 'event', weight: wCfg.event },
    ];
    if (node.floor >= runBal.eliteMinFloor) {
      pool.push({ type: 'elite', weight: wCfg.elite * eliteWeightMul });
    }
    if (node.floor >= runBal.restMinFloor && node.floor <= runBal.restMaxFloor) {
      pool.push({ type: 'rest', weight: wCfg.rest });
    }
    if (!noShops && node.floor >= runBal.shopMinFloor) {
      pool.push({ type: 'shop', weight: wCfg.shop });
    }

    const parents = parentsById.get(node.id) ?? [];
    let assigned: NodeType = 'battle';

    for (let attempt = 0; attempt < 10; attempt++) {
      const picked = rng.weighted(pool, (p) => p.weight).type;
      if (
        restrictedParentTypes.has(picked) &&
        parents.some((parent) => parent.type === picked)
      ) {
        continue;
      }
      assigned = picked;
      break;
    }

    node.type = assigned;
  }

  // Ensure at least 1 shop per act unless noShops is active
  if (!noShops && !nodes.some((n) => n.type === 'shop')) {
    const midNodes = nodes.filter(
      (n) =>
        n.floor >= runBal.shopMinFloor &&
        n.floor < runBal.restFloor &&
        n.floor !== runBal.treasureFloor,
    );
    const firstEvent = midNodes.find((n) => n.type === 'event');
    if (firstEvent) {
      firstEvent.type = 'shop';
    } else {
      const fallback = midNodes.find((n) => n.type === 'battle');
      if (fallback) {
        fallback.type = 'shop';
      }
    }
  }

  // CR-08: Deterministically assign fog-tide battle modifiers (35% battle on floor >=1, 60% elite)
  const battleModIds = Array.from(config.battleModifiers.keys());
  if (battleModIds.length > 0) {
    for (const node of nodes) {
      if ((node.type === 'battle' && node.floor >= 1) || node.type === 'elite') {
        const chance = node.type === 'elite' ? 0.6 : 0.35;
        if (rng.next() < chance) {
          node.battleModifierId = rng.pick(battleModIds);
        }
      }
    }
  }

  return { act, nodes };
}
