import type { GameConfig } from '../config/loadConfig';
import type {
  CardId,
  CardInstance,
  ConsumableId,
  EnemyId,
  EventId,
  ProfileV2,
  RelicId,
  RunSummary,
} from '../types';

function addUnique<T extends string>(arr: T[], id: T): void {
  if (!arr.includes(id)) {
    arr.push(id);
  }
}

export function baseCardId(inst: CardInstance): CardId {
  return inst.endsWith('+') ? inst.slice(0, -1) : inst;
}

export function recordCardSeen(profile: ProfileV2, card: CardInstance): void {
  addUnique(profile.codex.cardsSeen, baseCardId(card));
}

export function recordCardOwned(profile: ProfileV2, card: CardInstance): void {
  const id = baseCardId(card);
  addUnique(profile.codex.cardsSeen, id);
  addUnique(profile.codex.cardsOwned, id);
}

export function recordRelicSeen(profile: ProfileV2, relic: RelicId): void {
  addUnique(profile.codex.relicsSeen, relic);
}

export function recordRelicOwned(profile: ProfileV2, relic: RelicId): void {
  addUnique(profile.codex.relicsSeen, relic);
  addUnique(profile.codex.relicsOwned, relic);
}

export function recordEnemySeen(profile: ProfileV2, enemy: EnemyId): void {
  addUnique(profile.codex.enemies, enemy);
}

export function recordEventSeen(profile: ProfileV2, event: EventId): void {
  addUnique(profile.codex.events, event);
}

export function recordConsumableSeen(profile: ProfileV2, cons: ConsumableId): void {
  addUnique(profile.codex.consumables, cons);
}

export function recordCodexFromSummary(profile: ProfileV2, summary: RunSummary): void {
  for (const card of summary.deck) {
    recordCardOwned(profile, card);
  }
  for (const relic of summary.relics) {
    recordRelicOwned(profile, relic);
  }
  for (const bossId of summary.stats.bossesKilled) {
    recordEnemySeen(profile, bossId);
  }
}

export function codexCompletionPercent(
  profile: Readonly<ProfileV2>,
  config: GameConfig,
): number {
  const total =
    config.cards.size +
    config.relics.size +
    config.consumables.size +
    config.enemies.size +
    config.events.size;
  if (total === 0) return 100;

  const seenCards = new Set([...profile.codex.cardsSeen, ...profile.codex.cardsOwned]);
  const seenRelics = new Set([...profile.codex.relicsSeen, ...profile.codex.relicsOwned]);
  const found =
    seenCards.size +
    seenRelics.size +
    profile.codex.consumables.length +
    profile.codex.enemies.length +
    profile.codex.events.length;

  return Math.min(100, (found / total) * 100);
}
