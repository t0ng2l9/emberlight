import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { Rng } from '../../src/core/rng';
import { BattleMap } from '../../src/core/sim/battleMap';
import { createEnemy, isEnemyTargetable, moveEnemy } from '../../src/core/sim/enemies';
import {
  tickEnemyAbilities,
  tickTowerDebuffs,
  triggerEnemyDeathAbilities,
} from '../../src/core/sim/enemyAbilities';
import type { TowerState } from '../../src/core/types';

function makeTower(uid: number, col: number, row: number, fortified = false): TowerState {
  return {
    uid,
    defId: 'arrow_tower',
    tile: { col, row },
    level: 1,
    cooldown: 0,
    boosts: fortified
      ? [{ cardId: 'fortify_post', effect: { kind: 'towerFortify', damageMul: 1.25 } }]
      : [],
    suppliesInvested: 0,
    disabledTicks: 0,
    killGrowth: 0,
    stats: { damage: 0, kills: 0 },
  };
}

describe('enemyAbilities (all 14 abilities)', () => {
  const cfg = loadGameConfig();
  const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

  it('1. flying: marks enemy flying and uses flight path', () => {
    const bat = createEnemy({
      uid: 1,
      def: cfg.enemies.get('fog_bat')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    expect(bat.flying).toBe(true);
    expect(bat.abilities.some((a) => a.kind === 'flying')).toBe(true);
  });

  it('2. onDeathSpawn: emits SpawnRequest on enemy death', () => {
    const slime = createEnemy({
      uid: 2,
      def: cfg.enemies.get('mire_slime')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 5,
    });
    const res = triggerEnemyDeathAbilities(slime, []);
    expect(res.spawns).toEqual([{ enemyId: 'wisp', count: 2, pathIndex: 0, progress: 5 }]);
    expect(res.events.some((e) => e.type === 'enemyAbility' && e.ability === 'onDeathSpawn')).toBe(true);
  });

  it('3. summon: spawns minions every everyTicks', () => {
    const weaver = createEnemy({
      uid: 3,
      def: cfg.enemies.get('tide_weaver')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    const rng = new Rng(1);
    let spawned = 0;
    for (let t = 0; t < 140; t++) {
      const res = tickEnemyAbilities(weaver, { enemies: [weaver], towers: [], map, rng });
      spawned += res.spawns.reduce((s, r) => s + r.count, 0);
    }
    expect(spawned).toBe(2);
  });

  it('4. healAura: heals allies in radius without exceeding maxHp', () => {
    const weaver = createEnemy({
      uid: 4,
      def: cfg.enemies.get('tide_weaver')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 2,
    });
    const allyNear = createEnemy({
      uid: 5,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    const allyFar = createEnemy({
      uid: 6,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 12,
    });
    weaver.hp = weaver.maxHp - 1;
    allyNear.hp = 10;
    allyFar.hp = 10;

    const rng = new Rng(2);
    const healedEvents = [];
    for (let t = 0; t < 100; t++) {
      const r = tickEnemyAbilities(weaver, { enemies: [weaver, allyNear, allyFar], towers: [], map, rng });
      healedEvents.push(...r.events.filter((e) => e.type === 'enemyHealed'));
    }
    // Default includeSelf=false: caster does NOT heal itself, only nearby allies
    expect(weaver.hp).toBe(weaver.maxHp - 1);
    expect(allyNear.hp).toBe(10 + Math.round(allyNear.maxHp * 0.08));
    expect(allyFar.hp).toBe(10);
    expect(healedEvents).toHaveLength(1);
    expect(healedEvents[0]?.uid).toBe(allyNear.uid);

    // Explicit includeSelf=true allows healing self
    const healAb = weaver.abilities.find((a) => a.kind === 'healAura');
    if (healAb && healAb.kind === 'healAura') {
      healAb.includeSelf = true;
    }
    for (let t = 0; t < 100; t++) {
      tickEnemyAbilities(weaver, { enemies: [weaver], towers: [], map, rng });
    }
    expect(weaver.hp).toBe(weaver.maxHp);
  });

  it('5. shieldAura: sets shield via max overwrite rather than infinite stacking', () => {
    const hulk = createEnemy({
      uid: 7,
      def: cfg.enemies.get('barnacle_hulk')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 4,
    });
    const ally = createEnemy({
      uid: 8,
      def: cfg.enemies.get('wisp')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 5,
    });
    ally.shield = 10;
    const rng = new Rng(3);
    // Trigger twice (240 ticks)
    for (let t = 0; t < 240; t++) {
      tickEnemyAbilities(hulk, { enemies: [hulk, ally], towers: [], map, rng });
    }
    // Overwrite max(shield, 25) -> stays 25, not 50
    expect(hulk.shield).toBe(25);
    expect(ally.shield).toBe(25);
  });

  it('6. burrow: becomes untargetable and unblocks from barricade', () => {
    const wormDef = cfg.enemies.get('burrow_worm')!;
    const worm = createEnemy({
      uid: 9,
      def: wormDef,
      config: cfg,
      map,
      actIndex: 3,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 2,
    });
    worm.blockedBy = 99;
    expect(isEnemyTargetable(worm)).toBe(true);

    const rng = new Rng(4);
    for (let t = 0; t < 140; t++) {
      tickEnemyAbilities(worm, { enemies: [worm], towers: [], map, rng });
    }
    expect(worm.burrowedTicks).toBe(50);
    expect(worm.blockedBy).toBeNull();
    expect(isEnemyTargetable(worm)).toBe(false);

    // Burrowed enemy can move even if blockedBy were set
    const moveRes = moveEnemy(worm, wormDef, map);
    expect(moveRes.moved).toBeGreaterThan(0);
  });

  it('7. blink: teleports forward along path capped at totalLen - 0.1', () => {
    const stalker = createEnemy({
      uid: 10,
      def: cfg.enemies.get('thorn_stalker')!,
      config: cfg,
      map,
      actIndex: 3,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 27.5, // pathLength(0) = 28 -> cap at 27.9
    });
    stalker.blockedBy = 55;
    const rng = new Rng(5);
    for (let t = 0; t < 160; t++) {
      tickEnemyAbilities(stalker, { enemies: [stalker], towers: [], map, rng });
    }
    expect(stalker.progress).toBeCloseTo(27.9, 6);
    expect(stalker.blockedBy).toBeNull();
  });

  it('8. disableTowers: skips fortified towers and picks nearest or random deterministically', () => {
    const mage = createEnemy({
      uid: 11,
      def: cfg.enemies.get('hoarfrost_mage')!, // disableTowers(180, 1, 50, nearest)
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 1, // pos ~(1.5, 5.5)
    });
    const fortifiedNearest = makeTower(1, 1, 4, true);
    const vulnerableMid = makeTower(2, 3, 4, false);
    const vulnerableFar = makeTower(3, 10, 4, false);
    const rng = new Rng(6);

    for (let t = 0; t < 180; t++) {
      tickEnemyAbilities(mage, {
        enemies: [mage],
        towers: [fortifiedNearest, vulnerableMid, vulnerableFar],
        map,
        rng,
      });
    }
    expect(fortifiedNearest.disabledTicks).toBe(0);
    expect(vulnerableMid.disabledTicks).toBe(50);
    expect(vulnerableFar.disabledTicks).toBe(0);

    tickTowerDebuffs([vulnerableMid]);
    expect(vulnerableMid.disabledTicks).toBe(49);
  });

  it('9. splitAtHp: triggers once when HP <= thresholdPct', () => {
    const hydra = createEnemy({
      uid: 12,
      def: cfg.enemies.get('blight_hydra')!, // splitAtHp(0.5, splitter, 2)
      config: cfg,
      map,
      actIndex: 3,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 6,
    });
    const rng = new Rng(7);
    hydra.hp = Math.floor(hydra.maxHp * 0.5);

    const r1 = tickEnemyAbilities(hydra, { enemies: [hydra], towers: [], map, rng });
    expect(r1.spawns).toEqual([{ enemyId: 'splitter', count: 2, pathIndex: 0, progress: 6 }]);
    expect(hydra.splitDone).toBe(true);

    // Must not trigger a second time
    const r2 = tickEnemyAbilities(hydra, { enemies: [hydra], towers: [], map, rng });
    expect(r2.spawns).toEqual([]);
  });

  it('10. phaseImmune: cycles element immunity every everyTicks', () => {
    const colossus = createEnemy({
      uid: 13,
      def: cfg.enemies.get('frost_colossus')!, // phaseImmune(fire, 200, 80)
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    const rng = new Rng(8);
    for (let t = 0; t < 200; t++) {
      tickEnemyAbilities(colossus, { enemies: [colossus], towers: [], map, rng });
    }
    expect(colossus.phaseImmune).toEqual({ element: 'fire', ticks: 80 });
  });

  it('11. sporeCloud: applies cooldown debuff to towers in radius on death', () => {
    const walker = createEnemy({
      uid: 14,
      def: cfg.enemies.get('spore_walker')!, // sporeCloud(1.8, 1.35, 80)
      config: cfg,
      map,
      actIndex: 3,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 2, // pos (2.5, 5.5)
    });
    const nearTower = makeTower(1, 2, 4); // center (2.5, 4.5), dist = 1.0 <= 1.8
    const farTower = makeTower(2, 10, 4); // dist > 1.8

    triggerEnemyDeathAbilities(walker, [nearTower, farTower]);
    expect(nearTower.sporeDebuff).toEqual({ cooldownMul: 1.35, ticks: 80 });
    expect(farTower.sporeDebuff).toBeUndefined();

    for (let t = 0; t < 80; t++) {
      tickTowerDebuffs([nearTower]);
    }
    expect(nearTower.sporeDebuff).toBeNull();
  });

  it('12. regen: restores pct of maxHp periodically', () => {
    const treant = createEnemy({
      uid: 15,
      def: cfg.enemies.get('elder_treant')!, // regen(0.04, 40)
      config: cfg,
      map,
      actIndex: 3,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    treant.hp = Math.floor(treant.maxHp * 0.5);
    const before = treant.hp;
    const rng = new Rng(9);
    for (let t = 0; t < 40; t++) {
      tickEnemyAbilities(treant, { enemies: [treant], towers: [], map, rng });
    }
    expect(treant.hp).toBe(before + Math.round(treant.maxHp * 0.04));
  });

  it('13. enrage: multiplies speedMul once when HP <= thresholdPct', () => {
    const treant = createEnemy({
      uid: 16,
      def: cfg.enemies.get('elder_treant')!, // enrage(0.4, 1.5)
      config: cfg,
      map,
      actIndex: 3,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    treant.hp = Math.floor(treant.maxHp * 0.4);
    const rng = new Rng(10);

    tickEnemyAbilities(treant, { enemies: [treant], towers: [], map, rng });
    expect(treant.enraged).toBe(true);
    expect(treant.speedMul).toBeCloseTo(1.5, 6);

    tickEnemyAbilities(treant, { enemies: [treant], towers: [], map, rng });
    expect(treant.speedMul).toBeCloseTo(1.5, 6);
  });

  it('14. bossPhases: extinguisher triggers phase 1 (70%) and phase 2 (35%) sequentially when dropping to 30% without repeating', () => {
    const boss = createEnemy({
      uid: 17,
      def: cfg.enemies.get('extinguisher')!,
      config: cfg,
      map,
      actIndex: 4,
      floor: 3,
      waveIndex: 7,
      pathIndex: 0,
      progress: 4,
    });
    boss.hp = Math.floor(boss.maxHp * 0.3);
    const rng = new Rng(11);

    const res1 = tickEnemyAbilities(boss, { enemies: [boss], towers: [], map, rng });
    expect(boss.phaseIndex).toBe(2);
    expect(boss.speedMul).toBeCloseTo(1.35, 6);
    expect(boss.spellResistMul).toBeCloseTo(0.7, 6);

    const phaseEvents = res1.events.filter((e) => e.type === 'bossPhase');
    expect(phaseEvents).toEqual([
      { type: 'bossPhase', uid: 17, phaseIndex: 1 },
      { type: 'bossPhase', uid: 17, phaseIndex: 2 },
    ]);
    expect(res1.spawns).toEqual([
      { enemyId: 'ash_hound', count: 4, pathIndex: 0, progress: 4 },
      { enemyId: 'ember_spark', count: 6, pathIndex: 0, progress: 4 },
    ]);
    expect(boss.abilities.some((a) => a.kind === 'disableTowers')).toBe(true);
    expect(boss.abilities.some((a) => a.kind === 'phaseImmune' && a.element === 'fire')).toBe(true);

    // Subsequent tick must not re-trigger phases
    const res2 = tickEnemyAbilities(boss, { enemies: [boss], towers: [], map, rng });
    expect(res2.events.filter((e) => e.type === 'bossPhase')).toEqual([]);
    expect(res2.spawns).toEqual([]);

    // Multiplicative speed preservation: swift affix / enrage speedMul is NOT overwritten by bossPhases
    const enragedBoss = createEnemy({
      uid: 18,
      def: cfg.enemies.get('extinguisher')!,
      config: cfg,
      map,
      actIndex: 4,
      floor: 3,
      waveIndex: 7,
      pathIndex: 0,
      affixes: ['swift'], // speedMul starts at 1.35
    });
    enragedBoss.hp = Math.floor(enragedBoss.maxHp * 0.65); // triggers phase 1 (1.15)
    tickEnemyAbilities(enragedBoss, { enemies: [enragedBoss], towers: [], map, rng });
    expect(enragedBoss.speedMul).toBeCloseTo(1.35 * 1.15, 5);
    enragedBoss.hp = Math.floor(enragedBoss.maxHp * 0.3); // triggers phase 2 (1.35)
    tickEnemyAbilities(enragedBoss, { enemies: [enragedBoss], towers: [], map, rng });
    expect(enragedBoss.speedMul).toBeCloseTo(1.35 * 1.35, 5);
  });
});
