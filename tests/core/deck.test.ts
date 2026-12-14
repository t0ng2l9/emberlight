import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { Rng } from '../../src/core/rng';
import { BattleSim } from '../../src/core/sim/battleSim';
import {
  computeCurseGreedPenalty,
  computeCurseRustPenalty,
  drawByType,
  drawCards,
  returnFromDiscard,
  returnLastSpell,
} from '../../src/core/sim/deck';
import type { BattleInit, BattleState, SimEvent } from '../../src/core/types';

function makeSim(deck: string[], seed = 10): BattleSim {
  const cfg = loadGameConfig();
  const init: BattleInit = {
    seed,
    map: cfg.maps.get('a1_m1')!,
    mirrored: false,
    waves: [{ groups: [{ enemy: 'wisp', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
    nodeType: 'battle',
    act: 1,
    floor: 0,
    coreHp: 50,
    maxCoreHp: 50,
    deck,
    consumables: [null, null, null],
    hooks: [],
    phoenixAvailable: false,
  };
  return new BattleSim(cfg, init);
}

describe('deck & curses', () => {
  const cfg = loadGameConfig();

  it('draws, reshuffles discard when empty, respects maxHand, and deducts 1 energy on curse_fog_rot draw', () => {
    const sim = makeSim(['fireball', 'fireball', 'fireball', 'fireball', 'fireball']);
    const state = sim.state as BattleState;
    const events: SimEvent[] = [];
    const rng = new Rng(1);

    // Put curse_fog_rot in discardPile with empty drawPile
    state.deck.drawPile = [];
    state.deck.discardPile = ['curse_fog_rot'];
    state.energy = 3;

    const drawn = drawCards(state, 1, cfg, sim.modifiers, rng, events);
    expect(drawn).toEqual(['curse_fog_rot']);
    expect(state.energy).toBe(2);
    expect(state.deck.discardPile).toEqual([]);

    // Floor energy at 0 when drawing another curse_fog_rot at 0 energy
    state.energy = 0;
    state.deck.drawPile = ['curse_fog_rot'];
    drawCards(state, 1, cfg, sim.modifiers, rng, events);
    expect(state.energy).toBe(0);

    // Fill hand up to maxHand (8) and verify extra draw is ignored
    state.deck.drawPile = ['fireball', 'fireball', 'fireball'];
    drawCards(state, 5, cfg, sim.modifiers, rng, events);
    expect(state.deck.hand.length).toBe(8);
  });

  it('supports drawByType, returnFromDiscard, and returnLastSpell', () => {
    const sim = makeSim(['fireball']);
    const state = sim.state as BattleState;
    const events: SimEvent[] = [];
    const rng = new Rng(2);

    state.deck.hand = [];
    state.deck.drawPile = ['fireball', 'arrow_tower', 'spike_trap', 'cannon_tower'];
    const towers = drawByType(state, 'tower', 2, cfg, sim.modifiers, rng, events);
    expect(towers).toEqual(['arrow_tower', 'cannon_tower']);
    expect(state.deck.drawPile).toEqual(['fireball', 'spike_trap']);

    state.deck.discardPile = ['arrow_tower', 'fireball', 'sharpen', 'gold_rush', 'wood_barricade'];
    const lastSpell = returnLastSpell(state, cfg, sim.modifiers, events);
    expect(lastSpell).toBe('gold_rush');

    const ret = returnFromDiscard(state, 2, cfg, sim.modifiers, rng, events);
    expect(ret).toHaveLength(2);
    expect(state.deck.discardPile).toHaveLength(2);
  });

  it('computes curse_rust multiplicative hand penalty and curse_greed battle-end penalty across all zones', () => {
    const sim = makeSim(['fireball']);
    const state = sim.state as BattleState;
    state.deck.hand = ['curse_rust', 'curse_rust', 'fireball'];
    expect(computeCurseRustPenalty(state, cfg)).toBeCloseTo(0.81, 8);

    state.deck.drawPile = ['curse_greed'];
    state.deck.hand = ['curse_greed'];
    state.deck.discardPile = ['curse_greed'];
    state.deck.exhausted = ['curse_greed'];
    expect(computeCurseGreedPenalty(state, cfg)).toBe(40);
  });
});
