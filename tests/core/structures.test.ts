import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { createDefaultBattleModifiers } from '../../src/core/sim/damage';
import { createEnemy, moveEnemy } from '../../src/core/sim/enemies';
import {
  createStructure,
  healBarricades,
  invulnBarricades,
  isStructureAlive,
  rechargeTraps,
  stepPersistentTraps,
  stepTrapsAndBarricades,
} from '../../src/core/sim/structures';

describe('structures (traps and barricades)', () => {
  const cfg = loadGameConfig();
  const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

  it('spike_trap triggers once per enemy, depletes after 4 triggers, and supports trapRecharge(2)', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const spikeDef = cfg.structures.get('spike_trap')!;
    const trap = createStructure(1, spikeDef, { col: 3, row: 5 }, mods);
    expect(trap.charges).toBe(4);

    // trapRecharge(2) adds 2 charges to non-persistent trap
    const miasmaDef = cfg.structures.get('miasma_pool')!;
    const miasma = createStructure(2, miasmaDef, { col: 4, row: 5 }, mods);
    expect(rechargeTraps([trap, miasma], cfg, 2)).toBe(1);
    expect(trap.charges).toBe(6);
    expect(miasma.charges).toBe(0);

    // Reset to 4 charges for depletion check
    trap.charges = 4;
    const crawlerDef = cfg.enemies.get('crawler')!;

    // Same enemy stays on tile across 2 steps -> only triggers once
    const stayEnemy = createEnemy({
      uid: 10,
      def: crawlerDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    const hpBefore = stayEnemy.hp;
    stepTrapsAndBarricades({
      config: cfg,
      structures: [trap],
      enemies: [stayEnemy],
      map,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    stepTrapsAndBarricades({
      config: cfg,
      structures: [trap],
      enemies: [stayEnemy],
      map,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(stayEnemy.hp).toBe(hpBefore - (spikeDef.trigger!.damage - crawlerDef.armor));
    expect(trap.charges).toBe(3);

    // 3 more distinct enemies trigger and deplete trap
    const e2 = createEnemy({ uid: 11, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
    const e3 = createEnemy({ uid: 12, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
    const e4 = createEnemy({ uid: 13, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
    const e5 = createEnemy({ uid: 14, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });

    const r = stepTrapsAndBarricades({
      config: cfg,
      structures: [trap],
      enemies: [stayEnemy, e2, e3, e4, e5],
      map,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(trap.charges).toBe(0);
    expect(isStructureAlive(trap, spikeDef)).toBe(false);
    expect(e5.hp).toBe(e5.maxHp); // 5th enemy unaffected after depletion
    expect(r.events).toContainEqual({ type: 'structureRemoved', uid: trap.uid, reason: 'depleted' });
  });

  it('miasma_pool persists 200t, deals 5 dmg + 1 hex every 20t to ground enemies, and expires at 200t', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const miasmaDef = cfg.structures.get('miasma_pool')!;
    const pool = createStructure(2, miasmaDef, { col: 3, row: 5 }, mods);

    const crawlerDef = cfg.enemies.get('crawler')!;
    const batDef = cfg.enemies.get('fog_bat')!;
    const ground = createEnemy({
      uid: 20,
      def: crawlerDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    ground.hp = 500;
    ground.maxHp = 500;

    const bat = createEnemy({
      uid: 21,
      def: batDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    bat.pos = { x: 3.5, y: 5.5 };

    // First 20 ticks -> 1 hex and 5 damage (no prior hex)
    for (let t = 0; t < 20; t++) {
      stepPersistentTraps({
        config: cfg,
        structures: [pool],
        enemies: [ground, bat],
        map,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
    }
    expect(ground.hp).toBe(495);
    expect(ground.hex?.stacks).toBe(1);
    expect(bat.hp).toBe(bat.maxHp);
    expect(bat.hex).toBeNull();
    expect(isStructureAlive(pool, miasmaDef)).toBe(true);

    // Remaining 180 ticks -> total 200 ticks, pool expires
    let expired = false;
    for (let t = 20; t < 200; t++) {
      const r = stepPersistentTraps({
        config: cfg,
        structures: [pool],
        enemies: [ground, bat],
        map,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
      if (r.events.some((e) => e.type === 'structureRemoved' && e.reason === 'expired')) {
        expired = true;
      }
    }
    expect(expired).toBe(true);
    expect(pool.remainingTicks).toBe(0);
    expect(isStructureAlive(pool, miasmaDef)).toBe(false);
  });

  it('thorn_wall blocks 2 crawlers, takes 20 dmg & deals 8 thorns (6 after armor) every 20t, lets them pass on destroy, and fog_bat flies over', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const thornDef = cfg.structures.get('thorn_wall')!;
    const wall = createStructure(3, thornDef, { col: 3, row: 5 }, mods);
    expect(wall.hp).toBe(120);

    const crawlerDef = cfg.enemies.get('crawler')!;
    const batDef = cfg.enemies.get('fog_bat')!;
    const c1 = createEnemy({ uid: 30, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 2.98 });
    const c2 = createEnemy({ uid: 31, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 2.99 });
    const bat = createEnemy({ uid: 32, def: batDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 2.98 });
    const startHp1 = c1.hp;
    const startHp2 = c2.hp;

    // Move step -> crawlers hit center progress 3 and get blocked; bat flies past
    moveEnemy(c1, crawlerDef, map, 0, 1, [wall]);
    moveEnemy(c2, crawlerDef, map, 0, 1, [wall]);
    const batMove = moveEnemy(bat, batDef, map, 0, 1, [wall]);
    expect(c1.blockedBy).toBe(wall.uid);
    expect(c2.blockedBy).toBe(wall.uid);
    expect(c1.progress).toBe(3);
    expect(bat.blockedBy).toBeNull();
    expect(batMove.moved).toBeCloseTo(batDef.speed * 0.05, 6);

    // 20 ticks -> wall loses 20 hp (100 left), each crawler takes max(1, 8 - 2) = 6 damage
    for (let t = 0; t < 20; t++) {
      stepTrapsAndBarricades({
        config: cfg,
        structures: [wall],
        enemies: [c1, c2, bat],
        map,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
    }
    expect(wall.hp).toBe(100);
    expect(c1.hp).toBe(startHp1 - 6);
    expect(c2.hp).toBe(startHp2 - 6);

    // Another 100 ticks (5 more cycles, 100 dmg) -> wall destroyed, crawlers unblocked and move forward
    let destroyed = false;
    for (let t = 0; t < 100; t++) {
      const r = stepTrapsAndBarricades({
        config: cfg,
        structures: [wall],
        enemies: [c1, c2, bat],
        map,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
      if (r.events.some((e) => e.type === 'structureRemoved' && e.reason === 'destroyed')) {
        destroyed = true;
      }
    }
    expect(destroyed).toBe(true);
    expect(wall.hp).toBe(0);
    expect(c1.blockedBy).toBeNull();
    expect(c2.blockedBy).toBeNull();

    const afterMove = moveEnemy(c1, crawlerDef, map, 0, 1, [wall]);
    expect(afterMove.moved).toBeGreaterThan(0);
    expect(c1.progress).toBeGreaterThan(3);
  });

  it('barricadeInvuln prevents HP loss while keeping thorns active; supports ember_wall, spring_pad, and multipliers', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    mods.barricadeHpMul = 1.25;
    mods.trapChargesAdd = 1;

    const thornDef = cfg.structures.get('thorn_wall')!;
    const emberDef = cfg.structures.get('ember_wall')!;
    const springDef = cfg.structures.get('spring_pad')!;

    const thorn = createStructure(1, thornDef, { col: 3, row: 5 }, mods);
    const ember = createStructure(2, emberDef, { col: 5, row: 5 }, mods);
    const spring = createStructure(3, springDef, { col: 2, row: 5 }, mods);

    expect(thorn.maxHp).toBe(Math.round(120 * 1.25)); // 150
    expect(spring.charges).toBe(4); // 3 + 1

    const crawlerDef = cfg.enemies.get('crawler')!;
    const c1 = createEnemy({ uid: 40, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
    c1.blockedBy = thorn.uid;
    const c2 = createEnemy({ uid: 41, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 5 });
    c2.blockedBy = ember.uid;

    invulnBarricades([thorn, ember], 20);
    for (let t = 0; t < 20; t++) {
      stepTrapsAndBarricades({
        config: cfg,
        structures: [thorn, ember],
        enemies: [c1, c2],
        map,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
    }
    // No HP lost during invuln, thorns (6) and ember blockedDamage (6 fire + 4 thorns -> max(1,4-2)=2) still hit!
    expect(thorn.hp).toBe(thorn.maxHp);
    expect(ember.hp).toBe(ember.maxHp);
    expect(c1.hp).toBe(c1.maxHp - 6);
    expect(c2.hp).toBe(c2.maxHp - 2 - 6);

    // Heal test
    thorn.hp = 50;
    healBarricades([thorn], 60);
    expect(thorn.hp).toBe(110);

    // spring_pad pushBack with bossMul and floor 0
    const bossDef = cfg.enemies.get('fog_leviathan')!;
    const boss = createEnemy({ uid: 42, def: bossDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 2 });
    stepTrapsAndBarricades({
      config: cfg,
      structures: [spring],
      enemies: [boss],
      map,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    // 2.0 * 0.5 = 1.0 -> progress 2 - 1 = 1
    expect(boss.progress).toBeCloseTo(1, 6);
  });
});
