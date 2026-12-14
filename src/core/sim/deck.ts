import { type GameConfig, resolveCard } from '../config/loadConfig';
import type { Rng } from '../rng';
import type {
  BattleModifiers,
  BattleState,
  CardEffect,
  CardInstance,
  CardType,
  DeckState,
  SimEvent,
} from '../types';
import { emitResourceChanged } from './events';

export function createDeckState(
  cards: readonly CardInstance[],
  rng: Rng,
  shuffle = true,
): DeckState {
  const drawPile = [...cards];
  if (shuffle) {
    rng.shuffle(drawPile);
  }
  return {
    drawPile,
    hand: [],
    discardPile: [],
    exhausted: [],
  };
}

function onCardAddedToHand(
  card: CardInstance,
  state: BattleState,
  config: GameConfig,
  events: SimEvent[],
): void {
  events.push({ type: 'cardDrawn', card });
  const def = resolveCard(config, card);
  if (def.curseEffect === 'loseEnergyOnDraw') {
    const before = state.energy;
    state.energy = Math.max(0, state.energy - 1);
    emitResourceChanged(events, 'energy', state.energy, state.energy - before);
  }
}

export function drawOneCard(
  state: BattleState,
  config: GameConfig,
  modifiers: BattleModifiers,
  rng: Rng,
  events: SimEvent[],
): CardInstance | null {
  if (state.deck.hand.length >= modifiers.maxHand) {
    return null;
  }

  if (state.deck.drawPile.length === 0) {
    if (state.deck.discardPile.length === 0) {
      return null;
    }
    state.deck.drawPile = [...state.deck.discardPile];
    state.deck.discardPile = [];
    rng.shuffle(state.deck.drawPile);
  }

  const card = state.deck.drawPile.shift();
  if (card === undefined) {
    return null;
  }

  state.deck.hand.push(card);
  onCardAddedToHand(card, state, config, events);
  return card;
}

export function drawCards(
  state: BattleState,
  count: number,
  config: GameConfig,
  modifiers: BattleModifiers,
  rng: Rng,
  events: SimEvent[],
): CardInstance[] {
  const drawn: CardInstance[] = [];
  for (let i = 0; i < count; i++) {
    const card = drawOneCard(state, config, modifiers, rng, events);
    if (card === null) break;
    drawn.push(card);
  }
  return drawn;
}

/**
 * Draw the battle's opening hand. When `ensureTower` is enabled and the draw pile
 * contains at least one tower card, guarantees at least 1 tower card appears in
 * the opening hand (eliminating Wave 1 bricked hands deterministically).
 */
export function drawOpeningHand(
  state: BattleState,
  count: number,
  config: GameConfig,
  modifiers: BattleModifiers,
  rng: Rng,
  events: SimEvent[],
  ensureTower = true,
): CardInstance[] {
  const effectiveCount = Math.min(count, modifiers.maxHand - state.deck.hand.length);
  if (ensureTower && effectiveCount > 0 && state.deck.drawPile.length > effectiveCount) {
    const isTowerCard = (inst: CardInstance): boolean => {
      const id = inst.endsWith('+') ? inst.slice(0, -1) : inst;
      return config.cards.get(id)?.type === 'tower';
    };
    const openingSliceHasTower = state.deck.drawPile
      .slice(0, effectiveCount)
      .some(isTowerCard);
    if (!openingSliceHasTower) {
      const towerIdx = state.deck.drawPile.findIndex(
        (inst, idx) => idx >= effectiveCount && isTowerCard(inst),
      );
      if (towerIdx >= 0) {
        const swapSlot = effectiveCount - 1;
        const temp = state.deck.drawPile[swapSlot]!;
        state.deck.drawPile[swapSlot] = state.deck.drawPile[towerIdx]!;
        state.deck.drawPile[towerIdx] = temp;
      }
    }
  }
  return drawCards(state, count, config, modifiers, rng, events);
}

export function drawByType(
  state: BattleState,
  cardType: CardType,
  count: number,
  config: GameConfig,
  modifiers: BattleModifiers,
  rng: Rng,
  events: SimEvent[],
): CardInstance[] {
  const drawn: CardInstance[] = [];
  for (let i = 0; i < count; i++) {
    if (state.deck.hand.length >= modifiers.maxHand) {
      break;
    }

    if (state.deck.drawPile.length === 0 && state.deck.discardPile.length > 0) {
      state.deck.drawPile = [...state.deck.discardPile];
      state.deck.discardPile = [];
      rng.shuffle(state.deck.drawPile);
    }

    const idx = state.deck.drawPile.findIndex(
      (inst) => resolveCard(config, inst).type === cardType,
    );
    if (idx < 0) {
      break;
    }

    const card = state.deck.drawPile.splice(idx, 1)[0]!;
    state.deck.hand.push(card);
    onCardAddedToHand(card, state, config, events);
    drawn.push(card);
  }
  return drawn;
}

function hasReturnFromDiscardOrLastSpell(effects: readonly CardEffect[]): boolean {
  for (const eff of effects) {
    if (eff.kind === 'returnFromDiscard' || eff.kind === 'returnLastSpell') {
      return true;
    }
    if (eff.kind === 'conditional' && hasReturnFromDiscardOrLastSpell(eff.then)) {
      return true;
    }
  }
  return false;
}

function isRecursionReturnCard(config: GameConfig, inst: CardInstance): boolean {
  return hasReturnFromDiscardOrLastSpell(resolveCard(config, inst).effects);
}

export function returnFromDiscard(
  state: BattleState,
  count: number,
  config: GameConfig,
  modifiers: BattleModifiers,
  rng: Rng,
  events: SimEvent[],
): CardInstance[] {
  const returned: CardInstance[] = [];
  for (let i = 0; i < count; i++) {
    if (state.deck.hand.length >= modifiers.maxHand) {
      break;
    }
    const eligibleIndices: number[] = [];
    for (let j = 0; j < state.deck.discardPile.length; j++) {
      if (!isRecursionReturnCard(config, state.deck.discardPile[j]!)) {
        eligibleIndices.push(j);
      }
    }
    if (eligibleIndices.length === 0) {
      break;
    }
    const pickPos = rng.int(0, eligibleIndices.length - 1);
    const idx = eligibleIndices[pickPos]!;
    const card = state.deck.discardPile.splice(idx, 1)[0]!;
    state.deck.hand.push(card);
    onCardAddedToHand(card, state, config, events);
    returned.push(card);
  }
  return returned;
}

export function returnLastSpell(
  state: BattleState,
  config: GameConfig,
  modifiers: BattleModifiers,
  events: SimEvent[],
): CardInstance | null {
  if (state.deck.hand.length >= modifiers.maxHand) {
    return null;
  }
  for (let i = state.deck.discardPile.length - 1; i >= 0; i--) {
    const inst = state.deck.discardPile[i]!;
    const def = resolveCard(config, inst);
    if (def.type === 'spell' && !isRecursionReturnCard(config, inst)) {
      state.deck.discardPile.splice(i, 1);
      state.deck.hand.push(inst);
      onCardAddedToHand(inst, state, config, events);
      return inst;
    }
  }
  return null;
}

export function computeCurseRustPenalty(state: BattleState, config: GameConfig): number {
  let count = 0;
  for (const inst of state.deck.hand) {
    if (resolveCard(config, inst).curseEffect === 'towerDamagePenaltyInHand') {
      count += 1;
    }
  }
  return Math.pow(0.9, count);
}

export function computeCurseGreedPenalty(state: BattleState, config: GameConfig): number {
  let count = 0;
  const zones = [
    state.deck.drawPile,
    state.deck.hand,
    state.deck.discardPile,
    state.deck.exhausted,
  ];
  for (const zone of zones) {
    for (const inst of zone) {
      if (resolveCard(config, inst).curseEffect === 'loseEmbersAtBattleEnd') {
        count += 1;
      }
    }
  }
  return count * 10;
}

const HAND_TYPE_ORDER: Readonly<Record<CardType, number>> = {
  tower: 0,
  boost: 1,
  spell: 2,
  trap: 3,
  barricade: 4,
  curse: 5,
};

export function computeSortedHandOrder(
  hand: readonly CardInstance[],
  config: GameConfig,
): number[] {
  return hand
    .map((card, index) => {
      const def = resolveCard(config, card);
      return {
        index,
        typeRank: HAND_TYPE_ORDER[def.type],
        energy: def.cost,
        supplies: def.supplyCost,
        id: def.id,
        upgraded: def.isUpgraded ? 0 : 1,
      };
    })
    .sort((a, b) => {
      if (a.typeRank !== b.typeRank) return a.typeRank - b.typeRank;
      if (a.energy !== b.energy) return a.energy - b.energy;
      if (a.supplies !== b.supplies) return a.supplies - b.supplies;
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      if (a.upgraded !== b.upgraded) return a.upgraded - b.upgraded;
      return a.index - b.index;
    })
    .map((item) => item.index);
}

export function sortHandInPlace(hand: CardInstance[], config: GameConfig): boolean {
  const order = computeSortedHandOrder(hand, config);
  let changed = false;
  for (let i = 0; i < order.length; i++) {
    if (order[i] !== i) {
      changed = true;
      break;
    }
  }
  if (!changed) return false;
  const snapshot = [...hand];
  for (let i = 0; i < order.length; i++) {
    hand[i] = snapshot[order[i]!]!;
  }
  return true;
}
