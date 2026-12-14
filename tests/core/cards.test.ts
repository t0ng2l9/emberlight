import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleSim } from '../../src/core/sim/battleSim';
import { cloneJson } from '../../src/core/sim/checkpoint';
import { createEnemy } from '../../src/core/sim/enemies';
import type { BattleInit, BattleState, CardInstance } from '../../src/core/types';

function createTestSim(hand: CardInstance[], opts?: Partial<BattleInit>): BattleSim {
  const cfg = loadGameConfig();
  const init: BattleInit = {
    seed: opts?.seed ?? 42,
    map: opts?.map ?? cfg.maps.get('a1_m1')!,
    mirrored: opts?.mirrored ?? false,
    waves: opts?.waves ?? [
      { groups: [{ enemy: 'crawler', count: 2, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
    ],
    nodeType: opts?.nodeType ?? 'battle',
    act: opts?.act ?? 1,
    floor: opts?.floor ?? 0,
    coreHp: opts?.coreHp ?? 50,
    maxCoreHp: opts?.maxCoreHp ?? 50,
    deck: opts?.deck ?? [...hand],
    consumables: opts?.consumables ?? [null, null, null],
    hooks: opts?.hooks ?? [],
    phoenixAvailable: opts?.phoenixAvailable ?? false,
  };
  const sim = new BattleSim(cfg, init);
  const state = sim.state as BattleState;
  state.deck.hand = [...hand];
  state.deck.drawPile = ['arrow_tower', 'fireball', 'spike_trap', 'wood_barricade', 'spark_bolt'];
  state.deck.discardPile = [];
  state.deck.exhausted = [];
  state.energy = 10;
  state.supplies = 100;
  // Isolate pure card-effect arithmetic in uniform dim light (CR-01 dark/bright tests live in light.test.ts)
  state.light.grid.fill(1);
  return sim;
}

function addCrawler(sim: BattleSim, uid: number, progress: number, hp = 200) {
  const cfg = loadGameConfig();
  const e = createEnemy({
    uid,
    def: cfg.enemies.get('crawler')!,
    config: cfg,
    map: sim.map,
    actIndex: 1,
    floor: 0,
    waveIndex: 0,
    pathIndex: 0,
    progress,
  });
  e.hp = hp;
  e.maxHp = hp;
  (sim.state as BattleState).enemies.push(e);
  return e;
}

describe('cards & all CardEffect kinds', () => {
  it('validates all failure conditions with exact error codes and ZERO BattleState mutation', () => {
    const sim = createTestSim([
      'arrow_tower',
      'spike_trap',
      'fireball',
      'spark_bolt',
      'arc_discharge',
      'pay_to_win',
      'curse_dread',
      'sharpen',
      'field_repair',
      'ember_beacon',
    ]);
    const state = sim.state as BattleState;
    state.energy = 1;
    state.supplies = 5;
    state.charge = 0;

    const assertRejected = (
      cmd: Parameters<BattleSim['dispatch']>[0],
      expectedError: string,
    ) => {
      const before = cloneJson(sim.state);
      const res = sim.dispatch(cmd);
      expect(res).toEqual({ ok: false, error: expectedError });
      expect(sim.state).toEqual(before);
    };

    // INVALID_HAND_INDEX
    assertRejected({ type: 'playCard', handIndex: 99 }, 'INVALID_HAND_INDEX');
    // UNPLAYABLE (curse)
    assertRejected({ type: 'playCard', handIndex: 6 }, 'UNPLAYABLE');
    // NOT_ENOUGH_ENERGY (arrow_tower costs 2, energy=1)
    assertRejected({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 1, row: 1 } }, 'NOT_ENOUGH_ENERGY');
    // NOT_ENOUGH_SUPPLIES (pay_to_win costs 1 energy + 20 supplies, supplies=5)
    assertRejected({ type: 'playCard', handIndex: 5, target: { kind: 'point', x: 2, y: 5 } }, 'NOT_ENOUGH_SUPPLIES');

    state.energy = 10;
    state.supplies = 100;
    // NO_CHARGE (arc_discharge at 0 charge)
    assertRejected({ type: 'playCard', handIndex: 4 }, 'NO_CHARGE');
    // TILE_NOT_BUILDABLE (path tile (3,5) or rock (3,9) or out of bounds)
    assertRejected({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 3, row: 5 } }, 'TILE_NOT_BUILDABLE');
    assertRejected({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 3, row: 9 } }, 'TILE_NOT_BUILDABLE');
    assertRejected({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 25, row: 1 } }, 'TILE_NOT_BUILDABLE');
    // TILE_NOT_PATH (ground tile (1,1) or spawn (0,5))
    assertRejected({ type: 'playCard', handIndex: 1, target: { kind: 'pathTile', col: 1, row: 1 } }, 'TILE_NOT_PATH');
    assertRejected({ type: 'playCard', handIndex: 1, target: { kind: 'pathTile', col: 0, row: 5 } }, 'TILE_NOT_PATH');
    // INVALID_TARGET (point out of bounds)
    assertRejected({ type: 'playCard', handIndex: 2, target: { kind: 'point', x: 20, y: 5 } }, 'INVALID_TARGET');
    // NO_ENEMY_IN_RANGE (spark_bolt singleTarget with no enemies)
    assertRejected({ type: 'playCard', handIndex: 3, target: { kind: 'point', x: 2, y: 5 } }, 'NO_ENEMY_IN_RANGE');
    // TOWER_NOT_FOUND
    assertRejected({ type: 'playCard', handIndex: 7, target: { kind: 'tower', uid: 999 } }, 'TOWER_NOT_FOUND');

    // Build tower & aura tower, check TILE_OCCUPIED, INVALID_TARGET on aura boost, MAX_LEVEL, BOOST_LIMIT
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 1, row: 1 } }).ok).toBe(true);
    state.deck.hand.unshift('arrow_tower');
    assertRejected({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 1, row: 1 } }, 'TILE_OCCUPIED');

    // Build aura tower ember_beacon (last card in hand)
    const beaconIdx = state.deck.hand.indexOf('ember_beacon');
    expect(sim.dispatch({ type: 'playCard', handIndex: beaconIdx, target: { kind: 'tile', col: 2, row: 1 } }).ok).toBe(true);
    const beaconUid = state.towers[1]!.uid;
    const sharpenIdx = state.deck.hand.indexOf('sharpen');
    assertRejected({ type: 'playCard', handIndex: sharpenIdx, target: { kind: 'tower', uid: beaconUid } }, 'INVALID_TARGET');

    // Level 3 tower rejects field_repair (MAX_LEVEL)
    state.towers[0]!.level = 3;
    const repairIdx = state.deck.hand.indexOf('field_repair');
    assertRejected({ type: 'playCard', handIndex: repairIdx, target: { kind: 'tower', uid: state.towers[0]!.uid } }, 'MAX_LEVEL');
  });

  it('handles charge timing, nextSpellRepeat (no extra +1 charge), consumeChargeDamage, and returnLastSpell', () => {
    const sim = createTestSim([
      'charge_cell',
      'spell_echo',
      'fireball',
      'recall_spell',
      'arc_discharge',
    ]);
    const state = sim.state as BattleState;
    const e1 = addCrawler(sim, 100, 2, 500);
    const e2 = addCrawler(sim, 101, 3, 500);

    // 1. charge_cell: gains 2 charge + 1 spell post-cast = 3 charge
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.charge).toBe(3);

    // 2. spell_echo: sets pendingSpellRepeats=1, +1 charge = 4 (does NOT consume its own repeat!)
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.pendingSpellRepeats).toBe(1);
    expect(state.charge).toBe(4);

    // 3. fireball at 4 charge with repeat=1:
    // Each cast reads charge=4 -> 30 * (1 + 0.04*4) = 34.8 -> round = 35; twice = 70 damage!
    // Post-cast gains +1 charge ONLY ONCE -> charge becomes 5!
    const hpBefore = e1.hp;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e1.pos.x, y: e1.pos.y } }).ok).toBe(true);
    expect(hpBefore - e1.hp).toBe(70);
    expect(state.charge).toBe(5);
    expect(state.pendingSpellRepeats).toBe(0);

    // 4. recall_spell returns fireball (most recent discarded spell) + 1 charge + 1 post-cast = 7
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.deck.hand).toContain('fireball');
    expect(state.charge).toBe(7);

    // 5. arc_discharge (consumeChargeDamage 14/charge, 4 chains):
    // consumes 7 charge -> base 98 * (1 + 0.28) = 125.44 -> 125 on strongest, 0.8x = 100 on hop 2
    // then +1 spell post-cast -> charge = 1
    const arcIdx = state.deck.hand.indexOf('arc_discharge');
    const e2Before = e2.hp;
    expect(sim.dispatch({ type: 'playCard', handIndex: arcIdx }).ok).toBe(true);
    expect(e2Before - e2.hp).toBe(125);
    expect(state.charge).toBe(1);
  });

  it('handles detonateHex, spreadHex, shieldBash, pay_to_win dual cost, and remaining CardEffect kinds', () => {
    const sim = createTestSim([
      'hex_bolt',
      'hex_spread',
      'hex_harvest',
      'hex_detonate',
      'brace_shield',
      'shield_bash',
      'pay_to_win',
      'push_gust',
      'compound_fund',
      'convert_placeholder',
    ]);
    const state = sim.state as BattleState;
    state.deck.hand[9] = 'energy_tap';
    state.energy = 10;
    state.supplies = 100;

    const e1 = addCrawler(sim, 200, 2, 300);
    const e2 = addCrawler(sim, 201, 3, 300);

    // hex_bolt on e1 -> 2 hex
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e1.pos.x, y: e1.pos.y } }).ok).toBe(true);
    expect(e1.hex?.stacks).toBe(2);

    // hex_spread -> spreads 2 to e2, then +1 to both -> both have 3 hex
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e1.pos.x, y: e1.pos.y } }).ok).toBe(true);
    expect(e1.hex?.stacks).toBe(3);
    expect(e2.hex?.stacks).toBe(3);

    // hex_harvest (suppliesFromHex 2/stack): 6 stacks * 2 = +12 supplies
    const supBefore = state.supplies;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.supplies).toBe(supBefore + 12);

    // hex_detonate (detonateHex 9/stack, none element, clears hex after):
    // 3 * 9 = 27 * (1 + 0.04*3) = 30.24 + 3 (hex) = 33.24 -> 33; hex cleared!
    const hp1Before = e1.hp;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(hp1Before - e1.hp).toBe(33);
    expect(e1.hex).toBeNull();
    expect(e2.hex).toBeNull();

    // brace_shield (+6 shield) + shield_bash (4*6 = 24 physical, armor 2)
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.shield).toBe(6);
    const hp2Before = e2.hp;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e2.pos.x, y: e2.pos.y } }).ok).toBe(true);
    expect(e2.hp).toBeLessThan(hp2Before);

    // pay_to_win dual cost (1 energy + 20 supplies)
    state.energy = 10;
    const supBeforePay = state.supplies;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e2.pos.x, y: e2.pos.y } }).ok).toBe(true);
    expect(state.energy).toBe(9);
    expect(state.supplies).toBe(supBeforePay - 20);

    // push_gust pushes enemies back
    const progBefore = e2.progress;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e2.pos.x, y: e2.pos.y } }).ok).toBe(true);
    expect(e2.progress).toBeCloseTo(progBefore - 1.2, 6);

    // compound_fund (gainSuppliesPct 0.4 max 50)
    const supBeforeFund = state.supplies;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.supplies).toBe(supBeforeFund + Math.min(50, Math.floor(supBeforeFund * 0.4)));

    // energy_tap (convertCharge 2 -> 2 energy)
    state.energy = 3;
    state.charge = 5;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.energy).toBe(5);
    expect(state.charge).toBe(4); // 5 - 2 + 1 (spell post-cast)
  });

  it('executes remaining CardEffects: chainDamage, randomHits, chargeScaledDamageAll, damageStatused, costReduce, freeUpgrades, upgradeCostBattleMul, setTowerLevel, structures, tempBuff, timedStrike, battlePower, conditional', () => {
    const sim = createTestSim([
      'arrow_tower',
      'spike_trap',
      'wood_barricade',
      'chain_lightning',
      'ball_lightning',
      'overload_arc',
      'thermal_blast',
      'quick_build',
      'blueprints',
      'workshop',
    ], { coreHp: 20, maxCoreHp: 50 });
    const state = sim.state as BattleState;
    const e1 = addCrawler(sim, 300, 2, 500);
    e1.chill = { pct: 0.5, ticks: 80 };

    // Build tower, trap, barricade
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 1, row: 1 } }).ok).toBe(true);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'pathTile', col: 3, row: 5 } }).ok).toBe(true);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'pathTile', col: 4, row: 5 } }).ok).toBe(true);

    // chain_lightning, ball_lightning, overload_surge, thermal_blast
    state.energy = 10;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: e1.pos.x, y: e1.pos.y } }).ok).toBe(true);
    state.energy = 10;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    state.energy = 10;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    state.energy = 10;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(e1.hp).toBeLessThan(500);

    // quick_build (nextCardCostReduce + drawByType), blueprints (freeUpgrades), discount_order (upgradeCostBattleMul)
    state.energy = 10;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.costReductions.length).toBeGreaterThan(0);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.freeUpgrades).toBe(1);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.powers).toContain('workshop');

    // Second wave of effects: master_upgrade, trap_reset, wall_repair, signal_flare, solar_focus, beam_sweep, last_stand, tactical_shift
    state.deck.hand = [
      'master_upgrade',
      'trap_reset',
      'wall_repair',
      'signal_flare',
      'solar_focus',
      'beam_sweep',
      'last_stand',
      'tactical_shift',
    ];
    state.energy = 10;
    const towerUid = state.towers[0]!.uid;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tower', uid: towerUid } }).ok).toBe(true);
    expect(state.towers[0]!.level).toBe(3);

    state.structures[1]!.hp = 20;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true); // trap_reset (+2)
    expect(state.structures[0]!.charges).toBe(6);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true); // wall_repair
    expect(state.structures[1]!.hp).toBe(sim.gameConfig.structures.get('wood_barricade')!.hp);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'point', x: 5, y: 5 } }).ok).toBe(true); // signal_flare (illuminateArea)
    expect(state.light.transientLights.length).toBeGreaterThan(0);

    state.energy = 10;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true); // solar_focus (focusBeam)
    expect(state.beamFocusTicks).toBeGreaterThan(0);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true); // beam_sweep (sweepBeam)

    // last_stand: coreHp 20 < 25 (50%) -> triggers conditional +8 shield AND tempBuff
    const shieldBefore = state.shield;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.shield).toBe(shieldBefore + 8);
    expect(state.temps.some((t) => t.stat === 'towerDamageMul' && t.ticks === 'wave')).toBe(true);

    // tactical_shift (returnFromDiscard + gainEnergy)
    state.energy = 5;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.energy).toBe(5); // -1 cost + 1 gain
  });
});
