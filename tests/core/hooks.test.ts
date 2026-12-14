import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleSim } from '../../src/core/sim/battleSim';
import { createEnemy } from '../../src/core/sim/enemies';
import type { BattleInit, BattleState } from '../../src/core/types';

describe('battle hooks (relics, powers, triggers, phoenix)', () => {
  const cfg = loadGameConfig();

  it('stacks static modifiers (oil_flask + workshop) and triggers towerBuilt supplies', () => {
    const oilFlask = cfg.relics.get('oil_flask')!;
    const init: BattleInit = {
      seed: 11,
      map: cfg.maps.get('a1_m1')!,
      mirrored: false,
      waves: [{ groups: [{ enemy: 'wisp', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
      nodeType: 'battle',
      act: 1,
      floor: 0,
      coreHp: 50,
      maxCoreHp: 50,
      deck: ['workshop', 'arrow_tower', 'arrow_tower', 'arrow_tower', 'arrow_tower'],
      consumables: [null, null, null],
      hooks: [{ sourceId: 'relic:oil_flask', effects: oilFlask.effects }],
      phoenixAvailable: false,
    };
    const sim = new BattleSim(cfg, init);
    const state = sim.state as BattleState;
    expect(state.supplies).toBe(cfg.balance.battle.startSupplies + 10); // base + 10 oil_flask
    expect(sim.modifiers.upgradeCostMul).toBeCloseTo(0.85, 6);

    const wsIdx = state.deck.hand.indexOf('workshop');
    expect(sim.dispatch({ type: 'playCard', handIndex: wsIdx }).ok).toBe(true);
    expect(sim.modifiers.upgradeCostMul).toBeCloseTo(0.85 * 0.85, 6);

    const arrowIdx = state.deck.hand.indexOf('arrow_tower');
    const supBefore = state.supplies;
    expect(sim.dispatch({ type: 'playCard', handIndex: arrowIdx, target: { kind: 'tile', col: 1, row: 1 } }).ok).toBe(true);
    // workshop triggers towerBuilt -> +5 supplies
    expect(state.supplies).toBe(supBefore + 5);
    // upgrade cost of arrow_tower (25 * 0.85 * 0.85 = 18.0625 -> 18)
    expect(sim.getTowerStats(state.towers[0]!.uid).upgradeCost).toBe(18);
  });

  it('triggers everyN (storm_crown every 3 spells), interval (static_field), and firstTowerBoost (master_wrench)', () => {
    const stormCrown = cfg.relics.get('storm_crown')!;
    const masterWrench = cfg.relics.get('master_wrench')!;
    const init: BattleInit = {
      seed: 22,
      map: cfg.maps.get('a1_m1')!,
      mirrored: false,
      waves: [{ groups: [{ enemy: 'crawler', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
      nodeType: 'battle',
      act: 1,
      floor: 0,
      coreHp: 50,
      maxCoreHp: 50,
      deck: ['arrow_tower', 'arrow_tower', 'charge_cell', 'charge_cell', 'charge_cell'],
      consumables: [null, null, null],
      hooks: [
        { sourceId: 'relic:storm_crown', effects: stormCrown.effects },
        { sourceId: 'relic:master_wrench', effects: masterWrench.effects },
        { sourceId: 'power:static_field', effects: cfg.powers.get('static_field')!.effects },
      ],
      phoenixAvailable: false,
    };
    const sim = new BattleSim(cfg, init);
    const state = sim.state as BattleState;
    state.light.grid.fill(1);
    state.deck.hand = ['arrow_tower', 'arrow_tower', 'charge_cell', 'charge_cell', 'charge_cell'];
    state.deck.drawPile = ['fireball', 'fireball'];
    state.energy = 8;

    // master_wrench battleStart grants 1 freeUpgrade
    expect(state.freeUpgrades).toBe(1);

    // First tower gets +30% damage boost; second tower does not
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 1, row: 1 } }).ok).toBe(true);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0, target: { kind: 'tile', col: 2, row: 1 } }).ok).toBe(true);
    expect(state.towers[0]!.boosts.some((b) => b.effect.kind === 'towerDamageMul' && b.effect.mul === 1.3)).toBe(true);
    expect(state.towers[1]!.boosts).toHaveLength(0);

    // Play 3 spells (charge_cell x3, cost 0): on 3rd spell storm_crown grants +1 energy & draws 1 card
    const energyBefore = state.energy;
    const handBefore = state.deck.hand.length;
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.energy).toBe(energyBefore);
    expect(sim.dispatch({ type: 'playCard', handIndex: 0 }).ok).toBe(true);
    expect(state.energy).toBe(energyBefore);
    const res3 = sim.dispatch({ type: 'playCard', handIndex: 0 });
    expect(res3.ok).toBe(true);
    expect(state.energy).toBe(energyBefore + 1);
    expect(state.deck.hand.length).toBe(handBefore - 3 + 1);

    // static_field power hook is active; advancing 60 ticks in wave triggers 2x10 lightning hits
    expect(state.energy).toBeGreaterThanOrEqual(0);
    expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);

    // Remove towers so only static_field damages the enemy
    state.towers = [];
    const target = createEnemy({
      uid: 500,
      def: cfg.enemies.get('crawler')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 0,
    });
    target.hp = 200;
    target.maxHp = 200;
    state.enemies.push(target);

    let hookFired = false;
    for (let t = 0; t < 60; t++) {
      const evs = sim.step();
      if (evs.some((e) => e.type === 'hookTriggered' && e.sourceId === 'power:static_field')) {
        hookFired = true;
      }
    }
    expect(hookFired).toBe(true);
    expect(target.hp).toBeLessThan(200);
  });

  it('phoenix_feather revives to 50% HP once and clears leaking enemies, then dies on second fatal leak', () => {
    const phoenix = cfg.relics.get('phoenix_feather')!;
    const init: BattleInit = {
      seed: 33,
      map: cfg.maps.get('a1_m1')!,
      mirrored: false,
      waves: [
        {
          groups: [
            { enemy: 'fog_leviathan', count: 1, intervalTicks: 0, delayTicks: 0, spawn: 0 },
            { enemy: 'fog_leviathan', count: 1, intervalTicks: 0, delayTicks: 100, spawn: 0 },
          ],
        },
      ],
      nodeType: 'boss',
      act: 1,
      floor: 10,
      coreHp: 5,
      maxCoreHp: 50,
      deck: ['arrow_tower'],
      consumables: [null, null, null],
      hooks: [{ sourceId: 'relic:phoenix_feather', effects: phoenix.effects }],
      phoenixAvailable: true,
    };
    const sim = new BattleSim(cfg, init);
    expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);

    // Place first boss right at end of path -> leaks and triggers phoenix revive to 25 HP
    sim.step();
    const state = sim.state as BattleState;
    state.enemies[0]!.progress = sim.map.pathLength(0) - 0.001;
    const revEvents = sim.step();
    expect(revEvents.some((e) => e.type === 'phoenixRevive' && e.hp === 25)).toBe(true);
    expect(state.coreHp).toBe(25);
    expect(state.phoenixUsed).toBe(true);
    expect(state.phoenixAvailable).toBe(false);
    expect(state.phase).toBe('wave');

    // Second fatal leak -> no second revive, battle lost
    state.coreHp = 5;
    const b2 = createEnemy({
      uid: 999,
      def: cfg.enemies.get('fog_leviathan')!,
      config: cfg,
      map: sim.map,
      actIndex: 1,
      floor: 10,
      waveIndex: 0,
      pathIndex: 0,
      progress: sim.map.pathLength(0) - 0.001,
    });
    state.enemies.push(b2);
    const loseEvents = sim.step();
    expect(loseEvents.some((e) => e.type === 'battleEnded')).toBe(true);
    expect(state.phase).toBe('lost');
    expect(sim.outcome()?.result).toBe('lost');
    expect(sim.outcome()?.phoenixUsed).toBe(true);
    expect(sim.outcome()?.killedBy).toBe('fog_leviathan');
  });
});
