import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';

describe('BattleMap', () => {
  it('handles a1_m1 normal and mirrored geometry accurately', () => {
    const cfg = loadGameConfig();
    const def = cfg.maps.get('a1_m1')!;

    const normal = new BattleMap(def, false);
    const mirrored = new BattleMap(def, true);

    expect(normal.pathLength(0)).toBe(28);
    expect(mirrored.pathLength(0)).toBe(28);

    expect(normal.spawns[0]).toEqual({ col: 0, row: 5 });
    expect(normal.core).toEqual({ col: 19, row: 8 });

    expect(mirrored.spawns[0]).toEqual({ col: 19, row: 5 });
    expect(mirrored.core).toEqual({ col: 0, row: 8 });

    expect(mirrored.isPlaceablePath({ col: 0, row: 5 })).toBe(false);
    expect(mirrored.isPlaceablePath({ col: 19, row: 5 })).toBe(false);
    expect(mirrored.isPlaceablePath({ col: 0, row: 8 })).toBe(false);
    expect(mirrored.isPlaceablePath({ col: 15, row: 5 })).toBe(true);
    expect(normal.isPlaceablePath({ col: 0, row: 5 })).toBe(false);
    expect(normal.isPlaceablePath({ col: 3, row: 5 })).toBe(true);
  });

  it('checks bounds, rocks, and progressOfTile', () => {
    const cfg = loadGameConfig();
    const def = cfg.maps.get('a1_m1')!;
    const map = new BattleMap(def, false);

    expect(map.inBounds({ col: 0, row: 0 })).toBe(true);
    expect(map.inBounds({ col: 19, row: 11 })).toBe(true);
    expect(map.inBounds({ col: -1, row: 0 })).toBe(false);
    expect(map.inBounds({ col: 20, row: 0 })).toBe(false);
    expect(map.inBounds({ col: 0, row: 12 })).toBe(false);

    // Rock at (3,9) on a1_m1
    expect(map.isBuildable({ col: 3, row: 9 })).toBe(false);
    // Path tile at (3,5)
    expect(map.isBuildable({ col: 3, row: 5 })).toBe(false);
    // Open buildable tile
    expect(map.isBuildable({ col: 1, row: 1 })).toBe(true);

    expect(map.progressOfTile(0, { col: 0, row: 5 })).toBe(0);
    expect(map.progressOfTile(0, { col: 6, row: 5 })).toBe(6);
    expect(map.progressOfTile(0, { col: 6, row: 2 })).toBe(9);
    expect(map.progressOfTile(0, { col: 19, row: 8 })).toBe(28);
    expect(map.progressOfTile(0, { col: 1, row: 1 })).toBeNull();
  });

  it('computes Euclidean flightLength and straight-line flightPositionAt', () => {
    const cfg = loadGameConfig();
    const def = cfg.maps.get('a1_m1')!;
    const map = new BattleMap(def, false);

    // Spawn (0,5) center (0.5,5.5) -> Core (19,8) center (19.5,8.5)
    const expectedLen = Math.hypot(19, 3);
    expect(map.flightLength(0)).toBeCloseTo(expectedLen, 8);
    expect(map.flightLength(0)).toBeLessThan(map.pathLength(0));

    expect(map.flightPositionAt(0, 0)).toEqual({ x: 0.5, y: 5.5 });
    const mid = map.flightPositionAt(0, expectedLen / 2);
    expect(mid.x).toBeCloseTo(10, 8);
    expect(mid.y).toBeCloseTo(7, 8);
    expect(map.flightPositionAt(0, expectedLen)).toEqual({ x: 19.5, y: 8.5 });
  });
});
