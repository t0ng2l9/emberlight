import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { Rng } from '../../src/core/rng';
import { BattleMap } from '../../src/core/sim/battleMap';
import { createDefaultBattleModifiers } from '../../src/core/sim/damage';
import { createEnemy } from '../../src/core/sim/enemies';
import { applyStatus, tickEnemyStatuses } from '../../src/core/sim/statuses';
import {
  computeTowerStats,
  createTower,
  getTowerKillSuppliesBonus,
  stepTowers,
} from '../../src/core/sim/towers';

describe('towers (6 attack types, boosts, aura, targeting, burn kill credit)', () => {
  const cfg = loadGameConfig();
  const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

  it('ballista_tower (pierce) hits 3 collinear enemies in one shot', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const ballista = createTower(1, 'ballista_tower', { col: 0, row: 4 }); // center (0.5, 4.5), range 3.5
    const wispDef = cfg.enemies.get('wisp')!;

    // Place 3 enemies on horizontal path y=5.5? Let's place ballista at (0,5)? Better: place enemies collinear along y=4.5 or x=2.5
    // Path a1_m1 P0:(0,5)->(6,5): centers are (0.5,5.5)..(6.5,5.5).
    // Put ballista at (0,4) -> no, put ballista at (3,4) and enemies at progress 3 -> (3.5,5.5) only 1 along y.
    // Even cleaner: set enemy positions along the ray from (1.5, 4.5) rightwards: (2.5, 4.5), (3.5, 4.5), (4.5, 4.5).
    const t = createTower(1, 'ballista_tower', { col: 1, row: 4 }); // center (1.5, 4.5), range 3.5 -> ray length 3.5 to x=5.0
    const e1 = createEnemy({ uid: 10, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    const e2 = createEnemy({ uid: 11, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    const e3 = createEnemy({ uid: 12, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    e1.pos = { x: 2.5, y: 4.5 };
    e1.progress = 3;
    e2.pos = { x: 3.5, y: 4.5 };
    e2.progress = 2;
    e3.pos = { x: 4.5, y: 4.5 };
    e3.progress = 1;

    // Make sure ballista exists without unused variable
    expect(ballista.defId).toBe('ballista_tower');

    const res = stepTowers({
      config: cfg,
      towers: [t],
      enemies: [e1, e2, e3],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(100),
    });

    const damagedUids = res.events
      .filter((ev) => ev.type === 'enemyDamaged')
      .map((ev) => ev.uid);
    expect(damagedUids).toEqual([10, 11, 12]);
  });

  it('cannon_tower (hitsAir: false) cannot target or splash flying fog_bat', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const cannon = createTower(1, 'cannon_tower', { col: 2, row: 4 }); // center (2.5, 4.5), range 2.5
    const batDef = cfg.enemies.get('fog_bat')!;
    const wispDef = cfg.enemies.get('wisp')!;

    const bat = createEnemy({ uid: 1, def: batDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    bat.pos = { x: 2.5, y: 5.5 };

    // Only flying bat in range -> cannon must not fire
    const r1 = stepTowers({
      config: cfg,
      towers: [cannon],
      enemies: [bat],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
    });
    expect(r1.events).toEqual([]);
    expect(bat.hp).toBe(bat.maxHp);

    // Add ground wisp right next to bat -> cannon splashes wisp but still does not damage bat
    const wisp = createEnemy({ uid: 2, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    wisp.pos = { x: 2.5, y: 5.5 };
    const r2 = stepTowers({
      config: cfg,
      towers: [cannon],
      enemies: [bat, wisp],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
    });
    expect(r2.events.some((e) => e.type === 'towerFired')).toBe(true);
    expect(wisp.hp).toBeLessThan(wisp.maxHp);
    expect(bat.hp).toBe(bat.maxHp);
  });

  it('spirit_lantern deals 2x damage to enemies with >= 3 hex stacks', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const lantern = createTower(1, 'spirit_lantern', { col: 2, row: 4 }); // base damage 8, hexBonus minStacks 3, mul 2.0
    const crawlerDef = cfg.enemies.get('crawler')!;

    const e = createEnemy({ uid: 1, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    e.pos = { x: 2.5, y: 5.5 };
    e.hp = 100;
    e.maxHp = 100;
    applyStatus(e, { type: 'hex', stacks: 3 }, { balance: cfg.balance });

    // Pick a seed where crit roll >= 0.1 (no crit): Rng(1).next() = 0.627... >= 0.1
    const res = stepTowers({
      config: cfg,
      towers: [lantern],
      enemies: [e],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
    });
    const dmgEv = res.events.find((ev) => ev.type === 'enemyDamaged');
    // 8 * 2.0 (hexBonus) + 3 (hex flat) = 19
    expect(dmgEv?.type === 'enemyDamaged' && dmgEv.amount).toBe(19);
  });

  it('forge_cannon grows damage on kill up to max 25', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const forge = createTower(1, 'forge_cannon', { col: 2, row: 4 });
    const wispDef = cfg.enemies.get('wisp')!;

    // Kill 60 enemies -> 60 * 0.5 = 30, capped at 25
    for (let i = 0; i < 60; i++) {
      forge.cooldown = 0;
      const e = createEnemy({ uid: 100 + i, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
      e.pos = { x: 2.5, y: 5.5 };
      e.hp = 1;
      stepTowers({
        config: cfg,
        towers: [forge],
        enemies: [e],
        modifiers: mods,
        temps: [],
        charge: 0,
        coreHp: 50,
        maxCoreHp: 50,
        rng: new Rng(1),
      });
    }
    expect(forge.stats.kills).toBe(60);
    expect(forge.killGrowth).toBe(25);
  });

  it('multishot(1) lets arrow_tower hit 2 distinct targets in the same tick', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    mods.multishot = 1;
    const arrow = createTower(1, 'arrow_tower', { col: 2, row: 4 });
    const wispDef = cfg.enemies.get('wisp')!;

    const e1 = createEnemy({ uid: 1, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    const e2 = createEnemy({ uid: 2, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    e1.pos = { x: 2.5, y: 5.5 };
    e1.progress = 2;
    e2.pos = { x: 3.0, y: 5.5 };
    e2.progress = 1;

    const res = stepTowers({
      config: cfg,
      towers: [arrow],
      enemies: [e1, e2],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
    });
    const damaged = res.events
      .filter((ev) => ev.type === 'enemyDamaged')
      .map((ev) => ev.uid);
    expect(damaged).toEqual([1, 2]);
  });

  it('supports towerNetwork, towerChargeScaling, towerKillSupplies, ember_beacon aura, immediate death, and burn DoT aura credit', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const beacon = createTower(1, 'ember_beacon', { col: 2, row: 4 }, 2); // aura r=1.5, bonus[1]=0.3, goldPerKill=1
    const brazier = createTower(2, 'flame_brazier', { col: 3, row: 4 }); // dist 1.0 <= 1.5
    brazier.boosts.push(
      { cardId: 'tower_grid', effect: { kind: 'towerNetwork', perTowerBonus: 0.12, radius: 2.0 } },
      { cardId: 'charge_coil', effect: { kind: 'towerChargeScaling', perCharge: 1.5 } },
      { cardId: 'bounty_mark', effect: { kind: 'towerKillSupplies', amount: 3 } },
    );
    const secondArrow = createTower(3, 'arrow_tower', { col: 4, row: 4 });

    const stats = computeTowerStats(brazier, [beacon, brazier, secondArrow], cfg, mods, { charge: 4 });
    // baseDamage = 3 + 4 * 1.5 = 9; auraBonus = 0.3; 2 nearby towers -> networkMul = 1.24
    expect(stats.baseDamage).toBeCloseTo(9, 6);
    expect(stats.auraBonus).toBeCloseTo(0.3, 6);
    expect(stats.networkMul).toBeCloseTo(1.24, 6);
    expect(stats.killSupplies).toBe(3);

    // Same-tick immediate death: tower 2 kills 1-hp enemy, tower 3 does NOT fire at it
    const wispDef = cfg.enemies.get('wisp')!;
    const e1 = createEnemy({ uid: 50, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    e1.pos = { x: 3.5, y: 5.5 };
    e1.hp = 1;

    const r = stepTowers({
      config: cfg,
      towers: [beacon, brazier, secondArrow],
      enemies: [e1],
      modifiers: mods,
      temps: [],
      charge: 4,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
    });
    expect(e1.alive).toBe(false);
    expect(r.events.filter((ev) => ev.type === 'towerFired')).toHaveLength(1);
    // supplies = wisp(2) + aura(1) + bounty(3) = 6
    expect(r.kills[0]?.supplies).toBe(6);

    // Burn DoT kill credits sourceTowerUid aura & bounty supplies
    const e2 = createEnemy({ uid: 51, def: wispDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    e2.hp = 2;
    applyStatus(e2, { type: 'burn', stacks: 1 }, { balance: cfg.balance, sourceTowerUid: brazier.uid });
    let burnKillSrc: number | null = null;
    for (let t = 0; t < 20; t++) {
      const st = tickEnemyStatuses(e2, wispDef, {
        balance: cfg.balance,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
      if (st.killedByBurn) {
        burnKillSrc = st.burnSourceTowerUid;
      }
    }
    expect(burnKillSrc).toBe(brazier.uid);
    const credit = getTowerKillSuppliesBonus(burnKillSrc, [beacon, brazier, secondArrow], cfg, mods);
    expect(credit.auraGoldPerKill).toBe(1);
    expect(credit.towerKillSupplies).toBe(3);
  });

  it('supports pulse (frost_totem level slowPctAdd), chain (tesla_coil falloff + shock), and disabledTicks', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const frost = createTower(1, 'frost_totem', { col: 2, row: 4 }, 2); // level 2 -> chill 0.40
    const tesla = createTower(2, 'tesla_coil', { col: 2, row: 4 }); // chain 3, falloff 0.7, search 1.5
    const disabledArrow = createTower(3, 'arrow_tower', { col: 2, row: 4 });
    disabledArrow.disabledTicks = 10;
    disabledArrow.cooldown = 5;

    const crawlerDef = cfg.enemies.get('crawler')!;
    const e1 = createEnemy({ uid: 1, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    const e2 = createEnemy({ uid: 2, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    const e3 = createEnemy({ uid: 3, def: crawlerDef, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    e1.pos = { x: 2.5, y: 5.5 };
    e1.progress = 3;
    e2.pos = { x: 3.5, y: 5.5 };
    e2.progress = 2;
    e3.pos = { x: 4.5, y: 5.5 };
    e3.progress = 1;

    // Pulse hits all in range and applies level-2 chill (0.35 + 0.05 = 0.40)
    stepTowers({
      config: cfg,
      towers: [frost],
      enemies: [e1, e2, e3],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
    });
    expect(e1.chill?.pct).toBeCloseTo(0.4, 6);
    expect(e2.chill?.pct).toBeCloseTo(0.4, 6);

    // Chain hits 3 enemies with 0.7^k falloff and applies shock (seed 2 has no crits in first 3 rolls)
    const rChain = stepTowers({
      config: cfg,
      towers: [tesla, disabledArrow],
      enemies: [e1, e2, e3],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(2),
    });
    const chainEvs = rChain.events.filter((ev) => ev.type === 'enemyDamaged');
    const chainDmgs = chainEvs.map((ev) => (ev.type === 'enemyDamaged' ? ev.amount : 0));
    const chainCrits = chainEvs.map((ev) => (ev.type === 'enemyDamaged' ? ev.crit : false));
    // Verify exact falloff formula taking per-target crit into account
    expect(chainDmgs).toEqual([
      Math.round(8 * (chainCrits[0] ? 2 : 1)),
      Math.round(8 * 0.7 * (chainCrits[1] ? 2 : 1)),
      Math.round(8 * 0.49 * (chainCrits[2] ? 2 : 1)),
    ]);
    expect(e1.shockTicks).toBe(40);
    expect(e2.shockTicks).toBe(40);
    expect(e3.shockTicks).toBe(40);

    // Disabled arrow did not decrement cooldown or fire
    expect(disabledArrow.cooldown).toBe(5);
  });

  it('applies highground & brazier_slot terrain buffs and respects targetMode priority', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const plain = createTower(1, 'arrow_tower', { col: 1, row: 4 });
    const high = createTower(2, 'arrow_tower', { col: 4, row: 4 });
    const brazier = createTower(3, 'arrow_tower', { col: 7, row: 3 });

    const sPlain = computeTowerStats(plain, [plain], cfg, mods, { specialTile: null });
    const sHigh = computeTowerStats(high, [high], cfg, mods, { specialTile: 'highground' });
    const sBrazier = computeTowerStats(brazier, [brazier], cfg, mods, {
      specialTile: 'brazier_slot',
    });

    expect(sHigh.range).toBeCloseTo(sPlain.range + 0.6, 5);
    expect(sHigh.damage).toBe(Math.round(sPlain.damage * 1.15));
    expect(sBrazier.cooldownTicks).toBe(Math.max(4, Math.round(sPlain.cooldownTicks * 0.88)));

    // targetMode: first / strong / weak / air
    const groundDef = cfg.enemies.get('crawler')!;
    const flyingDef = Array.from(cfg.enemies.values()).find((e) =>
      e.abilities.some((a) => a.kind === 'flying'),
    )!;
    expect(flyingDef).toBeDefined();

    const makeEnemyAt = (uid: number, hp: number, progress: number, flying = false) => {
      const e = createEnemy({
        uid,
        def: flying ? flyingDef : groundDef,
        config: cfg,
        map,
        actIndex: 1,
        floor: 0,
        waveIndex: 0,
        pathIndex: 0,
      });
      e.pos = { x: 2.5, y: 5.5 };
      e.hp = hp;
      e.maxHp = Math.max(hp, e.maxHp);
      e.progress = progress;
      return e;
    };

    const runOneShot = (mode: 'first' | 'strong' | 'weak' | 'air'): number | null => {
      const shooter = createTower(10, 'arrow_tower', { col: 2, row: 4 });
      shooter.targetMode = mode;
      const eWeak = makeEnemyAt(1, 5, 1, false);
      const eFront = makeEnemyAt(2, 50, 10, false);
      const eStrong = makeEnemyAt(3, 500, 3, false);
      const eAir = makeEnemyAt(4, 30, 2, true);
      const res = stepTowers({
        config: cfg,
        towers: [shooter],
        enemies: [eWeak, eFront, eStrong, eAir],
        modifiers: mods,
        temps: [],
        charge: 0,
        coreHp: 50,
        maxCoreHp: 50,
        rng: new Rng(1),
        map,
      });
      const hit = res.events.find((ev) => ev.type === 'enemyDamaged');
      return hit && hit.type === 'enemyDamaged' ? hit.uid : null;
    };

    expect(runOneShot('first')).toBe(2);
    expect(runOneShot('strong')).toBe(3);
    expect(runOneShot('weak')).toBe(1);
    expect(runOneShot('air')).toBe(4);
  });

  it('deprioritizes phase-immune targets, emits enemyImmune, and skips applying status on immune hits', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const fireTower = createTower(10, 'flame_brazier', { col: 2, row: 4 });
    const frostTower = createTower(11, 'frost_totem', { col: 2, row: 4 });

    const colossusDef = cfg.enemies.get('frost_colossus')!;
    const crawlerDef = cfg.enemies.get('crawler')!;

    // Front enemy is fire-immune, rear enemy is vulnerable -> fire tower switches to rear enemy!
    const immuneFront = createEnemy({
      uid: 1,
      def: colossusDef,
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    immuneFront.pos = { x: 2.5, y: 5.5 };
    immuneFront.progress = 10;
    immuneFront.phaseImmune = { element: 'fire', ticks: 60 };

    const vulnBack = createEnemy({
      uid: 2,
      def: crawlerDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    vulnBack.pos = { x: 2.5, y: 5.5 };
    vulnBack.progress = 2;

    const r1 = stepTowers({
      config: cfg,
      towers: [fireTower],
      enemies: [immuneFront, vulnBack],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
      map,
    });
    expect(r1.events.some((ev) => ev.type === 'enemyDamaged' && ev.uid === vulnBack.uid)).toBe(true);
    expect(immuneFront.burn).toBeNull();

    // When ONLY the immune target is in range: emits enemyImmune and does NOT stack burn or chill
    fireTower.cooldown = 0;
    const r2 = stepTowers({
      config: cfg,
      towers: [fireTower],
      enemies: [immuneFront],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
      map,
    });
    expect(r2.events.some((ev) => ev.type === 'enemyImmune' && ev.uid === immuneFront.uid && ev.element === 'fire')).toBe(true);
    expect(r2.events.some((ev) => ev.type === 'enemyDamaged' && ev.uid === immuneFront.uid)).toBe(false);
    expect(immuneFront.burn).toBeNull();

    // Frost immune glacier_wyrm cannot be chilled by frost_totem
    const wyrm = createEnemy({
      uid: 3,
      def: cfg.enemies.get('glacier_wyrm')!,
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    wyrm.pos = { x: 2.5, y: 5.5 };
    wyrm.phaseImmune = { element: 'frost', ticks: 60 };
    const r3 = stepTowers({
      config: cfg,
      towers: [frostTower],
      enemies: [wyrm],
      modifiers: mods,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(1),
      map,
    });
    expect(r3.events.some((ev) => ev.type === 'enemyImmune' && ev.uid === wyrm.uid && ev.element === 'frost')).toBe(true);
    expect(wyrm.chill).toBeNull();
  });
});
