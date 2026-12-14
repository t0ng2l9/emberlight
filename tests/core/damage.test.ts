import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { applyDamage, createDefaultBattleModifiers } from '../../src/core/sim/damage';
import { createEnemy } from '../../src/core/sim/enemies';

describe('damage pipeline (SPEC §2.2.7)', () => {
  const cfg = loadGameConfig();
  const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

  function makeWisp(overrides?: Partial<{ hp: number; shield: number; armor: number }>) {
    const e = createEnemy({
      uid: 1,
      def: cfg.enemies.get('wisp')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    if (overrides?.hp !== undefined) {
      e.hp = overrides.hp;
      e.maxHp = overrides.hp;
    }
    if (overrides?.shield !== undefined) e.shield = overrides.shield;
    if (overrides?.armor !== undefined) e.armor = overrides.armor;
    return e;
  }

  it('applies physical armor reduction with 25% soft floor (minimum 1)', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const enemy = makeWisp({ hp: 50, armor: 10 });
    const res = applyDamage({
      base: 6,
      element: 'physical',
      source: 'tower',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    // ceil(6 * 0.25) = 2 soft floor prevents complete 1-damage lock against heavy armor
    expect(res).toEqual({
      hpLost: 2,
      shieldAbsorbed: 0,
      total: 2,
      killed: false,
      thermalShock: false,
      immune: false,
    });
    expect(enemy.hp).toBe(48);

    const tiny = applyDamage({
      base: 2,
      element: 'physical',
      source: 'tower',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(tiny.total).toBe(1);
  });

  it('applies thermal shock (fire on chilled ×2.0), shock (×1.25), and hex (+1/stack)', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const enemy = makeWisp({ hp: 100 });
    enemy.chill = { pct: 0.35, ticks: 40 };
    enemy.shockTicks = 40;
    enemy.hex = { stacks: 3, decayIn: 60 };

    // Hand calculation: 20 * 1.25 (shock) * 2.0 (thermal shock) = 50; + 3 (hex) = 53
    const res = applyDamage({
      base: 20,
      element: 'fire',
      source: 'tower',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(res).toEqual({
      hpLost: 53,
      shieldAbsorbed: 0,
      total: 53,
      killed: false,
      thermalShock: true,
      immune: false,
    });
    expect(enemy.hp).toBe(47);

    // Non-fire damage on a chilled target must NOT flag a thermal shock reaction
    const frostRes = applyDamage({
      base: 10,
      element: 'frost',
      source: 'tower',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(frostRes.thermalShock).toBe(false);
  });

  it('applies spell charge bonus (+4%/charge) and target spellResistMul', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const weaverDef = cfg.enemies.get('tide_weaver')!; // spellResistMul: 0.8
    const enemy = createEnemy({
      uid: 2,
      def: weaverDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    const startHp = enemy.hp;

    // Hand calculation: 30 * (1 + 0.04 * 5) * 0.8 = 30 * 1.2 * 0.8 = 28.8 -> round = 29
    const res = applyDamage({
      base: 30,
      element: 'fire',
      source: 'spell',
      target: enemy,
      targetDef: weaverDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
      charge: 5,
    });
    expect(res.total).toBe(29);
    expect(enemy.hp).toBe(startHp - 29);
  });

  it('applies physicalFlat before armor and absorbs shield before HP', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    mods.physicalFlat = 4;
    const enemy = makeWisp({ hp: 50, shield: 10, armor: 3 });

    // Hand calculation: 15 + 4 - 3 = 16; shield absorbs 10, hp loses 6
    const res = applyDamage({
      base: 15,
      element: 'physical',
      source: 'tower',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(res).toEqual({
      hpLost: 6,
      shieldAbsorbed: 10,
      total: 16,
      killed: false,
      thermalShock: false,
      immune: false,
    });
    expect(enemy.shield).toBe(0);
    expect(enemy.hp).toBe(44);
  });

  it('returns 0 damage on phaseImmune (even for physical or with hex) and on burrowed enemies', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const enemy = makeWisp({ hp: 50 });
    enemy.hex = { stacks: 5, decayIn: 60 };
    enemy.phaseImmune = { element: 'physical', ticks: 60 };

    const resPhys = applyDamage({
      base: 25,
      element: 'physical',
      source: 'tower',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(resPhys).toEqual({
      hpLost: 0,
      shieldAbsorbed: 0,
      total: 0,
      killed: false,
      thermalShock: false,
      immune: true,
    });
    expect(enemy.hp).toBe(50);

    enemy.phaseImmune = null;
    enemy.burrowedTicks = 30;
    const resBurrow = applyDamage({
      base: 25,
      element: 'fire',
      source: 'spell',
      target: enemy,
      targetDef: cfg.enemies.get('wisp')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(resBurrow).toEqual({
      hpLost: 0,
      shieldAbsorbed: 0,
      total: 0,
      killed: false,
      thermalShock: false,
      immune: false,
    });
  });
});
