import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { generateRunMap } from '../../src/core/run/mapGen';
import type { MapNode } from '../../src/core/types';

describe('generateRunMap (SPEC §2.3.2)', () => {
  const cfg = loadGameConfig();

  it('satisfies all topology and type constraints across 150 generated maps (seeds 1..50, acts 1..3)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      for (const act of [1, 2, 3]) {
        const map = generateRunMap(cfg, act, seed * 100 + act, []);
        expect(map.act).toBe(act);

        const byId = new Map<string, MapNode>();
        for (const n of map.nodes) {
          byId.set(n.id, n);
        }

        // Floor 0 has at least 2 distinct start columns
        const floor0 = map.nodes.filter((n) => n.floor === 0);
        expect(floor0.length).toBeGreaterThanOrEqual(2);
        for (const n of floor0) {
          expect(n.type).toBe('battle');
        }

        // CR-04 (7 floors: 0..6): Floor 2 all treasure; floor 5 all rest; floor 6 single boss at col 3
        const floor2 = map.nodes.filter((n) => n.floor === cfg.balance.run.treasureFloor);
        expect(floor2.length).toBeGreaterThan(0);
        for (const n of floor2) expect(n.type).toBe('treasure');

        const floor5 = map.nodes.filter((n) => n.floor === cfg.balance.run.restFloor);
        expect(floor5.length).toBeGreaterThan(0);
        for (const n of floor5) expect(n.type).toBe('rest');

        const bossFloor = cfg.balance.run.floorsPerAct - 1;
        const floorBoss = map.nodes.filter((n) => n.floor === bossFloor);
        expect(floorBoss).toHaveLength(1);
        expect(floorBoss[0]!.type).toBe('boss');
        expect(floorBoss[0]!.col).toBe(3);

        // At least 1 shop per act
        expect(map.nodes.some((n) => n.type === 'shop')).toBe(true);

        // Check no crossing edges per floor transition
        for (let f = 0; f < bossFloor; f++) {
          const floorNodes = map.nodes.filter((n) => n.floor === f);
          const edges: Array<{ from: number; to: number }> = [];
          for (const node of floorNodes) {
            for (const nextId of node.next) {
              const target = byId.get(nextId)!;
              expect(target).toBeDefined();
              expect(target.floor).toBe(f + 1);
              edges.push({ from: node.col, to: target.col });
            }
          }
          for (let i = 0; i < edges.length; i++) {
            for (let j = i + 1; j < edges.length; j++) {
              const e1 = edges[i]!;
              const e2 = edges[j]!;
              const isCrossing =
                (e1.from < e2.from && e1.to > e2.to) || (e1.from > e2.from && e1.to < e2.to);
              expect(isCrossing).toBe(false);
            }
          }
        }

        // No consecutive parent->child of same type for elite/rest/shop
        for (const node of map.nodes) {
          for (const nextId of node.next) {
            const child = byId.get(nextId)!;
            if (child.type === 'elite' || child.type === 'rest' || child.type === 'shop') {
              expect(child.type).not.toBe(node.type);
            }
          }
        }

        // Every node reaches Boss
        const bossId = floorBoss[0]!.id;
        for (const start of map.nodes) {
          const visited = new Set<string>([start.id]);
          const queue = [start.id];
          let reachesBoss = false;
          while (queue.length > 0) {
            const cur = queue.shift()!;
            if (cur === bossId) {
              reachesBoss = true;
              break;
            }
            for (const nxt of byId.get(cur)!.next) {
              if (!visited.has(nxt)) {
                visited.add(nxt);
                queue.push(nxt);
              }
            }
          }
          expect(reachesBoss).toBe(true);
        }
      }
    }
  });

  it('respects removePreBossRest, noShops, and eliteWeightMul, and builds linear Act 4 map', () => {
    const mapNoRest = generateRunMap(cfg, 1, 123, [{ kind: 'removePreBossRest' }]);
    const preBossRest = mapNoRest.nodes.filter((n) => n.floor === cfg.balance.run.restFloor);
    for (const n of preBossRest) {
      expect(n.type).toBe('battle');
    }

    const mapNoShops = generateRunMap(cfg, 2, 456, [{ kind: 'noShops' }]);
    expect(mapNoShops.nodes.some((n) => n.type === 'shop')).toBe(false);

    let normalElites = 0;
    let boostedElites = 0;
    for (let s = 1; s <= 30; s++) {
      normalElites += generateRunMap(cfg, 1, s, []).nodes.filter((n) => n.type === 'elite').length;
      boostedElites += generateRunMap(cfg, 1, s, [{ kind: 'eliteWeightMul', value: 3 }]).nodes.filter(
        (n) => n.type === 'elite',
      ).length;
    }
    expect(boostedElites).toBeGreaterThan(normalElites);

    const act4 = generateRunMap(cfg, 4, 1, []);
    expect(act4.act).toBe(4);
    expect(act4.nodes).toEqual([
      { id: 'a4f0', floor: 0, col: 3, type: 'rest', next: ['a4f1'] },
      { id: 'a4f1', floor: 1, col: 3, type: 'shop', next: ['a4f2'] },
      { id: 'a4f2', floor: 2, col: 3, type: 'elite', next: ['a4f3'] },
      { id: 'a4f3', floor: 3, col: 3, type: 'boss', next: [] },
    ]);
  });
});
