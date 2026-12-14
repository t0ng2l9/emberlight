import type { GameConfig } from '../config/loadConfig';
import type {
  BattleState,
  CardTarget,
  CommandErrorCode,
  ConsumableDef,
} from '../types';
import type { BattleMap } from './battleMap';
import { validateTargetForEffects } from './cards';

export function validateConsumableUse(
  slot: number,
  target: CardTarget | undefined,
  state: BattleState,
  map: BattleMap,
  config: GameConfig,
): { error: CommandErrorCode } | { error: null; def: ConsumableDef } {
  if (state.phase !== 'build' && state.phase !== 'wave') {
    return { error: 'WRONG_PHASE' };
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= state.consumables.length) {
    return { error: 'INVALID_SLOT' };
  }
  const consId = state.consumables[slot];
  if (!consId) {
    return { error: 'INVALID_SLOT' };
  }
  const def = config.consumables.get(consId);
  if (!def) {
    return { error: 'INVALID_SLOT' };
  }

  const targetErr = validateTargetForEffects(
    def.target,
    'consumable',
    def.effects,
    target,
    state,
    map,
    config,
  );
  if (targetErr !== null) {
    return { error: targetErr };
  }

  return { error: null, def };
}
