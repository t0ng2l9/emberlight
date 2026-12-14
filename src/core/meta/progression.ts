import type { GameConfig } from '../config/loadConfig';
import { cloneJson } from '../sim/checkpoint';
import type { BalanceDef, ProfileV2, RunSummary, UnlockToken } from '../types';
import { checkAchievements } from './achievements';
import { recordCodexFromSummary } from './codex';
import { ensureKeeperStats } from './profile';
import { cardPoolFor, isUnlocked, masteryLevelFromXp, relicPoolFor } from './unlocks';

export { cardPoolFor, checkAchievements, isUnlocked, masteryLevelFromXp, relicPoolFor };

export function accountLevelFromXp(
  xp: number,
  b: BalanceDef,
): { level: number; intoLevel: number; needed: number } {
  const prog = b.progression;
  let remaining = Math.max(0, Math.floor(xp));
  let level = 1;

  while (level < prog.accountMaxLevel) {
    const needed = prog.accountXpBase + prog.accountXpStep * (level - 1);
    if (remaining < needed) {
      return { level, intoLevel: remaining, needed };
    }
    remaining -= needed;
    level += 1;
  }

  return { level: prog.accountMaxLevel, intoLevel: 0, needed: 0 };
}

export function grantAccountXp(
  profile: ProfileV2,
  config: GameConfig,
  xpDelta: number,
): { levelUps: number[]; newUnlocks: UnlockToken[] } {
  const prevLevel = profile.account.level;
  profile.account.xp = Math.max(0, profile.account.xp + Math.max(0, Math.floor(xpDelta)));
  const computed = accountLevelFromXp(profile.account.xp, config.balance);
  profile.account.level = computed.level;

  const levelUps: number[] = [];
  for (let l = prevLevel + 1; l <= computed.level; l++) {
    levelUps.push(l);
  }

  const newUnlocks: UnlockToken[] = [];
  for (const entry of config.unlocks) {
    if (entry.level <= computed.level) {
      for (const token of entry.tokens) {
        if (!profile.unlocks.includes(token)) {
          profile.unlocks.push(token);
          newUnlocks.push(token);
        }
      }
    }
  }

  return { levelUps, newUnlocks };
}

function dateKeyFromTimestamp(now: number): string {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function applyRunEnd(
  profile: ProfileV2,
  config: GameConfig,
  summary: RunSummary,
  now: number,
  dailyDateKey?: string,
): {
  profile: ProfileV2;
  xpGained: number;
  levelUps: number[];
  newUnlocks: UnlockToken[];
  newAchievements: string[];
  masteryUps: number[];
} {
  const next = cloneJson(profile);
  next.run = null;
  next.updatedAt = now;

  if (summary.mode === 'custom') {
    return {
      profile: next,
      xpGained: 0,
      levelUps: [],
      newUnlocks: [],
      newAchievements: [],
      masteryUps: [],
    };
  }

  const isWin = summary.result === 'won' || summary.result === 'trueEnding';
  const xpGained = Math.max(0, Math.floor(summary.score));

  // 1. Account XP & level unlocks
  const { levelUps, newUnlocks } = grantAccountXp(next, config, xpGained);

  // CR-05: Unlock bossClear keepers (e.g. stormcaller after clearing Act 1 Boss)
  for (const keeper of config.keepers.values()) {
    if (keeper.unlock.type === 'bossClear') {
      const cleared = summary.act > keeper.unlock.act || isWin;
      const tok: UnlockToken = `keeper:${keeper.id}`;
      if (cleared && !next.unlocks.includes(tok)) {
        next.unlocks.push(tok);
        newUnlocks.push(tok);
      }
    }
  }

  // 2. Keeper mastery & ascension unlock
  const ks = ensureKeeperStats(next, summary.keeper);
  const prevMastery = masteryLevelFromXp(ks.masteryXp, config.balance);
  ks.masteryXp += xpGained;
  ks.runs += 1;
  if (isWin) {
    ks.wins += 1;
  }
  if (summary.score > ks.bestScore) {
    ks.bestScore = summary.score;
  }
  if (summary.mode === 'standard' && isWin && summary.ascension >= ks.maxAscension) {
    ks.maxAscension = Math.min(20, summary.ascension + 1);
  }
  const newMastery = masteryLevelFromXp(ks.masteryXp, config.balance);
  const masteryUps: number[] = [];
  for (let m = prevMastery + 1; m <= newMastery; m++) {
    masteryUps.push(m);
  }

  // 3. Totals
  next.totals.runs += 1;
  if (isWin) {
    next.totals.wins += 1;
  }
  next.totals.kills += summary.stats.kills;
  next.totals.playTimeSec += Math.round(
    (summary.stats.playTicks * config.balance.tickMs) / 1000,
  );

  // 4. Daily tracking
  if (summary.mode === 'daily') {
    next.totals.dailyCompleted += 1;
    const key = dailyDateKey ?? dateKeyFromTimestamp(now);
    next.daily[key] = Math.max(next.daily[key] ?? 0, summary.score);
  }

  // 5. Act 4 unlock (all 4 keepers >= 1 win in standard mode) & true ending flag
  if (summary.mode === 'standard' && isWin) {
    const allWon = Array.from(config.keepers.keys()).every(
      (kId) => (next.keepers[kId]?.wins ?? 0) >= 1,
    );
    if (allWon) {
      next.act4Unlocked = true;
    }
  }
  if (summary.result === 'trueEnding') {
    next.trueEndingSeen = true;
  }

  // 6. Codex & history
  recordCodexFromSummary(next, summary);
  next.history.unshift(cloneJson(summary));
  if (next.history.length > config.balance.progression.historyLimit) {
    next.history.length = config.balance.progression.historyLimit;
  }

  // 7. Achievements
  const newAchievements = checkAchievements(next, config, { summary });
  for (const achId of newAchievements) {
    next.achievements[achId] = now;
  }

  return {
    profile: next,
    xpGained,
    levelUps,
    newUnlocks,
    newAchievements,
    masteryUps,
  };
}
