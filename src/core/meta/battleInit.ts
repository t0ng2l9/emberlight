import type { GameConfig } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { cloneJson } from '../sim/checkpoint';
import type { BattleInit } from '../types';

export function buildPrologueBattleInit(
  config: GameConfig,
  battleIndex: number,
  seedOffset = 0,
): BattleInit {
  const battle = config.prologue.battles[battleIndex];
  if (!battle) {
    throw new RangeError(`Invalid prologue battle index ${battleIndex}`);
  }
  const map = config.maps.get(battle.map);
  if (!map) {
    throw new Error(`Unknown prologue map "${battle.map}"`);
  }

  return {
    seed: hashSeed('prologue', battleIndex, seedOffset),
    map,
    mirrored: false,
    waves: cloneJson(battle.waves),
    nodeType: 'prologue',
    act: 1,
    floor: battleIndex,
    coreHp: battle.coreHp,
    maxCoreHp: battle.coreHp,
    deck: [...battle.deck],
    consumables: Array.from({ length: config.balance.battle.maxConsumables }, () => null),
    hooks: [
      {
        sourceId: 'prologue_kit',
        effects: [{ kind: 'startSupplies', value: 25 }],
      },
    ],
    phoenixAvailable: false,
  };
}
