import type { BalanceDef, RunSave, RunSummary } from '../types';

export function computeRunScore(
  run: Readonly<RunSave>,
  result: RunSummary['result'],
  balance: BalanceDef,
): number {
  const s = balance.score;
  const isWin = result === 'won' || result === 'trueEnding';
  const isAct4Win = result === 'trueEnding';

  const base =
    run.stats.floorsClimbed * s.floor +
    run.stats.elitesKilled * s.elite +
    run.stats.bossesKilled.length * s.boss +
    (isWin ? s.win : 0) +
    (isAct4Win ? s.act4Win : 0);

  return Math.floor(base * (1 + s.ascensionBonusPerLevel * run.ascension));
}
