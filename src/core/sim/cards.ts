import { type GameConfig, resolveCard } from '../config/loadConfig';
import { dist } from '../math';
import type {
  BattleModifiers,
  BattleState,
  CardDef,
  CardEffect,
  CardTarget,
  CardType,
  CommandErrorCode,
  TargetType,
} from '../types';
import type { BattleMap } from './battleMap';
import { isEnemyTargetable } from './enemies';
import { getTileLight } from './light';

const MAP_COLS = 20;
const MAP_ROWS = 12;

export function countBoostCardApps(tower: BattleState['towers'][number]): number {
  let count = 0;
  for (const b of tower.boosts) {
    // setTowerLevel (master_upgrade spell) and firstTowerBoost relic do not consume boost card slots
    if (b.effect.kind === 'setTowerLevel' || b.cardId === 'firstTowerBoost') {
      continue;
    }
    count += 1;
  }
  return count;
}

export function computeEffectiveCardCost(
  def: CardDef,
  state: BattleState,
  modifiers: BattleModifiers,
): { energy: number; supplies: number } {
  let energy = def.cost;
  if (def.type === 'spell') {
    energy += modifiers.spellCostDelta;
  } else if (def.type === 'tower') {
    energy += modifiers.towerCostDelta;
    if (state.towerCardsThisWave === 0) {
      energy -= modifiers.firstTowerCardDiscountPerWave;
    }
  }

  // CR-03: Emergency mid-wave deployment of towers/traps/barricades costs +1 energy
  if (
    state.phase === 'wave' &&
    (def.type === 'tower' || def.type === 'trap' || def.type === 'barricade')
  ) {
    energy += modifiers.waveDeployCostAdd;
  }

  for (const red of state.costReductions) {
    if (red.cardType === def.type && red.count > 0) {
      energy -= red.amount;
    }
  }

  return {
    energy: Math.max(0, energy),
    supplies: def.supplyCost,
  };
}

export function consumeCostReductionsForType(state: BattleState, cardType: CardType): void {
  for (let i = state.costReductions.length - 1; i >= 0; i--) {
    const red = state.costReductions[i]!;
    if (red.cardType === cardType && red.count > 0) {
      red.count -= 1;
      if (red.count <= 0) {
        state.costReductions.splice(i, 1);
      }
    }
  }
}

export function validateTargetForEffects(
  targetType: TargetType,
  cardType: CardType | 'consumable',
  effects: readonly CardEffect[],
  target: CardTarget | undefined,
  state: BattleState,
  map: BattleMap,
  config: GameConfig,
  modifiers?: BattleModifiers,
): CommandErrorCode | null {
  switch (targetType) {
    case 'none':
      return null;

    case 'tile': {
      if (target?.kind !== 'tile') return 'INVALID_TARGET';
      if (!map.isBuildable(target)) return 'TILE_NOT_BUILDABLE';
      if (state.towers.some((t) => t.tile.col === target.col && t.tile.row === target.row)) {
        return 'TILE_OCCUPIED';
      }
      if (getTileLight(state, target.col, target.row) < 1) {
        return 'TILE_DARK';
      }
      return null;
    }

    case 'pathTile': {
      if (target?.kind !== 'pathTile') return 'INVALID_TARGET';
      if (!map.isPlaceablePath(target)) return 'TILE_NOT_PATH';
      if (state.structures.some((s) => s.tile.col === target.col && s.tile.row === target.row)) {
        return 'TILE_OCCUPIED';
      }
      return null;
    }

    case 'point': {
      if (target?.kind !== 'point') return 'INVALID_TARGET';
      if (
        !Number.isFinite(target.x) ||
        !Number.isFinite(target.y) ||
        target.x < 0 ||
        target.x >= MAP_COLS ||
        target.y < 0 ||
        target.y >= MAP_ROWS
      ) {
        return 'INVALID_TARGET';
      }
      for (const eff of effects) {
        if (eff.kind === 'singleTarget' || eff.kind === 'chainDamage') {
          const hasEnemy = state.enemies.some(
            (e) => isEnemyTargetable(e) && dist(target, e.pos) <= eff.searchRadius,
          );
          if (!hasEnemy) {
            return 'NO_ENEMY_IN_RANGE';
          }
        }
      }
      return null;
    }

    case 'tower': {
      if (target?.kind !== 'tower') return 'INVALID_TARGET';
      const tower = state.towers.find((t) => t.uid === target.uid);
      if (!tower) return 'TOWER_NOT_FOUND';
      const tDef = config.towers.get(tower.defId);
      if (!tDef) return 'TOWER_NOT_FOUND';

      if (cardType === 'boost') {
        if (tDef.attack === 'aura') return 'INVALID_TARGET';
        if (!modifiers?.unlimitedBoosts && countBoostCardApps(tower) >= config.balance.battle.boostLimit) {
          return 'BOOST_LIMIT';
        }
      }

      const requiresNotMaxLevel = effects.some(
        (e) => e.kind === 'upgradeTower' || e.kind === 'setTowerLevel',
      );
      if (requiresNotMaxLevel && tower.level >= 3) {
        return 'MAX_LEVEL';
      }

      return null;
    }
  }
}

export function validateCardPlay(
  handIndex: number,
  target: CardTarget | undefined,
  state: BattleState,
  map: BattleMap,
  config: GameConfig,
  modifiers: BattleModifiers,
): CommandErrorCode | null {
  if (state.phase !== 'build' && state.phase !== 'wave') {
    return 'WRONG_PHASE';
  }
  if (!Number.isInteger(handIndex) || handIndex < 0 || handIndex >= state.deck.hand.length) {
    return 'INVALID_HAND_INDEX';
  }

  const inst = state.deck.hand[handIndex]!;
  const def = resolveCard(config, inst);
  if (def.unplayable || def.type === 'curse') {
    return 'UNPLAYABLE';
  }

  const cost = computeEffectiveCardCost(def, state, modifiers);
  if (state.energy < cost.energy) {
    return 'NOT_ENOUGH_ENERGY';
  }
  if (state.supplies < cost.supplies) {
    return 'NOT_ENOUGH_SUPPLIES';
  }

  for (const eff of def.effects) {
    if (eff.kind === 'consumeChargeDamage' && state.charge <= 0) {
      return 'NO_CHARGE';
    }
    if (eff.kind === 'convertCharge' && state.charge < eff.chargeCost) {
      return 'NO_CHARGE';
    }
  }

  return validateTargetForEffects(
    def.target,
    def.type,
    def.effects,
    target,
    state,
    map,
    config,
    modifiers,
  );
}
