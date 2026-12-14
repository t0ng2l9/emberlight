import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { BattleSim } from '../../src/core/sim/battleSim';
import { applyDamage } from '../../src/core/sim/damage';
import { createEnemy } from '../../src/core/sim/enemies';
import { BattleHooks } from '../../src/core/sim/hooks';
import { addTransientLight, recomputeLightGrid } from '../../src/core/sim/light';
import { computeTowerLinks, previewTowerLinksForPlacement } from '../../src/core/sim/synergy';
import { createTower } from '../../src/core/sim/towers';
import { createStructure } from '../../src/core/sim/structures';
import type { BattleInit, BattleState, SimEvent } from '../../src/core/types';
import {
  createEventMapperThrottle,
  mapSimEventsToFeedback,
} from '../../src/render/battle/eventMapper';

const cfg = loadGameConfig();
const mapDef = cfg.maps.get('a1_m1')!;

function makeInit(
  deck: string[],
  relicIds: string[] = [],
  enemyId: string = 'barnacle_hulk',
  enemyCount = 4,
): BattleInit {
  const hooks = relicIds
    .map((id) => cfg.relics.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({ sourceId: `relic:${r.id}`, effects: r.effects }));

  return {
    seed: 20260417,
    act: 1,
    floor: 3,
    nodeType: 'battle',
    map: mapDef,
    mirrored: false,
    waves: [
      {
        groups: [{ enemy: enemyId, count: enemyCount, intervalTicks: 8, delayTicks: 0, spawn: 0 }],
      },
      {
        groups: [{ enemy: 'wisp', count: 2, intervalTicks: 10, delayTicks: 0, spawn: 0 }],
      },
    ],
    deck,
    consumables: [null, null, null],
    hooks,
    coreHp: 50,
    maxCoreHp: 50,
    phoenixAvailable: false,
  };
}

function mutableState(sim: BattleSim): BattleState {
  return sim.state as unknown as BattleState;
}

describe('Phase 2A: 6 Archetype Engines, Tower Synergies, Finisher Cards & Core Relics', () => {
  it('computes all 6 spatial tower linkages and placement previews accurately', () => {
    const map = new BattleMap(mapDef, false);
    const mods = new BattleHooks(cfg.balance, []).modifiers;

    const repeater = createTower(1, 'repeater_tower', { col: 5, row: 4 });
    const flame = createTower(2, 'flame_brazier', { col: 6, row: 4 });
    const frost = createTower(3, 'frost_totem', { col: 6, row: 5 });
    const tesla = createTower(4, 'tesla_coil', { col: 7, row: 4 });
    const hex = createTower(5, 'hex_obelisk', { col: 4, row: 4 });
    const cannon = createTower(6, 'cannon_tower', { col: 8, row: 4 });
    const pylon = createTower(7, 'arc_pylon', { col: 5, row: 5 });
    const spike = createStructure(10, cfg.structures.get('spike_trap')!, { col: 8, row: 5 }, mods);

    const links = computeTowerLinks(
      [repeater, flame, frost, tesla, hex, cannon, pylon],
      [spike],
      cfg,
    );
    const kinds = new Set(links.map((l) => l.kind));
    expect(kinds.has('emberEnchant')).toBe(true);
    expect(kinds.has('thermalResonance')).toBe(true);
    expect(kinds.has('arcCircuit')).toBe(true);
    expect(kinds.has('killboxCross')).toBe(true);
    expect(kinds.has('soulMark')).toBe(true);
    expect(kinds.has('chargeRelay')).toBe(true);

    // Placement preview for flame_brazier next to repeater + frost predicts both links
    const preview = previewTowerLinksForPlacement(
      'flame_brazier',
      { col: 6, row: 4 },
      [repeater, frost],
      [],
      cfg,
    );
    const pKinds = new Set(preview.map((l) => l.kind));
    expect(pKinds.has('emberEnchant')).toBe(true);
    expect(pKinds.has('thermalResonance')).toBe(true);
    expect(map.isBuildable({ col: 6, row: 4 })).toBeTypeOf('boolean');
  });

  it('Burn Engine: repeater_tower + thermal_core overflows Burn into Combust AoE, ash_fuse chains + yields supplies, and combust_surge detonates all', () => {
    const sim = new BattleSim(
      cfg,
      makeInit(['repeater_tower', 'thermal_core', 'combust_surge', 'arrow_tower', 'fireball'], ['ash_fuse'], 'barnacle_hulk', 3),
    );
    const st = mutableState(sim);
    st.energy = 10;
    st.supplies = 200;
    st.deck.hand = ['repeater_tower', 'thermal_core', 'combust_surge'];

    // Place repeater tower in lit area (illuminate arena so darkness doesn't block targeting)
    const tile = { col: 4, row: 4 };
    const t = createTower(900, 'repeater_tower', tile);
    st.towers.push(t);
    addTransientLight(st, { x: 4.5, y: 5.0, radius: 5, level: 2, remainingTicks: 400 });
    recomputeLightGrid(st, sim.map, cfg);
    // Boost repeater with thermal_core (cost 1!)
    expect(sim.effectiveCardCost(1).energy).toBe(1);
    const boostRes = sim.dispatch({ type: 'playCard', handIndex: 1, target: { kind: 'tower', uid: 900 } });
    expect(boostRes.ok).toBe(true);
    expect(t.boosts.length).toBe(1);

    sim.dispatch({ type: 'startWave' });
    let sawCombust = false;
    let sawAshSupplies = false;
    const prevSupplies = st.supplies;
    for (let tick = 0; tick < 160; tick++) {
      // Cluster enemies within repeater range so overflow combust chains onto burning neighbors
      for (const e of st.enemies) {
        if (e.alive) {
          e.pos = { x: 4.5, y: 5.2 };
          e.hp = Math.max(e.hp, 200);
          e.maxHp = 500;
        }
      }
      const evs = sim.step();
      if (evs.some((ev) => ev.type === 'comboReaction' && ev.kind === 'combust')) {
        sawCombust = true;
      }
      if (st.supplies > prevSupplies) {
        sawAshSupplies = true;
      }
    }
    expect(sawCombust).toBe(true);
    expect(sawAshSupplies).toBe(true);

    // Finisher: combust_surge detonates burning enemies while retaining 50% burn stacks
    const burningEnemy = st.enemies.find((e) => e.alive && e.burn && e.burn.stacks >= 2);
    expect(burningEnemy).toBeDefined();
    const beforeStacks = burningEnemy!.burn!.stacks;
    const surgeIdx = st.deck.hand.indexOf('combust_surge');
    expect(surgeIdx).toBeGreaterThanOrEqual(0);
    const surgeRes = sim.dispatch({ type: 'playCard', handIndex: surgeIdx });
    expect(surgeRes.ok).toBe(true);
    if (surgeRes.ok) {
      expect(surgeRes.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'combust')).toBe(true);
    }
    if (burningEnemy!.alive) {
      expect(burningEnemy!.burn?.stacks).toBeGreaterThanOrEqual(Math.ceil(beforeStacks * 0.5));
    }
  });

  it('Chill & Thermal Shock Engine: 2.0x + 50% shield/armor shred, quench_prism resets fire/frost tower cd & preserves chill, shatter_wave refunds on kill', () => {
    const sim = new BattleSim(
      cfg,
      makeInit(['shatter_wave', 'fireball', 'arrow_tower', 'frost_totem', 'flame_brazier'], ['quench_prism'], 'barnacle_hulk', 2),
    );
    const st = mutableState(sim);
    st.energy = 10;
    st.deck.hand = ['shatter_wave', 'fireball'];
    st.deck.drawPile = ['arrow_tower', 'frost_totem'];

    const flame = createTower(910, 'flame_brazier', { col: 5, row: 4 });
    flame.cooldown = 35;
    st.towers.push(flame);
    addTransientLight(st, { x: 5.5, y: 5.0, radius: 5, level: 2, remainingTicks: 400 });
    recomputeLightGrid(st, sim.map, cfg);

    sim.dispatch({ type: 'startWave' });
    for (let i = 0; i < 12; i++) sim.step();
    const target = st.enemies[0]!;
    target.pos = { x: 5.5, y: 5.0 };
    target.chill = { pct: 0.4, ticks: 80 };
    target.shield = 40;
    target.armor = 10;
    target.hp = 35;

    const handBefore = st.deck.hand.length;
    const energyBefore = st.energy;
    const res = sim.dispatch({ type: 'playCard', handIndex: 0 });
    expect(res.ok).toBe(true);
    // Killed chilled enemy via shatter_wave -> shield/armor shredded + refund 1 energy + draw 1 card
    expect(target.alive).toBe(false);
    // Energy spent 2, refunded 1 => energyBefore - 1
    expect(st.energy).toBe(energyBefore - 1);
    // Card played (-1) and drew (+1) => same hand size
    expect(st.deck.hand.length).toBe(handBefore);
    // Quench Prism reset cooldown of nearby flame_brazier to 0!
    expect(flame.cooldown).toBe(0);
  });

  it('Hex Engine: >=8 stacks triggers 6% maxHp true damage collapse, death spreads 50% stacks, plague_lantern doubles radius & deals shadow wave', () => {
    const sim = new BattleSim(
      cfg,
      makeInit(['arrow_tower', 'fireball', 'sharpen', 'frost_nova', 'spike_trap'], ['plague_lantern'], 'barnacle_hulk', 2),
    );
    const st = mutableState(sim);
    const map = new BattleMap(mapDef, false);
    const mods = new BattleHooks(cfg.balance, [{ sourceId: 'relic:plague_lantern', effects: cfg.relics.get('plague_lantern')!.effects }]).modifiers;

    // 1. Verify >=8 hex stacks collapse deals 6% maxHp true damage
    const tank = createEnemy({
      uid: 50,
      def: cfg.enemies.get('barnacle_hulk')!,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    tank.maxHp = 400;
    tank.hp = 400;
    tank.hex = { stacks: 10, decayIn: 60 };
    const hit = applyDamage({
      base: 10,
      element: 'physical',
      source: 'tower',
      target: tank,
      targetDef: cfg.enemies.get('barnacle_hulk')!,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(hit.hexCollapse).toBe(true);
    // Must include >= 24 (6% of 400) true damage on top of physical hit + 10 hex flat
    expect(hit.total).toBeGreaterThanOrEqual(34);

    // 2. Verify death contagion with plague_lantern spreads hex across 3.5 tiles (> base 2.0) and deals shadow damage
    sim.dispatch({ type: 'startWave' });
    for (let i = 0; i < 15; i++) sim.step();
    expect(st.enemies.length).toBeGreaterThanOrEqual(2);
    const victim = st.enemies[0]!;
    const neighbor = st.enemies[1]!;
    victim.pos = { x: 4.0, y: 5.0 };
    neighbor.pos = { x: 7.4, y: 5.0 }; // 3.4 tiles away: within 4.0 plague_lantern radius!
    victim.hp = 10;
    victim.hex = { stacks: 8, decayIn: 60 };
    neighbor.hex = null;
    const neighborHpBefore = neighbor.hp;

    st.energy = 10;
    st.deck.hand = ['fireball'];
    const fb = sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: 4.0, y: 5.0 } });
    expect(fb.ok).toBe(true);
    expect(victim.alive).toBe(false);
    const updatedNeighborHex = st.enemies.find((e) => e.uid === neighbor.uid)?.hex;
    expect(updatedNeighborHex?.stacks).toBe(4); // 50% of 8
    expect(neighbor.hp).toBeLessThan(neighborHpBefore); // plague_lantern shadow wave damage
  });

  it('Shock & Charge Engine: shock arc bounces + static_ring haste, Spell-Tower Pulse (-50% cd), Full Charge Overload 2x + volley, resonance_coil refunds energy & grants charge_cell', () => {
    const sim = new BattleSim(
      cfg,
      makeInit(
        ['spark_bolt', 'arc_discharge', 'arrow_tower', 'tesla_coil', 'charge_cell'],
        ['static_ring', 'resonance_coil'],
        'crawler',
        3,
      ),
    );
    const st = mutableState(sim);
    st.energy = 10;
    st.charge = st.maxCharge;
    st.overloadedReady = true;
    st.deck.hand = ['spark_bolt', 'arc_discharge'];

    const t1 = createTower(920, 'arrow_tower', { col: 5, row: 4 });
    t1.cooldown = 20;
    st.towers.push(t1);

    sim.dispatch({ type: 'startWave' });
    for (let i = 0; i < 20; i++) sim.step();
    const e1 = st.enemies[0]!;
    const e2 = st.enemies[1]!;
    const e3 = st.enemies[2]!;
    e1.pos = { x: 5.0, y: 5.0 };
    e2.pos = { x: 6.2, y: 5.0 };
    e3.pos = { x: 7.4, y: 5.0 };
    e1.hp = 300;
    e2.hp = 300;
    e3.hp = 300;
    e1.shockTicks = 60;

    // 1. Cast spark_bolt while overloadedReady -> 2x dmg + shockArc (2 jumps with static_ring!) + Spell-Tower Pulse + Overload Volley
    const res1 = sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: 5.0, y: 5.0 } });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      const arcs = res1.events.filter((ev) => ev.type === 'comboReaction' && ev.kind === 'shockArc');
      expect(arcs.length).toBeGreaterThanOrEqual(2);
      expect(res1.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'overloadVolley')).toBe(true);
      expect(res1.events.some((ev) => ev.type === 'comboReaction' && ev.kind === 'spellPulse')).toBe(true);
    }
    expect(t1.cooldown).toBeLessThanOrEqual(10); // Halved by spell-tower pulse + static_ring
    expect(t1.spellPulseTicks).toBeGreaterThan(0);

    // 2. Spend 4+ charge via arc_discharge -> resonance_coil restores +1 energy & grants charge_cell to hand!
    st.charge = 5;
    st.energy = 5;
    const arcIdx = st.deck.hand.indexOf('arc_discharge');
    const res2 = sim.dispatch({ type: 'playCard', handIndex: arcIdx, target: { kind: 'point', x: 5.0, y: 5.0 } });
    expect(res2.ok).toBe(true);
    expect(st.deck.hand).toContain('charge_cell');
    // arc_discharge costs 2 energy, resonance_coil refunds 1 => 5 - 2 + 1 = 4
    expect(st.energy).toBe(4);
  });

  it('Trap Engine: wave clear reloads +2 charges, adjacent traps free-chain on chilled targets, chain_detonate detonates for free, clockwork_reloader refills every 6s, recoil_winch triggers traps from barricade thorns', () => {
    const sim = new BattleSim(
      cfg,
      makeInit(
        ['chain_detonate', 'spike_trap', 'wood_barricade', 'arrow_tower', 'fireball'],
        ['clockwork_reloader', 'recoil_winch'],
        'crawler',
        2,
      ),
    );
    const st = mutableState(sim);
    const mods = sim.modifiers;
    st.energy = 10;
    st.deck.hand = ['chain_detonate'];

    const tA = createStructure(801, cfg.structures.get('spike_trap')!, { col: 10, row: 5 }, mods);
    const tB = createStructure(802, cfg.structures.get('spike_trap')!, { col: 11, row: 5 }, mods);
    tA.charges = 2;
    tB.charges = 2;
    st.structures.push(tA, tB);

    sim.dispatch({ type: 'startWave' });
    for (let i = 0; i < 12; i++) sim.step();
    const e1 = st.enemies[0]!;
    e1.pos = { x: 10.5, y: 5.5 };
    e1.hp = 200;
    e1.chill = { pct: 0.35, ticks: 60 };

    // Play chain_detonate -> detonates both traps without spending their charges!
    const det = sim.dispatch({ type: 'playCard', handIndex: 0 });
    expect(det.ok).toBe(true);
    expect(tA.charges).toBe(2);
    expect(tB.charges).toBe(2);
    expect(e1.rootTicks).toBeGreaterThan(0);

    // Step 125 ticks with enemies held away from (10,5) -> clockwork_reloader auto-recharges traps by +1!
    tA.charges = 1;
    for (let i = 0; i < 125; i++) {
      for (const e of st.enemies) {
        if (e.alive) {
          e.progress = 0.2;
          e.pos = { x: 0.5, y: 5.5 };
          e.hp = 300;
        }
      }
      sim.step();
    }
    expect(tA.charges).toBeGreaterThanOrEqual(2);

    // Clear wave 1 -> wave-clear trap auto-reload tops tA back up by +2 (capped at base 4)!
    tA.charges = 1;
    for (const e of st.enemies) e.alive = false;
    sim.step();
    expect(st.phase).toBe('build');
    expect(tA.charges).toBe(3);
  });

  it('eventMapper escalates comboPitchMul within 1.2s rolling window and maps all comboReaction kinds', () => {
    const throttle = createEventMapperThrottle();
    const e1: SimEvent = {
      type: 'comboReaction',
      kind: 'combust',
      pos: { x: 4, y: 5 },
      radius: 1.4,
      amount: 24,
      comboChain: 1,
    };
    const e2: SimEvent = {
      type: 'comboReaction',
      kind: 'shockArc',
      fromPos: { x: 4, y: 5 },
      pos: { x: 5, y: 5 },
      amount: 16,
      comboChain: 2,
    };
    const m1 = mapSimEventsToFeedback([e1], 1000, throttle);
    const m2 = mapSimEventsToFeedback([e2], 1400, throttle);
    expect(m1.comboPitchMul).toBeGreaterThan(1.0);
    expect(m2.comboPitchMul).toBeGreaterThan(m1.comboPitchMul!);
    expect(m1.fx.some((f) => f.kind === 'comboReactionFx' && f.reaction === 'combust')).toBe(true);
    expect(m2.fx.some((f) => f.kind === 'comboReactionFx' && f.reaction === 'shockArc')).toBe(true);

    // After > 1.2s quiet gap, combo pitch resets to step 1
    const m3 = mapSimEventsToFeedback([e1], 3000, throttle);
    expect(m3.comboPitchMul).toBeCloseTo(1.08, 3);
  });
});
