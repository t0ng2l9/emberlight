import { type GameConfig, resolveCard } from '../config/loadConfig';
import type { PendingNode, RunSave } from '../types';
import type { RunModifiers } from './runHooks';

export type RestPending = Extract<PendingNode, { kind: 'rest' }>;

export function performRestAction(
  run: RunSave,
  pending: RestPending,
  choice: 'heal' | { forge: number[] },
  config: GameConfig,
  runMods: RunModifiers,
): { ok: boolean; error?: 'DONE' | 'HEAL_DISABLED' | 'INVALID' } {
  if (pending.done) {
    return { ok: false, error: 'DONE' };
  }

  if (choice === 'heal') {
    if (runMods.restHealDisabled) {
      return { ok: false, error: 'HEAL_DISABLED' };
    }
    const pct = Math.max(0, config.balance.run.restHealPct + runMods.restHealAdd);
    const healAmt = Math.round(run.maxHp * pct);
    run.hp = Math.min(run.maxHp, run.hp + healAmt);
    run.stats.restsUsed += 1;
    pending.done = true;
    return { ok: true };
  }

  const indices = choice.forge;
  if (indices.length === 0 || indices.length > runMods.forgeCount) {
    return { ok: false, error: 'INVALID' };
  }
  const seen = new Set<number>();
  for (const idx of indices) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= run.deck.length || seen.has(idx)) {
      return { ok: false, error: 'INVALID' };
    }
    seen.add(idx);
    const inst = run.deck[idx]!;
    if (inst.endsWith('+')) {
      return { ok: false, error: 'INVALID' };
    }
    const def = resolveCard(config, inst);
    if (def.unplayable || def.type === 'curse') {
      return { ok: false, error: 'INVALID' };
    }
  }

  for (const idx of indices) {
    run.deck[idx] = `${run.deck[idx]!}+`;
  }
  pending.done = true;
  return { ok: true };
}
