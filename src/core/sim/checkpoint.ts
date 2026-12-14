import { DATA_VERSION } from '../constants';
import type { BattleCheckpoint, BattleState, EnemyId } from '../types';

export function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createCheckpoint(
  state: BattleState,
  rngState: number,
  nextUid: number,
  spawnCursor: number,
  enemiesSeen: readonly EnemyId[],
): BattleCheckpoint {
  if (state.phase !== 'build') {
    throw new Error(`toCheckpoint() is only allowed in build phase (current: "${state.phase}")`);
  }
  return {
    state: cloneJson(state),
    rngState: rngState >>> 0,
    nextUid,
    spawnCursor,
    enemiesSeen: [...enemiesSeen],
    dataVersion: DATA_VERSION,
  };
}

export function cloneCheckpointState(cp: BattleCheckpoint): BattleState {
  return cloneJson(cp.state);
}
