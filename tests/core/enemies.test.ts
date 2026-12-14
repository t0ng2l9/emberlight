import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { createEnemy, moveEnemy } from '../../src/core/sim/enemies';
import { applyChill, applyRoot, tickMovementStatusTimers } from '../../src/core/sim/statuses';

describe('enemies and basic movement/statuses', () => {
  it('computes HP scaling for normal, elite, and boss enemies and applies affixes', () => {
    const cfg = loadGameConfig();
    const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

    // Normal crawler in act 2 (hpMul 1.2), floor 5 (1.2), wave 2 (1.06), enemyHpMul 1.1
    const crawlerDef = cfg.enemies.get('crawler')!;
    const normal = createEnemy({
      uid: 1,
      def: crawlerDef,
      config: cfg,
      map,
      actIndex: 2,
      floor: 5,
      waveIndex: 2,
      pathIndex: 0,
      enemyHpMul: 1.1,
    });
    const expectedNormalHp = Math.round(
      48 *
        1.2 *
        (1 + cfg.balance.waveGen.hpFloorGrowth * 5) *
        (1 + cfg.balance.waveGen.hpWaveGrowth * 2) *
        1.1,
    );
    expect(normal.maxHp).toBe(expectedNormalHp);
    expect(normal.hp).toBe(expectedNormalHp);

    // Elite with armored, shielded, unstoppable affixes
    const hulkDef = cfg.enemies.get('barnacle_hulk')!;
    const elite = createEnemy({
      uid: 2,
      def: hulkDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      elite: true,
      affixes: ['armored', 'shielded', 'unstoppable'],
    });
    const expectedEliteHp = Math.round(220 * 1.0 * 1 * 1 * cfg.balance.waveGen.eliteHpMul);
    expect(elite.maxHp).toBe(expectedEliteHp);
    expect(elite.armor).toBe(hulkDef.armor + 5);
    expect(elite.shield).toBe(Math.round(expectedEliteHp * 0.4));
    expect(elite.statusImmune).toEqual(['chill', 'root']);
    expect(elite.slowResist).toBe(1);
    expect(applyChill(elite, 0.5, 40)).toBe(false);
    expect(applyRoot(elite, 40)).toBe(false);

    // Boss ignores act/floor/wave scaling, respects bossHpMul & hpMul
    const bossDef = cfg.enemies.get('fog_leviathan')!;
    const boss = createEnemy({
      uid: 3,
      def: bossDef,
      config: cfg,
      map,
      actIndex: 3,
      floor: 10,
      waveIndex: 7,
      pathIndex: 0,
      bossHpMul: 1.12,
      hpMul: 0.75,
    });
    expect(boss.maxHp).toBe(Math.round(950 * 1.12 * 0.75));
  });

  it('moves flying enemies in a straight line to core and leaks at flightLength', () => {
    const cfg = loadGameConfig();
    const map = new BattleMap(cfg.maps.get('a1_m1')!, false);
    const batDef = cfg.enemies.get('fog_bat')!;

    const bat = createEnemy({
      uid: 10,
      def: batDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    expect(bat.flying).toBe(true);
    expect(bat.pos).toEqual({ x: 0.5, y: 5.5 });

    const flightLen = map.flightLength(0);
    const expectedTicks = Math.ceil(flightLen / (batDef.speed * 0.05));
    let leaked = false;
    let ticks = 0;
    while (!leaked && ticks < 1000) {
      const res = moveEnemy(bat, batDef, map);
      leaked = res.leaked;
      ticks += 1;
    }

    expect(leaked).toBe(true);
    expect(ticks).toBe(expectedTicks);
    expect(bat.pos.x).toBeCloseTo(19.5, 5);
    expect(bat.pos.y).toBeCloseTo(8.5, 5);
  });

  it('respects chill, permanentChill, root, and blockedBy during movement', () => {
    const cfg = loadGameConfig();
    const map = new BattleMap(cfg.maps.get('a1_m1')!, false);
    const wispDef = cfg.enemies.get('wisp')!;

    const enemy = createEnemy({
      uid: 20,
      def: wispDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });

    // Base speed 1.2 -> 0.06 tiles/tick; with permanentChill 0.2 -> 0.06 * 0.8 = 0.048
    const r1 = moveEnemy(enemy, wispDef, map, 0.2);
    expect(r1.moved).toBeCloseTo(0.048, 8);

    // Apply stronger chill 0.5 for 2 ticks -> overrides permanentChill 0.2
    expect(applyChill(enemy, 0.5, 2)).toBe(true);
    const r2 = moveEnemy(enemy, wispDef, map, 0.2);
    expect(r2.moved).toBeCloseTo(0.03, 8);

    // Apply root -> speed 0
    expect(applyRoot(enemy, 1)).toBe(true);
    const r3 = moveEnemy(enemy, wispDef, map, 0.2);
    expect(r3.moved).toBe(0);

    // Tick timers twice -> root expires, chill expires
    tickMovementStatusTimers(enemy);
    expect(enemy.rootTicks).toBe(0);
    expect(enemy.chill?.ticks).toBe(1);
    tickMovementStatusTimers(enemy);
    expect(enemy.chill).toBeNull();

    // blockedBy halts movement
    enemy.blockedBy = 99;
    const r4 = moveEnemy(enemy, wispDef, map, 0.2);
    expect(r4.moved).toBe(0);
  });
});
