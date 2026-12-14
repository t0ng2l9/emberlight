import type { GameConfig } from '../config/loadConfig';
import type { Rng } from '../rng';
import type {
  CardDef,
  ConsumableDef,
  EventDef,
  KeeperId,
  ProfileV2,
  RelicDef,
  RelicId,
  RelicRarity,
  RunSave,
  RunStats,
  UnlockRule,
  UnlockToken,
} from '../types';
import type { RunModifiers } from './runHooks';

export function createEmptyRunStats(): RunStats {
  return {
    floorsClimbed: 0,
    elitesKilled: 0,
    bossesKilled: [],
    battles: 0,
    kills: 0,
    restsUsed: 0,
    cardsAdded: 0,
    maxHit: 0,
    maxCharge: 0,
    maxHex: 0,
    barricadeDamage: 0,
    maxSuppliesInBattle: 0,
    maxKillsInBattle: 0,
    towerCardsPlayed: 0,
    playTicks: 0,
    tookDamage: false,
  };
}

function getMasteryLevel(xp: number, thresholds: readonly number[]): number {
  let level = 1;
  for (let i = 0; i < thresholds.length; i++) {
    if (xp >= thresholds[i]!) {
      level = i + 1;
    }
  }
  return level;
}

export function isContentUnlocked(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  rule: UnlockRule,
  token: UnlockToken,
  keeper: KeeperId,
  mode: RunSave['mode'],
  allUnlocked = false,
): boolean {
  if (mode === 'daily' || allUnlocked) {
    return true;
  }
  if (rule.type === 'default') {
    return true;
  }
  if (rule.type === 'account') {
    return profile.unlocks.includes(token) || profile.account.level >= rule.level;
  }
  if (rule.type === 'bossClear') {
    return (
      profile.unlocks.includes(token) ||
      (rule.act === 1 && (profile.achievements['reach_act2'] !== undefined || profile.totals.wins > 0)) ||
      profile.history.some((h) => h.act > rule.act || h.result === 'won' || h.result === 'trueEnding')
    );
  }
  const xp = profile.keepers[keeper]?.masteryXp ?? 0;
  return getMasteryLevel(xp, config.balance.progression.masteryThresholds) >= rule.level;
}

export function getUnlockedRewardCardPool(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  keeper: KeeperId,
  mode: RunSave['mode'],
  allUnlocked = false,
): CardDef[] {
  const pool: CardDef[] = [];
  for (const card of config.cards.values()) {
    if (card.rarity === 'starter' || card.rarity === 'curse') continue;
    if (card.pool !== 'neutral' && card.pool !== keeper) continue;
    if (
      isContentUnlocked(profile, config, card.unlock, `card:${card.id}`, keeper, mode, allUnlocked)
    ) {
      pool.push(card);
    }
  }
  return pool;
}

export function getUnlockedAvailableRelics(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  keeper: KeeperId,
  mode: RunSave['mode'],
  ownedRelics: ReadonlySet<RelicId>,
  allUnlocked = false,
): RelicDef[] {
  const pool: RelicDef[] = [];
  for (const relic of config.relics.values()) {
    if (relic.rarity === 'starter') continue;
    if (ownedRelics.has(relic.id)) continue;
    if (relic.pool !== 'neutral' && relic.pool !== keeper) continue;
    if (
      isContentUnlocked(
        profile,
        config,
        relic.unlock,
        `relic:${relic.id}`,
        keeper,
        mode,
        allUnlocked,
      )
    ) {
      pool.push(relic);
    }
  }
  return pool;
}

export function getUnlockedConsumables(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  keeper: KeeperId,
  mode: RunSave['mode'],
  allUnlocked = false,
): ConsumableDef[] {
  const pool: ConsumableDef[] = [];
  for (const cons of config.consumables.values()) {
    if (
      isContentUnlocked(
        profile,
        config,
        cons.unlock,
        `consumable:${cons.id}`,
        keeper,
        mode,
        allUnlocked,
      )
    ) {
      pool.push(cons);
    }
  }
  return pool;
}

export function getUnlockedEventsForAct(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
  act: number,
  seenEvents: readonly string[],
  keeper: KeeperId,
  mode: RunSave['mode'],
  allUnlocked = false,
): EventDef[] {
  const actDef = config.acts.find((a) => a.index === act);
  if (!actDef) return [];
  const seen = new Set(seenEvents);
  const out: EventDef[] = [];
  for (const evId of actDef.events) {
    if (seen.has(evId)) continue;
    const ev = config.events.get(evId);
    if (!ev) continue;
    if (
      isContentUnlocked(profile, config, ev.unlock, `event:${ev.id}`, keeper, mode, allUnlocked)
    ) {
      out.push(ev);
    }
  }
  return out;
}

const RARITY_FALLBACK_ORDER: Record<RelicRarity, readonly RelicRarity[]> = {
  starter: ['common', 'uncommon', 'rare'],
  common: ['common', 'uncommon', 'rare', 'shop'],
  uncommon: ['uncommon', 'common', 'rare', 'shop'],
  rare: ['rare', 'uncommon', 'common', 'shop'],
  shop: ['shop', 'uncommon', 'common', 'rare'],
  boss: ['boss', 'rare', 'uncommon', 'common'],
  forbidden: ['forbidden', 'rare', 'uncommon', 'common'],
};

export function pickRelicByRarityWithFallback(
  targetRarity: RelicRarity,
  available: readonly RelicDef[],
  exclude: ReadonlySet<RelicId>,
  rng: Rng,
): RelicDef | null {
  const order = RARITY_FALLBACK_ORDER[targetRarity];
  for (const rarity of order) {
    const candidates = available.filter((r) => r.rarity === rarity && !exclude.has(r.id));
    if (candidates.length > 0) {
      return rng.pick(candidates);
    }
  }
  return null;
}

export function addEmbersWithModifiers(
  run: RunSave,
  baseAmount: number,
  runMods: RunModifiers,
  isElite = false,
): number {
  const gained = Math.round(
    baseAmount * runMods.emberGainMul * (isElite ? runMods.eliteEmberMul : 1),
  );
  run.embers += gained;
  return gained;
}

export function addRelicToRun(
  run: RunSave,
  relicId: RelicId,
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  rng: Rng,
  allUnlocked = false,
): boolean {
  if (run.relics.some((r) => r.id === relicId)) {
    return false;
  }
  const def = config.relics.get(relicId);
  if (!def) {
    return false;
  }

  run.relics.push({ id: relicId, counter: 0, used: false });

  for (const eff of def.effects) {
    if (eff.kind === 'maxCoreHp') {
      run.maxHp = Math.max(1, run.maxHp + eff.value);
      if (run.hp > run.maxHp) {
        run.hp = run.maxHp;
      }
    } else if (eff.kind === 'onPickup') {
      if (eff.heal !== undefined) {
        run.hp = Math.min(run.maxHp, run.hp + eff.heal);
      }
      if (eff.embers !== undefined) {
        run.embers = Math.max(0, run.embers + eff.embers);
      }
      if (eff.addCurse !== undefined) {
        run.deck.push(eff.addCurse);
      }
      if (eff.randomRelics !== undefined) {
        for (let i = 0; i < eff.randomRelics; i++) {
          const owned = new Set(run.relics.map((r) => r.id));
          const pool = getUnlockedAvailableRelics(
            profile,
            config,
            run.keeper,
            run.mode,
            owned,
            allUnlocked,
          );
          const picked = pickRelicByRarityWithFallback('common', pool, owned, rng);
          if (picked) {
            addRelicToRun(run, picked.id, config, profile, rng, allUnlocked);
          } else {
            run.embers += 50;
          }
        }
      }
    }
  }

  return true;
}
