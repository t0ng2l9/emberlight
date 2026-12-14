import type { GameConfig } from '../config/loadConfig';
import { clamp } from '../math';
import { accountLevelFromXp } from '../meta/progression';
import { cloneJson } from '../sim/checkpoint';
import type { ProfileV2, RunSave, UnlockToken } from '../types';
import { createDefaultProfile } from './defaults';
import { runSaveSchema } from './saveSchema';

function sanitizeRun(rawRun: unknown, config: GameConfig): RunSave | null {
  if (rawRun === null || rawRun === undefined) {
    return null;
  }
  const parsed = runSaveSchema.safeParse(rawRun);
  if (!parsed.success) {
    return null;
  }
  const run = cloneJson(rawRun) as RunSave;
  if (!config.keepers.has(run.keeper)) {
    return null;
  }
  if (run.maxHp <= 0 || run.hp < 0 || run.hp > run.maxHp) {
    return null;
  }
  // Verify deck cards exist
  for (const inst of run.deck) {
    const base = inst.endsWith('+') ? inst.slice(0, -1) : inst;
    if (!config.cards.has(base)) {
      return null;
    }
  }
  // Verify relics exist
  for (const r of run.relics) {
    if (!config.relics.has(r.id)) {
      return null;
    }
  }
  // Verify pending node kind if present
  if (run.pending !== null) {
    const validKinds = new Set([
      'battle',
      'reward',
      'shop',
      'event',
      'rest',
      'treasure',
      'act4Choice',
    ]);
    if (!validKinds.has(run.pending.kind)) {
      return null;
    }
  }
  return run;
}

export function sanitizeProfile(
  rawProfile: ProfileV2,
  config: GameConfig,
  now: number,
): ProfileV2 {
  const def = createDefaultProfile(config, now);
  const p = cloneJson(rawProfile);

  // Clamp settings
  p.settings.masterVolume = clamp(p.settings.masterVolume, 0, 1);
  p.settings.musicVolume = clamp(p.settings.musicVolume, 0, 1);
  p.settings.sfxVolume = clamp(p.settings.sfxVolume, 0, 1);
  p.settings.defaultSpeed =
    p.settings.defaultSpeed === 0.5 || p.settings.defaultSpeed === 2 ? p.settings.defaultSpeed : 1;

  // Clamp account xp & recompute level
  p.account.xp = Math.max(0, Math.floor(Number.isFinite(p.account.xp) ? p.account.xp : 0));
  p.account.level = accountLevelFromXp(p.account.xp, config.balance).level;

  // Ensure all 4 keepers present, remove unknown keepers, clamp stats
  const cleanKeepers: ProfileV2['keepers'] = {};
  for (const kId of config.keepers.keys()) {
    const src = p.keepers[kId];
    cleanKeepers[kId] = src
      ? {
          masteryXp: Math.max(0, Math.floor(src.masteryXp)),
          maxAscension: clamp(Math.floor(src.maxAscension), 0, 20),
          wins: Math.max(0, Math.floor(src.wins)),
          runs: Math.max(0, Math.floor(src.runs)),
          bestScore: Math.max(0, Math.floor(src.bestScore)),
        }
      : def.keepers[kId]!;
  }
  p.keepers = cleanKeepers;

  // Filter unlocks to valid tokens
  const validTokens = new Set<string>();
  for (const u of config.unlocks) {
    for (const t of u.tokens) validTokens.add(t);
  }
  p.unlocks = Array.from(new Set(p.unlocks.filter((t) => validTokens.has(t)))) as UnlockToken[];

  // Filter codex unknown IDs
  p.codex.cardsSeen = Array.from(new Set(p.codex.cardsSeen.filter((id) => config.cards.has(id))));
  p.codex.cardsOwned = Array.from(new Set(p.codex.cardsOwned.filter((id) => config.cards.has(id))));
  p.codex.relicsSeen = Array.from(
    new Set(p.codex.relicsSeen.filter((id) => config.relics.has(id))),
  );
  p.codex.relicsOwned = Array.from(
    new Set(p.codex.relicsOwned.filter((id) => config.relics.has(id))),
  );
  p.codex.enemies = Array.from(new Set(p.codex.enemies.filter((id) => config.enemies.has(id))));
  p.codex.events = Array.from(new Set(p.codex.events.filter((id) => config.events.has(id))));
  p.codex.consumables = Array.from(
    new Set(p.codex.consumables.filter((id) => config.consumables.has(id))),
  );

  // Filter achievements unknown IDs
  const validAchIds = new Set(config.achievements.map((a) => a.id));
  const cleanAch: Record<string, number> = {};
  for (const [id, ts] of Object.entries(p.achievements)) {
    if (validAchIds.has(id) && Number.isFinite(ts)) {
      cleanAch[id] = ts;
    }
  }
  p.achievements = cleanAch;

  // Trim history
  if (p.history.length > config.balance.progression.historyLimit) {
    p.history.length = config.balance.progression.historyLimit;
  }

  // Clamp totals
  p.totals = {
    runs: Math.max(0, Math.floor(p.totals.runs)),
    wins: Math.max(0, Math.floor(p.totals.wins)),
    kills: Math.max(0, Math.floor(p.totals.kills)),
    playTimeSec: Math.max(0, Math.floor(p.totals.playTimeSec)),
    dailyCompleted: Math.max(0, Math.floor(p.totals.dailyCompleted)),
  };

  // Validate run — if corrupted, null out run while preserving account progress
  p.run = sanitizeRun(p.run, config);

  return p;
}
