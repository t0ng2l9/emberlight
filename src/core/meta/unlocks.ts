import type { GameConfig } from '../config/loadConfig';
import type {
  BalanceDef,
  CardId,
  ConsumableId,
  EventId,
  KeeperId,
  ProfileV2,
  RelicId,
  RunSave,
  UnlockRule,
  UnlockToken,
} from '../types';

export function masteryLevelFromXp(xp: number, b: BalanceDef): number {
  const thresholds = b.progression.masteryThresholds;
  let level = 1;
  for (let i = 0; i < thresholds.length; i++) {
    if (xp >= thresholds[i]!) {
      level = i + 1;
    }
  }
  return level;
}

export function isUnlocked(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  rule: UnlockRule,
  token: UnlockToken,
  keeper?: KeeperId,
): boolean {
  if (rule.type === 'default') {
    return true;
  }
  if (rule.type === 'account') {
    return profile.unlocks.includes(token) || profile.account.level >= rule.level;
  }
  if (rule.type === 'bossClear') {
    if (profile.unlocks.includes(token)) return true;
    // Also unlocked if player has ever reached act > rule.act or cleared an Act Boss in achievements/history
    if (rule.act === 1 && (profile.achievements['reach_act2'] !== undefined || profile.totals.wins > 0)) {
      return true;
    }
    return profile.history.some((h) => h.act > rule.act || h.result === 'won' || h.result === 'trueEnding');
  }
  if (!keeper) {
    return false;
  }
  const xp = profile.keepers[keeper]?.masteryXp ?? 0;
  return masteryLevelFromXp(xp, config.balance) >= rule.level;
}

export function isModeUnlocked(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  mode: 'daily' | 'custom',
): boolean {
  const token: UnlockToken = mode === 'daily' ? 'mode:daily' : 'mode:custom';
  if (profile.unlocks.includes(token)) {
    return true;
  }
  const entry = config.unlocks.find((u) => u.tokens.includes(token));
  return entry ? profile.account.level >= entry.level : false;
}

export function cardPoolFor(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  keeper: KeeperId,
  mode: RunSave['mode'],
): CardId[] {
  const result: CardId[] = [];
  for (const card of config.cards.values()) {
    if (card.rarity === 'starter' || card.rarity === 'curse') continue;
    if (card.pool !== 'neutral' && card.pool !== keeper) continue;
    if (
      mode === 'daily' ||
      isUnlocked(profile, config, card.unlock, `card:${card.id}`, keeper)
    ) {
      result.push(card.id);
    }
  }
  return result;
}

export function relicPoolFor(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  keeper: KeeperId,
  mode: RunSave['mode'],
): RelicId[] {
  const result: RelicId[] = [];
  for (const relic of config.relics.values()) {
    if (relic.rarity === 'starter') continue;
    if (relic.pool !== 'neutral' && relic.pool !== keeper) continue;
    if (
      mode === 'daily' ||
      isUnlocked(profile, config, relic.unlock, `relic:${relic.id}`, keeper)
    ) {
      result.push(relic.id);
    }
  }
  return result;
}

export function consumablePoolFor(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  mode: RunSave['mode'],
): ConsumableId[] {
  const result: ConsumableId[] = [];
  for (const cons of config.consumables.values()) {
    if (
      mode === 'daily' ||
      isUnlocked(profile, config, cons.unlock, `consumable:${cons.id}`)
    ) {
      result.push(cons.id);
    }
  }
  return result;
}

export function eventPoolFor(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  act: number,
  mode: RunSave['mode'],
): EventId[] {
  const actDef = config.acts.find((a) => a.index === act);
  if (!actDef) return [];
  const result: EventId[] = [];
  for (const evId of actDef.events) {
    const ev = config.events.get(evId);
    if (!ev) continue;
    if (
      mode === 'daily' ||
      isUnlocked(profile, config, ev.unlock, `event:${ev.id}`)
    ) {
      result.push(ev.id);
    }
  }
  return result;
}
