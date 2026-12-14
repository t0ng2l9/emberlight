import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { Rng } from '../../src/core/rng';
import { BattleMap } from '../../src/core/sim/battleMap';
import { BattleSim } from '../../src/core/sim/battleSim';
import { applyDamage, createDefaultBattleModifiers } from '../../src/core/sim/damage';
import { returnFromDiscard, returnLastSpell } from '../../src/core/sim/deck';
import { createEnemy } from '../../src/core/sim/enemies';
import {
  tickEnemyAbilities,
  triggerEnemyDeathAbilities,
  tryInterruptChanneling,
} from '../../src/core/sim/enemyAbilities';
import { BattleHooks } from '../../src/core/sim/hooks';
import {
  getTileLight,
  recomputeLightGrid,
} from '../../src/core/sim/light';
import {
  triggerCombustExplosion,
  triggerThermalShockSplash,
} from '../../src/core/sim/reactions';
import { applyBurnWithOverflow, tickEnemyStatuses } from '../../src/core/sim/statuses';
import { createStructure, stepTrapsAndBarricades } from '../../src/core/sim/structures';
import {
  computeTowerLinks,
  getTowerSynergyFlags,
  getTowerSynergyFlagsFromLinks,
} from '../../src/core/sim/synergy';
import {
  computeTowerStats,
  createTower,
  stepTowers,
  triggerArcCircuitAndOverloadVolley,
} from '../../src/core/sim/towers';
import type {
  BattleInit,
  BattleState,
  SimEvent,
  StructureDef,
} from '../../src/core/types';

const cfg = loadGameConfig();
const mapDef = cfg.maps.get('a1_m1')!;
const map = new BattleMap(mapDef, false);

function makeSim(opts?: {
  deck?: string[];
  relicIds?: string[];
  battleModifierId?: string | null;
  mapId?: string;
  waves?: BattleInit['waves'];
  coreHp?: number;
}): BattleSim {
  const mDef = cfg.maps.get(opts?.mapId ?? 'a1_m1')!;
  const hooks = (opts?.relicIds ?? [])
    .map((id) => cfg.relics.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({ sourceId: `relic:${r.id}`, effects: r.effects }));

  const init: BattleInit = {
    seed: 20261213,
    act: 1,
    floor: 2,
    nodeType: 'battle',
    map: mDef,
    mirrored: false,
    waves: opts?.waves ?? [
      { groups: [{ enemy: 'barnacle_hulk', count: 2, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'wisp', count: 2, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
    ],
    deck: opts?.deck ?? ['arrow_tower', 'fireball', 'spark_bolt', 'sharpen', 'spike_trap'],
    consumables: [null, null, null],
    hooks,
    coreHp: opts?.coreHp ?? 50,
    maxCoreHp: 50,
    phoenixAvailable: false,
    ...(opts?.battleModifierId ? { battleModifierId: opts.battleModifierId } : {}),
  };
  return new BattleSim(cfg, init);
}

function mutableState(sim: BattleSim): BattleState {
  return sim.state as unknown as BattleState;
}

describe('Combat & Sim Audit Fixes (P0-1..P0-5, P1-1..P1-5)', () => {
  it('[P0-1] thermal shock consumes chill without quench_prism; quench_prism never self-resets and enforces 20t ICD', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const hulkDef = cfg.enemies.get('barnacle_hulk')!;
    const enemy = createEnemy({
      uid: 1,
      def: hulkDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    enemy.hp = 500;
    enemy.maxHp = 500;
    enemy.shield = 100;
    enemy.armor = 10;
    enemy.chill = { pct: 0.4, ticks: 60 };

    // Without quench_prism: first fire hit triggers thermalShock, halves shield/armor, and consumes chill
    const hit1 = applyDamage({
      base: 10,
      element: 'fire',
      source: 'tower',
      target: enemy,
      targetDef: hulkDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(hit1.thermalShock).toBe(true);
    expect(enemy.chill).toBeNull();
    expect(enemy.armor).toBe(5);

    // Second fire hit must NOT re-trigger thermalShock or re-halve armor
    const armorBefore2 = enemy.armor;
    const hit2 = applyDamage({
      base: 10,
      element: 'fire',
      source: 'tower',
      target: enemy,
      targetDef: hulkDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(hit2.thermalShock).toBe(false);
    expect(enemy.armor).toBe(armorBefore2);

    // With quench_prism: preserves chill, NEVER resets triggering tower, and gates other towers by 20t ICD
    const sim = makeSim({ relicIds: ['quench_prism'] });
    const st = mutableState(sim);
    const fireTrigger = createTower(10, 'flame_brazier', { col: 5, row: 4 });
    const frostNeighbor = createTower(11, 'frost_totem', { col: 6, row: 4 });
    fireTrigger.cooldown = 18;
    frostNeighbor.cooldown = 24;
    st.towers.push(fireTrigger, frostNeighbor);
    st.tick = 100;

    enemy.chill = { pct: 0.4, ticks: 60 };
    enemy.pos = { x: 5.5, y: 5.0 };
    const hitQuench = applyDamage({
      base: 10,
      element: 'fire',
      source: 'tower',
      target: enemy,
      targetDef: hulkDef,
      balance: cfg.balance,
      modifiers: sim.modifiers,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(hitQuench.thermalShock).toBe(true);
    expect(enemy.chill).not.toBeNull();

    const events: SimEvent[] = [];
    triggerThermalShockSplash(
      {
        config: cfg,
        state: st,
        enemies: [enemy],
        towers: st.towers,
        modifiers: sim.modifiers,
        coreHp: st.coreHp,
        maxCoreHp: st.maxCoreHp,
        events,
        kills: [],
      },
      enemy,
      hitQuench.total,
      { source: 'tower', sourceTowerUid: fireTrigger.uid },
    );
    // Triggering tower MUST NOT be reset
    expect(fireTrigger.cooldown).toBe(18);
    // Neighbor fire/frost tower IS reset once, and stamped with readyTick = 120
    expect(frostNeighbor.cooldown).toBe(0);
    expect(frostNeighbor.quenchResetReadyTick).toBe(120);

    // Re-triggering within 20t (tick 110) must NOT reset neighbor again
    frostNeighbor.cooldown = 24;
    st.tick = 110;
    triggerThermalShockSplash(
      {
        config: cfg,
        state: st,
        enemies: [enemy],
        towers: st.towers,
        modifiers: sim.modifiers,
        coreHp: st.coreHp,
        maxCoreHp: st.maxCoreHp,
        events,
        kills: [],
      },
      enemy,
      hitQuench.total,
      { source: 'tower', sourceTowerUid: fireTrigger.uid },
    );
    expect(frostNeighbor.cooldown).toBe(24);

    // At tick 120 (20t later), neighbor CAN be reset again
    st.tick = 120;
    triggerThermalShockSplash(
      {
        config: cfg,
        state: st,
        enemies: [enemy],
        towers: st.towers,
        modifiers: sim.modifiers,
        coreHp: st.coreHp,
        maxCoreHp: st.maxCoreHp,
        events,
        kills: [],
      },
      enemy,
      hitQuench.total,
      { source: 'tower', sourceTowerUid: fireTrigger.uid },
    );
    expect(frostNeighbor.cooldown).toBe(0);
    expect(frostNeighbor.quenchResetReadyTick).toBe(140);
  });

  it('[P0-2] overload consumes charge + triggers resonance_coil (capped 3/wave), gainCharge/arc_pylon arm overload, return cards block recursion, and volley separates 1.25x vs 0.85x', () => {
    const sim = makeSim({
      deck: ['spark_bolt', 'spark_bolt', 'charge_cell', 'arc_discharge', 'tactical_shift', 'recall_spell'],
      relicIds: ['resonance_coil'],
    });
    const st = mutableState(sim);
    st.light.grid.fill(1);
    st.energy = 10;
    st.charge = st.maxCharge; // 10
    st.overloadedReady = true;
    st.deck.hand = ['spark_bolt', 'spark_bolt', 'charge_cell', 'arc_discharge'];

    const e = createEnemy({
      uid: 50,
      def: cfg.enemies.get('barnacle_hulk')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    e.hp = 2000;
    e.maxHp = 2000;
    st.enemies.push(e);

    // Cast 1 while overloadedReady: consumes 10 charge -> +1 post-cast => charge=1, overloadedReady=false!
    const r1 = sim.dispatch({
      type: 'playCard',
      handIndex: 0,
      target: { kind: 'point', x: e.pos.x, y: e.pos.y },
    });
    expect(r1.ok).toBe(true);
    expect(st.charge).toBe(1);
    expect(st.overloadedReady).toBe(false);
    // Consuming 10 charge triggered resonance_coil twice (threshold 4 -> 2 procs, rem 2)
    expect(st.resonanceCoilProcsThisWave).toBe(2);

    // Cast 2 (spark_bolt): NOT overloaded!
    const r2 = sim.dispatch({
      type: 'playCard',
      handIndex: 0,
      target: { kind: 'point', x: e.pos.x, y: e.pos.y },
    });
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'overloadVolley')).toBe(false);
    }

    // gainCharge reaching maxCharge arms overloadedReady
    st.charge = st.maxCharge - 2;
    st.overloadedReady = false;
    const cellIdx = st.deck.hand.indexOf('charge_cell');
    expect(sim.dispatch({ type: 'playCard', handIndex: cellIdx }).ok).toBe(true);
    expect(st.charge).toBe(st.maxCharge);
    expect(st.overloadedReady).toBe(true);

    // resonance_coil caps at 3 procs per wave (2 already used -> only 1 more proc allowed on huge spend)
    st.deck.hand = ['arc_discharge'];
    st.charge = 10;
    st.overloadedReady = false;
    const r3 = sim.dispatch({ type: 'playCard', handIndex: 0 });
    expect(r3.ok).toBe(true);
    expect(st.resonanceCoilProcsThisWave).toBe(3);
    const coilHooks = r3.ok
      ? r3.events.filter((ev) => ev.type === 'hookTriggered' && ev.sourceId === 'relic:resonance_coil')
      : [];
    expect(coilHooks).toHaveLength(1);

    // Starting wave resets resonanceCoilProcsThisWave to 0
    sim.dispatch({ type: 'startWave' });
    expect(st.resonanceCoilProcsThisWave).toBe(0);

    // arc_pylon pushing charge >= maxCharge sets overloadedReady = true
    const pylon = createTower(200, 'arc_pylon', { col: 5, row: 4 });
    st.towers.push(pylon);
    st.charge = st.maxCharge - 2; // spell post-cast +1 -> maxCharge - 1, then arc_pylon +1 -> maxCharge
    st.overloadedReady = false;
    st.deck.hand = ['fireball'];
    st.energy = 10;
    expect(
      sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e.pos.x, y: e.pos.y } }).ok,
    ).toBe(true);
    expect(st.charge).toBe(st.maxCharge);
    expect(st.overloadedReady).toBe(true);

    // deck.ts: returnFromDiscard and returnLastSpell NEVER return tactical_shift or recall_spell
    st.deck.hand = [];
    st.deck.discardPile = ['tactical_shift', 'recall_spell', 'tactical_shift+'];
    const rng = new Rng(1);
    expect(returnFromDiscard(st, 2, cfg, sim.modifiers, rng, [])).toEqual([]);
    expect(returnLastSpell(st, cfg, sim.modifiers, [])).toBeNull();

    // triggerArcCircuitAndOverloadVolley: 3 nearest get 1.25x ('overload'), distant arcCircuit pair gets 0.85x ('shockArc')
    const simV = makeSim();
    const stV = mutableState(simV);
    stV.light.grid.fill(1);
    const tNear1 = createTower(1, 'arrow_tower', { col: 3, row: 4 });
    const tNear2 = createTower(2, 'arrow_tower', { col: 4, row: 4 });
    const tNear3 = createTower(3, 'arrow_tower', { col: 5, row: 4 });
    // Distant arcCircuit pair at col 14-15 (lightning + arrow)
    const tFarTesla = createTower(4, 'tesla_coil', { col: 14, row: 4 });
    const tFarArrow = createTower(5, 'arrow_tower', { col: 15, row: 4 });
    stV.towers.push(tNear1, tNear2, tNear3, tFarTesla, tFarArrow);

    const eNear = createEnemy({
      uid: 301,
      def: cfg.enemies.get('prism_jelly')!, // has hitShield!
      config: cfg,
      map: simV.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    eNear.pos = { x: 4.5, y: 5.5 };
    eNear.hp = 500;
    eNear.hitShield = 1; // 1 layer left -> overload shot breaks it!
    const eFar = createEnemy({
      uid: 302,
      def: cfg.enemies.get('wisp')!,
      config: cfg,
      map: simV.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    eFar.pos = { x: 14.5, y: 5.5 };
    eFar.hp = 500;
    stV.enemies.push(eNear, eFar);

    const volleyRes = triggerArcCircuitAndOverloadVolley(
      {
        config: cfg,
        towers: stV.towers,
        enemies: stV.enemies,
        modifiers: simV.modifiers,
        temps: [],
        charge: 0,
        coreHp: 50,
        maxCoreHp: 50,
        map: simV.map,
        state: stV,
        rng: new Rng(2),
      },
      { spellPos: { x: 4.5, y: 5.5 }, overloadVolley: true },
    );

    const farDamages = volleyRes.events.filter(
      (ev) => ev.type === 'enemyDamaged' && ev.uid === eFar.uid,
    );
    // Distant arcCircuit pair must fire as 0.85x lightning 'shockArc', NOT 1.25x 'overload'!
    expect(farDamages.length).toBe(2);
    for (const ev of farDamages) {
      if (ev.type === 'enemyDamaged') {
        expect(ev.reaction).toBe('shockArc');
        expect(ev.element).toBe('lightning');
      }
    }
    // Distant arcCircuit arrow_tower fires at 0.85x (NOT 1.25x!)
    const arrowBase = cfg.towers.get('arrow_tower')!.damage;
    expect(tFarArrow.stats.damage).toBe(Math.max(6, Math.round(arrowBase * 0.85)));
    expect(tFarArrow.stats.damage).toBeLessThan(Math.round(arrowBase * 1.25));
    // hitShieldBreak emitted when overload shot breaks prism_jelly's last hitShield layer
    expect(
      volleyRes.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'hitShieldBreak'),
    ).toBe(true);
  });

  it('[P0-3] 8-stack Hex Collapse has 20t ICD and bypasses hitShield; hex_obelisk B leaves 5 stacks, scales +4% maxHp, and never swallows kills', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const jellyDef = cfg.enemies.get('prism_jelly')!;
    const jelly = createEnemy({
      uid: 1,
      def: jellyDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    jelly.maxHp = 500;
    jelly.hp = 500;
    jelly.hitShield = 4;
    jelly.hex = { stacks: 8, decayIn: 60 };

    // Hit 1: hitShield reduces base+flat by 0.2x, THEN +6% maxHp (30) true damage applies cleanly!
    const h1 = applyDamage({
      base: 10,
      element: 'physical',
      source: 'tower',
      target: jelly,
      targetDef: jellyDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(h1.hexCollapse).toBe(true);
    expect(h1.total).toBeGreaterThanOrEqual(31);
    expect(jelly.hexCollapseCdTicks).toBe(20);

    // Hit 2 immediately: blocked by 20t ICD
    const h2 = applyDamage({
      base: 10,
      element: 'physical',
      source: 'tower',
      target: jelly,
      targetDef: jellyDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(h2.hexCollapse).toBeUndefined();

    // Tick 20 times -> ICD expires -> Hit 3 triggers hexCollapse again
    for (let t = 0; t < 20; t++) {
      tickEnemyStatuses(jelly, jellyDef, { balance: cfg.balance, modifiers: mods, coreHp: 50, maxCoreHp: 50 });
    }
    expect(jelly.hexCollapseCdTicks).toBe(0);
    const h3 = applyDamage({
      base: 10,
      element: 'physical',
      source: 'tower',
      target: jelly,
      targetDef: jellyDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(h3.hexCollapse).toBe(true);

    // hex_obelisk B kill credit, shield-on-kill, supplies, and hex death plague
    const sim = makeSim();
    const st = mutableState(sim);
    st.light.grid.fill(1);
    const obelisk = createTower(40, 'hex_obelisk', { col: 4, row: 4 }, 3);
    obelisk.awakening = 'B';
    obelisk.boosts.push({
      cardId: 'armor_pierce_test',
      effect: { kind: 'towerArmorPierce', ignoreArmorPct: 0.3, shieldOnKill: 3 },
    });
    st.towers.push(obelisk);

    const victim = createEnemy({
      uid: 41,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 4,
    });
    victim.maxHp = 200;
    victim.hp = 90; // main hit deals ~14 (survives), then hex_obelisk B deals 80 + 8 = 88 (+5 hex) -> KILLS!
    victim.hex = { stacks: 8, decayIn: 60 };
    victim.hexCollapseCdTicks = 20; // isolate hex_obelisk B detonation

    const neighbor = createEnemy({
      uid: 42,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 4.5,
    });
    neighbor.hp = 500;
    neighbor.maxHp = 500;
    neighbor.hex = null;

    st.enemies.push(victim, neighbor);
    st.phase = 'wave';
    const suppliesBefore = st.supplies;
    const shieldBefore = st.shield;

    const evs = sim.step();
    expect(victim.alive).toBe(false);
    expect(victim.hex?.stacks).toBe(5);
    expect(obelisk.stats.kills).toBe(1);
    expect(st.stats.kills).toBe(1);
    expect(st.supplies).toBeGreaterThan(suppliesBefore);
    expect(st.shield).toBe(shieldBefore + 3);
    expect(evs.some((ev) => ev.type === 'enemyDamaged' && ev.uid === victim.uid && ev.reaction === 'hexCollapse')).toBe(true);
    expect(evs.some((ev) => ev.type === 'enemyKilled' && ev.uid === victim.uid)).toBe(true);
    // Hex death plague spread ceil(5 * 0.5) = 3 stacks (+ 1 from obelisk pulse) to neighbor!
    const updatedNeighbor = st.enemies.find((e) => e.uid === neighbor.uid);
    expect(updatedNeighbor?.hex?.stacks).toBeGreaterThanOrEqual(3);
  });

  it('[P0-4] field_repair and master_upgrade set Lv.3 awakening, apply blood_beacon safely, ignite braziers, and recompute light grid', () => {
    const sim = makeSim({
      deck: ['field_repair', 'master_upgrade', 'flame_brazier'],
      relicIds: ['blood_beacon', 'pocket_furnace'],
      coreHp: 4, // less than blood_beacon hpCost (6) -> must clamp safely to 1!
    });
    const st = mutableState(sim);
    st.energy = 10;
    st.deck.hand = ['field_repair', 'master_upgrade'];

    // Tower 1 at Lv.2 -> field_repair brings to Lv.3 with 'AB', clamps coreHp to 1, lights brazier, expands light!
    const brazier1 = createTower(10, 'flame_brazier', { col: 16, row: 7 }, 2);
    const brazier2 = createTower(11, 'flame_brazier', { col: 15, row: 7 }, 1);
    st.towers.push(brazier1, brazier2);
    recomputeLightGrid(st, sim.map, cfg);
    const braziersBefore = st.light.litBraziers.length;

    const r1 = sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tower', uid: 10 } });
    expect(r1.ok).toBe(true);
    expect(brazier1.level).toBe(3);
    expect(brazier1.awakening).toBe('AB');
    expect(st.coreHp).toBe(1);
    expect(st.light.litBraziers.length).toBeGreaterThan(braziersBefore);
    // flame_brazier Lv.3 A/AB extends bright radius to 3.0 -> tile (14, 7) is bright (2)!
    expect(getTileLight(st, 14, 7)).toBe(2);

    // Tower 2 at Lv.1 -> master_upgrade brings directly to Lv.3 with 'AB' (still clamped at coreHp=1)
    const r2 = sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tower', uid: 11 } });
    expect(r2.ok).toBe(true);
    expect(brazier2.level).toBe(3);
    expect(brazier2.awakening).toBe('AB');
    expect(st.coreHp).toBe(1);
  });

  it('[P0-5] ash_fuse cap & filters, eternal_pyre 5-stack overflow, recoil_winch on wood_barricade, static_ring haste, shatterFrozen no double-shred + 3E cap', () => {
    // 1. ash_fuse: ignores epicenter and fire-immune enemies, caps at +3 supplies per root chain
    const simAsh = makeSim({ relicIds: ['ash_fuse'] });
    const stAsh = mutableState(simAsh);
    const burnEnemies = Array.from({ length: 6 }, (_, idx) => {
      const e = createEnemy({
        uid: 100 + idx,
        def: cfg.enemies.get('crawler')!,
        config: cfg,
        map: simAsh.map,
        actIndex: 1,
        floor: 0,
        waveIndex: 0,
        pathIndex: 0,
      });
      e.pos = { x: 5.5, y: 5.5 };
      e.hp = 500;
      e.maxHp = 500;
      e.burn = { stacks: 3, ticks: 60, nextTickIn: 20, sourceTowerUid: null };
      if (idx === 1) e.phaseImmune = { element: 'fire', ticks: 60 };
      return e;
    });
    stAsh.enemies.push(...burnEnemies);
    const supBefore = stAsh.supplies;
    triggerCombustExplosion(
      {
        config: cfg,
        state: stAsh,
        enemies: stAsh.enemies,
        towers: [],
        modifiers: simAsh.modifiers,
        coreHp: 50,
        maxCoreHp: 50,
        events: [],
        kills: [],
      },
      burnEnemies[0]!,
      1,
      { source: 'spell' },
    );
    expect(stAsh.supplies - supBefore).toBe(3);

    // Solo burning epicenter must grant 0 ash_fuse supplies
    const solo = createEnemy({
      uid: 150,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map: simAsh.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    solo.pos = { x: 10, y: 5 };
    solo.burn = { stacks: 5, ticks: 60, nextTickIn: 20, sourceTowerUid: null };
    const supBeforeSolo = stAsh.supplies;
    triggerCombustExplosion(
      {
        config: cfg,
        state: stAsh,
        enemies: [solo],
        towers: [],
        modifiers: simAsh.modifiers,
        coreHp: 50,
        maxCoreHp: 50,
        events: [],
        kills: [],
      },
      solo,
      1,
      { source: 'spell' },
    );
    expect(stAsh.supplies).toBe(supBeforeSolo);

    // 2. eternal_pyre: stacks > 5 AND emits overflow every 5 stacks crossed
    const pyreEnemy = createEnemy({
      uid: 160,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    expect(applyBurnWithOverflow(pyreEnemy, 4, cfg.balance, 999, null, true).overflowStacks).toBe(0);
    expect(applyBurnWithOverflow(pyreEnemy, 2, cfg.balance, 999, null, true).overflowStacks).toBe(1); // 4 -> 6 crosses 5
    expect(pyreEnemy.burn?.stacks).toBe(6);
    expect(applyBurnWithOverflow(pyreEnemy, 5, cfg.balance, 999, null, true).overflowStacks).toBe(1); // 6 -> 11 crosses 10
    expect(pyreEnemy.burn?.stacks).toBe(11);

    // 3. recoil_winch: works on wood_barricade (thorns=0), once per attack cycle, max 2 nearest traps at 0.75x vs front enemy
    const winchMods = new BattleHooks(cfg.balance, [
      { sourceId: 'relic:recoil_winch', effects: cfg.relics.get('recoil_winch')!.effects },
    ]).modifiers;
    const woodBar = createStructure(1, cfg.structures.get('wood_barricade')!, { col: 5, row: 5 }, winchMods, 1);
    woodBar.intervalIn = 1;
    const tr1 = createStructure(2, cfg.structures.get('spike_trap')!, { col: 4, row: 5 }, winchMods); // dist 1.0
    const tr2 = createStructure(3, cfg.structures.get('spike_trap')!, { col: 6, row: 5 }, winchMods); // dist 1.0
    const tr3 = createStructure(4, cfg.structures.get('spike_trap')!, { col: 5, row: 4 }, winchMods); // dist 1.0 (3rd trap -> must NOT fire!)
    const front = createEnemy({ uid: 201, def: cfg.enemies.get('crawler')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 5.0 });
    const rear = createEnemy({ uid: 202, def: cfg.enemies.get('crawler')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 4.8 });
    front.hp = 500;
    rear.hp = 500;
    front.blockedBy = woodBar.uid;
    rear.blockedBy = woodBar.uid;

    const winchRes = stepTrapsAndBarricades({
      config: cfg,
      structures: [woodBar, tr1, tr2, tr3],
      enemies: [rear, front],
      map,
      modifiers: winchMods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    const chainEvs = winchRes.events.filter((ev) => ev.type === 'comboReaction' && ev.kind === 'trapChain');
    expect(chainEvs).toHaveLength(2); // At most 2 traps once per cycle (not 2 * 2 enemies = 4, not 3 traps!)
    expect(rear.hp).toBe(500); // Only front blocked enemy targeted
    // spike_trap 23 * 0.75 = 17.25 - 2 armor = 15.25 -> 15 each x2 = 30 damage!
    expect(500 - front.hp).toBe(30);

    // 4. static_ring: grants -15% cooldown when spellPulseTicks > 0
    const srMods = new BattleHooks(cfg.balance, [
      { sourceId: 'relic:static_ring', effects: cfg.relics.get('static_ring')!.effects },
    ]).modifiers;
    const baseMods = createDefaultBattleModifiers(cfg.balance);
    const cannon = createTower(300, 'cannon_tower', { col: 4, row: 4 });
    cannon.spellPulseTicks = 40;
    const cdWithout = computeTowerStats(cannon, [cannon], cfg, baseMods).cooldownTicks;
    const cdWith = computeTowerStats(cannon, [cannon], cfg, srMods).cooldownTicks;
    expect(cdWith).toBeLessThan(cdWithout);
    expect(cdWith).toBe(Math.ceil(cfg.towers.get('cannon_tower')!.cooldownTicks * 0.85));

    // 5. shatterFrozen: chilled target shredded 50% (not 75%), rooted-only target shredded 50%, energy refund capped at 3
    const simSh = makeSim({ deck: ['shatter_wave'] });
    const stSh = mutableState(simSh);
    stSh.light.grid.fill(1);
    stSh.energy = 2; // spends 2 -> 0, refunds max 3 -> ends at 3!
    stSh.deck.hand = ['shatter_wave'];

    const chilledTank = createEnemy({ uid: 400, def: cfg.enemies.get('barnacle_hulk')!, config: cfg, map: simSh.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    chilledTank.hp = 500;
    chilledTank.armor = 20;
    chilledTank.chill = { pct: 0.4, ticks: 60 };

    const rootedTank = createEnemy({ uid: 401, def: cfg.enemies.get('barnacle_hulk')!, config: cfg, map: simSh.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    rootedTank.hp = 500;
    rootedTank.armor = 20;
    rootedTank.rootTicks = 40;

    // 5 fragile chilled wisps spaced > 2.0 tiles apart so they die directly to shatter_wave (not splash)
    const wisps = Array.from({ length: 5 }, (_, k) => {
      const w = createEnemy({
        uid: 410 + k,
        def: cfg.enemies.get('wisp')!,
        config: cfg,
        map: simSh.map,
        actIndex: 1,
        floor: 0,
        waveIndex: 0,
        pathIndex: 0,
        progress: 4 + k * 3,
      });
      w.hp = 10;
      w.chill = { pct: 0.3, ticks: 40 };
      return w;
    });
    stSh.enemies.push(chilledTank, rootedTank, ...wisps);

    expect(simSh.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(chilledTank.armor).toBe(10); // 50% once via thermalShock (NOT 5 from 75% double-shred!)
    expect(rootedTank.armor).toBe(10); // 50% via eff.shredPct
    expect(stSh.energy).toBe(3); // 2 - 2 + min(3, 5) = 3
  });

  it('[P1-1] lit-tile depleted traps stay dormant and revive on wave clear; fire traps trigger reactions; detonateAllTraps supports crit & litMul', () => {
    const sim = makeSim();
    const st = mutableState(sim);
    const mods = sim.modifiers;

    // Place a lit trap and a dark trap, both with 1 charge
    const litTrap = createStructure(501, cfg.structures.get('spike_trap')!, { col: 15, row: 8 }, mods);
    litTrap.charges = 1;
    const darkTrap = createStructure(502, cfg.structures.get('spike_trap')!, { col: 2, row: 5 }, mods);
    darkTrap.charges = 1;
    st.structures.push(litTrap, darkTrap);

    // Ensure (15,8) is lit and (2,5) is dark
    st.light.grid.fill(0);
    st.light.grid[8 * 20 + 15] = 1;

    const litProg = sim.map.progressOfTile(0, { col: 15, row: 8 })!;
    const darkProg = sim.map.progressOfTile(0, { col: 2, row: 5 })!;
    const eLit = createEnemy({ uid: 510, def: cfg.enemies.get('crawler')!, config: cfg, map: sim.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: litProg });
    eLit.hp = 100;
    const eDark = createEnemy({ uid: 511, def: cfg.enemies.get('crawler')!, config: cfg, map: sim.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: darkProg });
    eDark.hp = 100;
    st.enemies.push(eLit, eDark);
    st.phase = 'wave';

    const stepEvs = sim.step();
    expect(litTrap.charges).toBe(0);
    expect(darkTrap.charges).toBe(0);
    // Lit trap stays dormant (NO structureRemoved), dark trap removed!
    expect(stepEvs.some((ev) => ev.type === 'structureRemoved' && ev.uid === litTrap.uid)).toBe(false);
    expect(stepEvs.some((ev) => ev.type === 'structureRemoved' && ev.uid === darkTrap.uid)).toBe(true);
    expect(st.structures.some((s) => s.uid === litTrap.uid)).toBe(true);
    expect(st.structures.some((s) => s.uid === darkTrap.uid)).toBe(false);

    // Clear wave -> dormant lit trap revives to 2 charges!
    for (const e of st.enemies) e.alive = false;
    sim.step();
    expect(st.phase).toBe('build');
    expect(litTrap.charges).toBe(2);

    // Fire trap triggers thermal shock splash & burn overflow combust
    const fireTrapDef: StructureDef = {
      id: 'test_fire_trap',
      name: 'Test Fire Trap',
      kind: 'trap',
      charges: 2,
      trigger: {
        damage: 20,
        element: 'fire',
        applyStatus: [{ type: 'burn', stacks: 2 }],
      },
      spriteKey: 'structure_spike_trap',
    };
    const customConfig = {
      ...cfg,
      structures: new Map(cfg.structures).set('test_fire_trap', fireTrapDef),
    };
    const fireTrap = createStructure(520, fireTrapDef, { col: 3, row: 5 }, mods);
    const target = createEnemy({ uid: 521, def: cfg.enemies.get('barnacle_hulk')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
    target.hp = 500;
    target.chill = { pct: 0.4, ticks: 60 };
    target.burn = { stacks: 5, ticks: 60, nextTickIn: 20, sourceTowerUid: null };
    const bystander = createEnemy({ uid: 522, def: cfg.enemies.get('crawler')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3.5 });
    bystander.hp = 500;

    const fireRes = stepTrapsAndBarricades({
      config: customConfig,
      structures: [fireTrap],
      enemies: [target, bystander],
      map,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(fireRes.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'thermalShock')).toBe(true);
    expect(fireRes.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'combust')).toBe(true);

    // detonateAllTraps supports litMul (1.25x in bright light) and clockworkTrapCritChance
    const simDet = makeSim({ deck: ['chain_detonate'], relicIds: ['clockwork_reloader'] });
    const stDet = mutableState(simDet);
    stDet.energy = 10;
    stDet.deck.hand = ['chain_detonate'];
    // Set bright light on tile (10,5)
    stDet.light.grid[5 * 20 + 10] = 2;
    const sp = createStructure(530, cfg.structures.get('spike_trap')!, { col: 10, row: 5 }, simDet.modifiers);
    stDet.structures.push(sp);
    // Put 12 enemies around (10.5, 5.5) so 25% crit triggers reliably and litMul boosts every hit
    for (let i = 0; i < 12; i++) {
      const en = createEnemy({ uid: 540 + i, def: cfg.enemies.get('wisp')!, config: cfg, map: simDet.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
      en.pos = { x: 10.5, y: 5.5 };
      en.hp = 500;
      stDet.enemies.push(en);
    }
    const detRes = simDet.dispatch({ type: 'playCard', handIndex: 0 });
    expect(detRes.ok).toBe(true);
    if (detRes.ok) {
      const dmgEvs = detRes.events.filter((ev) => ev.type === 'enemyDamaged' && ev.source === 'structure');
      // base round(23*1.2) = 28; with litMul 1.25 -> 35; with 2x crit -> 70
      expect(dmgEvs.some((ev) => ev.type === 'enemyDamaged' && ev.amount >= 35)).toBe(true);
      expect(dmgEvs.some((ev) => ev.type === 'enemyDamaged' && ev.crit)).toBe(true);
    }
  });

  it('[P1-2] attributes reaction damage, reaction kill credits/aura/shield, non-lethal burn DoT, and arrow_tower B supply events', () => {
    const sim = makeSim();
    const st = mutableState(sim);
    st.light.grid.fill(1);

    const beacon = createTower(600, 'ember_beacon', { col: 4, row: 4 }, 2); // goldPerKill=1
    const brazier = createTower(601, 'flame_brazier', { col: 5, row: 4 });
    brazier.boosts.push(
      { cardId: 'bounty_mark', effect: { kind: 'towerKillSupplies', amount: 3 } },
      { cardId: 'pierce_test', effect: { kind: 'towerArmorPierce', ignoreArmorPct: 0.2, shieldOnKill: 2 } },
    );
    const arrowB = createTower(602, 'arrow_tower', { col: 6, row: 4 }, 3);
    arrowB.awakening = 'B';
    st.towers.push(beacon, brazier, arrowB);

    // 1. Reaction kill from combust credits brazier kills, damage, auraGold, towerKillSupplies, shieldOnKill
    const epi = createEnemy({ uid: 610, def: cfg.enemies.get('wisp')!, config: cfg, map: sim.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    epi.pos = { x: 5.5, y: 5.5 };
    epi.hp = 5;
    st.enemies.push(epi);
    const kills: Array<{ enemy: typeof epi; enemyDef: NonNullable<ReturnType<typeof cfg.enemies.get>>; supplies: number }> = [];
    const evs: SimEvent[] = [];
    triggerCombustExplosion(
      {
        config: cfg,
        state: st,
        enemies: st.enemies,
        towers: st.towers,
        modifiers: sim.modifiers,
        coreHp: st.coreHp,
        maxCoreHp: st.maxCoreHp,
        events: evs,
        kills,
      },
      epi,
      1,
      { source: 'tower', sourceTowerUid: brazier.uid },
    );
    expect(brazier.stats.damage).toBeGreaterThan(0);
    expect(brazier.stats.kills).toBe(1);
    expect(st.shield).toBe(2);
    // wisp(2) + aura(1) + bounty(3) = 6
    expect(kills[0]?.supplies).toBe(6);

    // 2. Non-lethal burn DoT credits tower.stats.damage and state.stats.damageByTower
    const tank = createEnemy({ uid: 611, def: cfg.enemies.get('barnacle_hulk')!, config: cfg, map: sim.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    tank.pos = { x: 12, y: 10 }; // out of tower range so only burn ticks
    tank.hp = 500;
    tank.burn = { stacks: 3, ticks: 60, nextTickIn: 1, sourceTowerUid: brazier.uid };
    st.enemies = [tank];
    st.phase = 'wave';
    const brazierDmgBefore = brazier.stats.damage;
    const statsDmgBefore = st.stats.damageByTower['flame_brazier'] ?? 0;
    sim.step();
    expect(brazier.stats.damage).toBe(brazierDmgBefore + 6);
    expect(st.stats.damageByTower['flame_brazier']).toBe(statsDmgBefore + 6);

    // 3. arrow_tower B records suppliesEarned & emits resourceChanged
    const arrowTarget = createEnemy({ uid: 612, def: cfg.enemies.get('barnacle_hulk')!, config: cfg, map: sim.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 6 });
    arrowTarget.hp = 500;
    st.enemies = [arrowTarget];
    arrowB.cooldown = 0;
    brazier.cooldown = 99;
    const earnedBefore = st.stats.suppliesEarned;
    const stepEvs = sim.step();
    expect(st.stats.suppliesEarned).toBeGreaterThan(earnedBefore);
    expect(stepEvs.some((ev) => ev.type === 'resourceChanged' && ev.resource === 'supplies' && ev.delta === 1)).toBe(true);
  });

  it('[P1-3] burrowed pause, multi-ability channel queue, tightened interrupts, boss 30t+60t immunity, hitShield burn DoT, fogStalker exposure while staggered, onDeathSpawn spawnWave', () => {
    const rng = new Rng(77);

    // 1. Burrowed glacier_wyrm pauses summon timer & clears channeling
    const wyrm = createEnemy({
      uid: 700,
      def: cfg.enemies.get('glacier_wyrm')!,
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    wyrm.hp = Math.floor(wyrm.maxHp * 0.4); // unlock phase 1 summon ability
    tickEnemyAbilities(wyrm, { enemies: [wyrm], towers: [], map, rng, isBoss: true });
    const summonIdx = wyrm.abilities.findIndex((a) => a.kind === 'summon');
    expect(summonIdx).toBeGreaterThanOrEqual(0);
    wyrm.abilityTimers[summonIdx] = 140; // channeling summon
    wyrm.channeling = { abilityIndex: summonIdx, abilityKind: 'summon', ticksLeft: 20, totalTicks: 50 };
    wyrm.abilityTimers[0] = 199; // burrow triggers next tick!
    const burrowRes = tickEnemyAbilities(wyrm, { enemies: [wyrm], towers: [], map, rng, isBoss: true });
    expect(wyrm.burrowedTicks).toBe(60);
    expect(wyrm.channeling).toBeUndefined();
    expect(burrowRes.spawns).toHaveLength(0);
    const timerBefore = wyrm.abilityTimers[summonIdx];
    for (let t = 0; t < 15; t++) {
      const r = tickEnemyAbilities(wyrm, { enemies: [wyrm], towers: [], map, rng, isBoss: true });
      expect(r.spawns).toHaveLength(0);
    }
    expect(wyrm.abilityTimers[summonIdx]).toBe(timerBefore);

    // 2. Multi-ability boss pauses 2nd channeled ability at everyTicks - chTicks so NO silent cast occurs
    const sov = createEnemy({
      uid: 701,
      def: cfg.enemies.get('winter_sovereign')!, // disableTowers (150t) + shieldAura (140t)
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    // Tick to 105: shieldAura (idx 1) channels from 90..140; disableTowers (idx 0) must pause at 100 (= 150 - 50)!
    for (let t = 0; t < 105; t++) {
      tickEnemyAbilities(sov, { enemies: [sov], towers: [], map, rng, isBoss: true });
    }
    expect(sov.channeling?.abilityIndex).toBe(1);
    expect(sov.abilityTimers[0]).toBe(100);

    // 3. Boss stagger is 30t + 60t post-stagger interrupt immunity
    const bossEvs: SimEvent[] = [];
    expect(tryInterruptChanneling(sov, bossEvs, true)).toBe(true);
    expect(sov.staggerTicks).toBe(30);
    expect(sov.staggerImmuneTicks).toBe(60);
    // Advance 30 ticks of stagger -> stagger ends, immunity still 60
    for (let t = 0; t < 30; t++) {
      tickEnemyAbilities(sov, { enemies: [sov], towers: [], map, rng, isBoss: true });
    }
    expect(sov.staggerTicks).toBe(0);
    expect(sov.staggerImmuneTicks).toBe(60);
    // Fake a channel during immunity -> tryInterruptChanneling MUST return false
    sov.channeling = { abilityIndex: 0, abilityKind: 'disableTowers', ticksLeft: 30, totalTicks: 50 };
    expect(tryInterruptChanneling(sov, bossEvs, true)).toBe(false);
    expect(sov.channeling).toBeDefined();

    // 4. Tightened interrupt triggers: low-dmg (<15) spell (hex_bolt=10, frost_nova=6) & spike_trap do NOT interrupt; hex_snare DOES
    const simInt = makeSim({ deck: ['hex_bolt', 'frost_nova'] });
    const stInt = mutableState(simInt);
    stInt.light.grid.fill(1);
    stInt.energy = 10;
    stInt.deck.hand = ['hex_bolt', 'frost_nova']; // 10 dmg + hex, 6 dmg + chill (both < 15 dmg, no root/shock/pushBack)
    const priest = createEnemy({ uid: 710, def: cfg.enemies.get('eclipse_priest')!, config: cfg, map: simInt.map, actIndex: 4, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
    priest.hp = 500;
    priest.channeling = { abilityIndex: 0, abilityKind: 'backlineAnchor', ticksLeft: 30, totalTicks: 50 };
    stInt.enemies.push(priest);

    expect(
      simInt.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: priest.pos.x, y: priest.pos.y } }).ok,
    ).toBe(true);
    expect(priest.channeling).toBeDefined(); // 10-dmg hex_bolt must NOT interrupt
    expect(
      simInt.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: priest.pos.x, y: priest.pos.y } }).ok,
    ).toBe(true);
    expect(priest.channeling).toBeDefined(); // 6-dmg frost_nova must NOT interrupt

    const spike = createStructure(720, cfg.structures.get('spike_trap')!, { col: 3, row: 5 }, simInt.modifiers);
    stepTrapsAndBarricades({
      config: cfg,
      structures: [spike],
      enemies: [priest],
      map: simInt.map,
      modifiers: simInt.modifiers,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(priest.channeling).toBeDefined(); // plain spike_trap must NOT interrupt

    const snare = createStructure(721, cfg.structures.get('hex_snare')!, { col: 3, row: 5 }, simInt.modifiers);
    stepTrapsAndBarricades({
      config: cfg,
      structures: [snare],
      enemies: [priest],
      map: simInt.map,
      modifiers: simInt.modifiers,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(priest.channeling).toBeUndefined(); // root trap DOES interrupt!

    // 5. hitShield: burn DoT takes 0.2x WITHOUT stripping a layer
    const jelly = createEnemy({ uid: 730, def: cfg.enemies.get('prism_jelly')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    jelly.hp = 200;
    jelly.hitShield = 4;
    const burnHit = applyDamage({
      base: 20,
      element: 'fire',
      source: 'burn',
      target: jelly,
      targetDef: cfg.enemies.get('prism_jelly')!,
      balance: cfg.balance,
      modifiers: createDefaultBattleModifiers(cfg.balance),
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(burnHit.total).toBe(4); // 20 * 0.2
    expect(jelly.hitShield).toBe(4); // layer NOT stripped by burn DoT!

    // 6. fogStalker litExposed updates even while staggered
    const wolf = createEnemy({ uid: 731, def: cfg.enemies.get('runner')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
    wolf.staggerTicks = 10;
    wolf.litExposed = true;
    tickEnemyAbilities(wolf, { enemies: [wolf], towers: [], map, rng, posLight: 0 });
    expect(wolf.litExposed).toBe(false);
    tickEnemyAbilities(wolf, { enemies: [wolf], towers: [], map, rng, posLight: 2 });
    expect(wolf.litExposed).toBe(true);

    // 7. onDeathSpawn propagates spawnWave
    const slime = createEnemy({ uid: 732, def: cfg.enemies.get('mire_slime')!, config: cfg, map, actIndex: 1, floor: 0, waveIndex: 2, pathIndex: 0 });
    slime.spawnWave = 2;
    const deathRes = triggerEnemyDeathAbilities(slime, []);
    expect(deathRes.spawns[0]?.spawnWave).toBe(2);
  });

  it('[P1-4] dense_fog dark crits on spells & traps, tide_shift shifts wave>=1 spawn lanes, prism_lens_card extends tower light', () => {
    // 1. dense_fog: 1.5x dark crits on spells and traps
    const simFog = makeSim({ battleModifierId: 'dense_fog', deck: ['fireball'] });
    const stFog = mutableState(simFog);
    stFog.light.grid.fill(0); // all dark
    stFog.energy = 10;
    stFog.deck.hand = ['fireball'];
    for (let i = 0; i < 20; i++) {
      const en = createEnemy({ uid: 800 + i, def: cfg.enemies.get('wisp')!, config: cfg, map: simFog.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0 });
      en.pos = { x: 5.5, y: 5.5 };
      en.hp = 500;
      stFog.enemies.push(en);
    }
    const fbRes = simFog.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: 5.5, y: 5.5 } });
    expect(fbRes.ok).toBe(true);
    if (fbRes.ok) {
      const crits = fbRes.events.filter((ev) => ev.type === 'enemyDamaged' && ev.source === 'spell' && ev.crit);
      expect(crits.length).toBeGreaterThan(0);
    }

    // Dark trap crit
    const trap = createStructure(830, cfg.structures.get('spike_trap')!, { col: 3, row: 5 }, simFog.modifiers);
    trap.charges = 20;
    const darkTargets = Array.from({ length: 20 }, (_, i) => {
      const en = createEnemy({ uid: 840 + i, def: cfg.enemies.get('wisp')!, config: cfg, map: simFog.map, actIndex: 1, floor: 0, waveIndex: 0, pathIndex: 0, progress: 3 });
      en.hp = 500;
      return en;
    });
    const trapRes = stepTrapsAndBarricades({
      config: cfg,
      structures: [trap],
      enemies: darkTargets,
      map: simFog.map,
      modifiers: simFog.modifiers,
      coreHp: 50,
      maxCoreHp: 50,
      rng: new Rng(99),
      state: stFog,
    });
    expect(trapRes.events.some((ev) => ev.type === 'enemyDamaged' && ev.source === 'structure' && ev.crit)).toBe(true);

    // 2. tide_shift: shifts waveIndex >= 1 spawn indices on multi-spawn map (a2_m1 has 2 spawns)
    const simTide = makeSim({
      mapId: 'a2_m1',
      battleModifierId: 'tide_shift',
      waves: [
        { groups: [{ enemy: 'wisp', count: 1, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
        { groups: [{ enemy: 'wisp', count: 1, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
      ],
    });
    expect(simTide.map.spawns.length).toBe(2);
    simTide.dispatch({ type: 'startWave' });
    simTide.step();
    expect(simTide.state.enemies[0]!.pathIndex).toBe(0); // wave 0 unchanged
    // Clear wave 0 -> enter wave 1 -> spawn shifts from 0 to (0 + 1) % 2 = 1!
    (simTide.state.enemies[0] as { alive: boolean }).alive = false;
    simTide.step();
    expect(simTide.state.phase).toBe('build');
    simTide.dispatch({ type: 'startWave' });
    simTide.step();
    expect(simTide.state.enemies[0]!.pathIndex).toBe(1);

    // 3. prism_lens_card (towerRangeAdd) extends tower light radius & recomputes light grid immediately
    const simLens = makeSim({ deck: ['prism_lens_card+'] });
    const stLens = mutableState(simLens);
    stLens.energy = 10;
    stLens.deck.hand = ['prism_lens_card+']; // towerRangeAdd: +1.0
    // Aim beam away from far-left tower at (2, 2)
    simLens.dispatch({ type: 'aimBeam', targetAngleDeg10: 0 });
    const arrow = createTower(860, 'arrow_tower', { col: 2, row: 2 }); // default dim lightRadius=1.5
    stLens.towers.push(arrow);
    recomputeLightGrid(stLens, simLens.map, cfg);
    // Tile (4, 2) is distance 2.0 > 1.5 -> dark before prism_lens_card+
    expect(getTileLight(stLens, 4, 2)).toBe(0);
    expect(simLens.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tower', uid: 860 } }).ok).toBe(true);
    // After prism_lens_card+ (+1.0 -> dim 2.5): tile (4, 2) is now lit!
    expect(getTileLight(stLens, 4, 2)).toBeGreaterThanOrEqual(1);
  });

  it('[P1-5] caches computeTowerLinks via getTowerSynergyFlagsFromLinks and BattleSim.getActiveTowerLinks signature', () => {
    const sim = makeSim();
    const st = mutableState(sim);
    const repeater = createTower(900, 'repeater_tower', { col: 5, row: 4 });
    const flame = createTower(901, 'flame_brazier', { col: 6, row: 4 });
    st.towers.push(repeater, flame);

    const links1 = sim.getActiveTowerLinks();
    const links2 = sim.getActiveTowerLinks();
    expect(links1.length).toBeGreaterThan(0);
    // Same reference returned when structural signature is unchanged (O(1) UI polling)
    expect(links2).toBe(links1);

    // getTowerSynergyFlagsFromLinks matches getTowerSynergyFlags
    const direct = getTowerSynergyFlags(repeater, st.towers, st.structures, cfg);
    const fromPrecomputed = getTowerSynergyFlagsFromLinks(
      repeater,
      computeTowerLinks(st.towers, st.structures, cfg),
      cfg,
    );
    expect(fromPrecomputed).toEqual(direct);

    // Adding a tower or depleting a structure invalidates cache cleanly
    const frost = createTower(902, 'frost_totem', { col: 6, row: 5 });
    st.towers.push(frost);
    const links3 = sim.getActiveTowerLinks();
    expect(links3).not.toBe(links1);
    expect(links3.some((l) => l.kind === 'thermalResonance')).toBe(true);

    // Also verify stepTowers uses precomputedLinks cleanly with multiple towers
    const stepRes = stepTowers({
      config: cfg,
      towers: st.towers,
      enemies: [],
      modifiers: sim.modifiers,
      temps: [],
      charge: 0,
      coreHp: 50,
      maxCoreHp: 50,
      map: sim.map,
      state: st,
      rng: new Rng(1),
    });
    expect(stepRes.events).toEqual([]);
  });
});
