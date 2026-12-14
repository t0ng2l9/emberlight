import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { createDefaultBattleModifiers } from '../../src/core/sim/damage';
import { createEnemy } from '../../src/core/sim/enemies';
import { applyStatus, tickEnemyStatuses } from '../../src/core/sim/statuses';

describe('full status system (chill, burn, shock, hex, root)', () => {
  const cfg = loadGameConfig();
  const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

  it('stacks burn up to cap + burnMaxStacks, ticks every 20t, and respects burnNoExpire', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    mods.burnMaxStacks = 2; // cap 7
    const def = cfg.enemies.get('crawler')!;
    const enemy = createEnemy({
      uid: 1,
      def,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });

    expect(
      applyStatus(enemy, { type: 'burn', stacks: 4 }, {
        balance: cfg.balance,
        burnMaxStacksAdd: mods.burnMaxStacks,
        sourceTowerUid: 7,
      }),
    ).toBe(true);
    expect(
      applyStatus(enemy, { type: 'burn', stacks: 5 }, {
        balance: cfg.balance,
        burnMaxStacksAdd: mods.burnMaxStacks,
        sourceTowerUid: 7,
      }),
    ).toBe(true);
    expect(enemy.burn?.stacks).toBe(7);
    expect(enemy.burn?.sourceTowerUid).toBe(7);

    // Tick 20 times -> 1 burn DoT of 7 * 2 = 14 fire damage
    const startHp = enemy.hp;
    let totalBurn = 0;
    for (let t = 0; t < 20; t++) {
      const r = tickEnemyStatuses(enemy, def, {
        balance: cfg.balance,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
      totalBurn += r.burnDamageDealt;
    }
    expect(totalBurn).toBe(14);
    expect(enemy.hp).toBe(startHp - 14);

    // Enable burnNoExpire -> burn persists past 60 ticks
    mods.burnNoExpire = true;
    enemy.hp = 500;
    enemy.maxHp = 500;
    for (let t = 0; t < 80; t++) {
      tickEnemyStatuses(enemy, def, {
        balance: cfg.balance,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
    }
    expect(enemy.burn).not.toBeNull();
    expect(enemy.burn?.stacks).toBe(7);
  });

  it('decays hex by 1 stack every 60 ticks and caps at 15', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const def = cfg.enemies.get('crawler')!;
    const enemy = createEnemy({
      uid: 2,
      def,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });

    applyStatus(enemy, { type: 'hex', stacks: 18 }, { balance: cfg.balance });
    expect(enemy.hex?.stacks).toBe(15);

    for (let t = 0; t < 60; t++) {
      tickEnemyStatuses(enemy, def, {
        balance: cfg.balance,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
    }
    expect(enemy.hex?.stacks).toBe(14);
  });

  it('respects chillDurationMul, root bossDurationMul, shock refresh, and statusImmune', () => {
    const bossDef = cfg.enemies.get('fog_leviathan')!;
    const boss = createEnemy({
      uid: 3,
      def: bossDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });

    expect(
      applyStatus(boss, { type: 'chill', slowPct: 0.4, durationTicks: 40 }, {
        balance: cfg.balance,
        chillDurationMul: 1.5,
      }),
    ).toBe(true);
    expect(boss.chill).toEqual({ pct: 0.4, ticks: 60 });

    expect(
      applyStatus(boss, { type: 'root', durationTicks: 50 }, {
        balance: cfg.balance,
        isBoss: true,
      }),
    ).toBe(true);
    expect(boss.rootTicks).toBe(25);

    expect(applyStatus(boss, { type: 'shock', durationTicks: 40 }, { balance: cfg.balance })).toBe(true);
    expect(boss.shockTicks).toBe(40);

    // Status immune enemy (ember_spark immune to burn)
    const sparkDef = cfg.enemies.get('ember_spark')!;
    const spark = createEnemy({
      uid: 4,
      def: sparkDef,
      config: cfg,
      map,
      actIndex: 4,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    expect(applyStatus(spark, { type: 'burn', stacks: 2 }, { balance: cfg.balance })).toBe(false);
    expect(spark.burn).toBeNull();
  });
});
