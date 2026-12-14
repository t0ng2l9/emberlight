import { type GameConfig, resolveCard } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { Rng } from '../rng';
import type {
  CardDef,
  EventChoice,
  EventOutcome,
  PendingNode,
  ProfileV2,
  Rarity,
  RelicId,
  RelicRarity,
  RunSave,
} from '../types';
import type { RunModifiers } from './runHooks';
import {
  addEmbersWithModifiers,
  addRelicToRun,
  getUnlockedAvailableRelics,
  getUnlockedConsumables,
  getUnlockedRewardCardPool,
  pickRelicByRarityWithFallback,
} from './runState';

export type EventPending = Extract<PendingNode, { kind: 'event' }>;

export interface EventResolveResult {
  ok: boolean;
  error?: 'REQUIREMENT_NOT_MET' | 'RESOLVED';
  startsBattle: boolean;
  battleNodeType?: 'battle' | 'elite';
  text: string;
}

export function checkEventChoiceRequirements(
  choice: EventChoice,
  run: Readonly<RunSave>,
  config: GameConfig,
): boolean {
  const req = choice.requires;
  if (!req) return true;
  if (req.embersAtLeast !== undefined && run.embers < req.embersAtLeast) {
    return false;
  }
  if (req.hpAbove !== undefined && run.hp <= req.hpAbove) {
    return false;
  }
  if (req.hasCardType !== undefined) {
    const has = run.deck.some((inst) => resolveCard(config, inst).type === req.hasCardType);
    if (!has) return false;
  }
  return true;
}

function pickCardByRarity(
  pool: readonly CardDef[],
  rarity: Rarity,
  rng: Rng,
): CardDef | null {
  const filtered = pool.filter((c) => c.rarity === rarity);
  if (filtered.length > 0) return rng.pick(filtered);
  return pool.length > 0 ? rng.pick(pool) : null;
}

export function previewEventChooseCardGroups(
  run: Readonly<RunSave>,
  pending: Readonly<EventPending>,
  choiceIndex: number,
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  runMods: RunModifiers,
): string[][] {
  const eventDef = config.events.get(pending.eventId);
  const choice = eventDef?.choices[choiceIndex];
  if (!eventDef || !choice) return [];

  const rng = new Rng(hashSeed(run.seed, 'eventResolve', pending.nodeId, choiceIndex));
  const groups: string[][] = [];

  for (const out of choice.outcomes) {
    if (out.kind === 'chooseCard') {
      const pool = getUnlockedRewardCardPool(
        profile,
        config,
        run.keeper,
        run.mode,
        runMods.allCardsUnlocked,
      );
      const candidates: string[] = [];
      const usedIds = new Set<string>();
      for (let i = 0; i < out.count; i++) {
        let sub = pool.filter((c) => !usedIds.has(c.id));
        if (sub.length === 0) break;
        if (out.rarity === 'rare') {
          const rares = sub.filter((c) => c.rarity === 'rare');
          if (rares.length > 0) sub = rares;
        }
        const picked = rng.pick(sub);
        usedIds.add(picked.id);
        candidates.push(picked.id);
      }
      groups.push(candidates);
    }
  }
  return groups;
}

export function resolveEventChoice(
  run: RunSave,
  pending: EventPending,
  choiceIndex: number,
  picks: readonly number[] | undefined,
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  runMods: RunModifiers,
): EventResolveResult {
  if (pending.resolved) {
    return { ok: false, error: 'RESOLVED', startsBattle: false, text: '' };
  }

  const eventDef = config.events.get(pending.eventId);
  const choice = eventDef?.choices[choiceIndex];
  if (!eventDef || !choice) {
    return { ok: false, error: 'REQUIREMENT_NOT_MET', startsBattle: false, text: '' };
  }

  if (!checkEventChoiceRequirements(choice, run, config)) {
    return { ok: false, error: 'REQUIREMENT_NOT_MET', startsBattle: false, text: '' };
  }

  const rng = new Rng(hashSeed(run.seed, 'eventResolve', pending.nodeId, choiceIndex));
  let pickCursor = 0;
  let startsBattle = false;
  let battleNodeType: 'battle' | 'elite' | undefined;

  const nextPick = (): number | undefined => {
    if (!picks || pickCursor >= picks.length) return undefined;
    const val = picks[pickCursor];
    pickCursor += 1;
    return val;
  };

  const applyOutcomes = (outcomes: readonly EventOutcome[]): void => {
    for (const out of outcomes) {
      if (run.hp <= 0) break;

      switch (out.kind) {
        case 'embers': {
          if (out.amount >= 0) {
            addEmbersWithModifiers(run, out.amount, runMods);
          } else {
            run.embers = Math.max(0, run.embers + out.amount);
          }
          break;
        }

        case 'heal': {
          const healAmt = Math.round(run.maxHp * out.pct);
          run.hp = Math.min(run.maxHp, run.hp + healAmt);
          break;
        }

        case 'damage': {
          const dmg = Math.round(out.amount * runMods.eventDamageMul);
          run.hp = Math.max(0, run.hp - dmg);
          if (dmg > 0) {
            run.stats.tookDamage = true;
          }
          break;
        }

        case 'maxHp': {
          run.maxHp = Math.max(1, run.maxHp + out.amount);
          if (out.amount > 0) {
            run.hp = Math.min(run.maxHp, run.hp + out.amount);
          } else {
            run.hp = Math.min(run.hp, run.maxHp);
          }
          break;
        }

        case 'card': {
          const pool = getUnlockedRewardCardPool(
            profile,
            config,
            run.keeper,
            run.mode,
            runMods.allCardsUnlocked,
          );
          if (out.card === 'randomCommon') {
            const c = pickCardByRarity(pool, 'common', rng);
            if (c) {
              run.deck.push(c.id);
              run.stats.cardsAdded += 1;
            }
          } else if (out.card === 'randomUncommon') {
            const c = pickCardByRarity(pool, 'uncommon', rng);
            if (c) {
              run.deck.push(c.id);
              run.stats.cardsAdded += 1;
            }
          } else if (out.card === 'randomRare') {
            const c = pickCardByRarity(pool, 'rare', rng);
            if (c) {
              run.deck.push(c.id);
              run.stats.cardsAdded += 1;
            }
          } else {
            run.deck.push(out.card);
            run.stats.cardsAdded += 1;
          }
          break;
        }

        case 'chooseCard': {
          const pool = getUnlockedRewardCardPool(
            profile,
            config,
            run.keeper,
            run.mode,
            runMods.allCardsUnlocked,
          );
          const candidates: CardDef[] = [];
          const usedIds = new Set<string>();
          for (let i = 0; i < out.count; i++) {
            let sub = pool.filter((c) => !usedIds.has(c.id));
            if (sub.length === 0) break;
            if (out.rarity === 'rare') {
              const rares = sub.filter((c) => c.rarity === 'rare');
              if (rares.length > 0) sub = rares;
            }
            const picked = rng.pick(sub);
            usedIds.add(picked.id);
            candidates.push(picked);
          }
          const idx = nextPick();
          if (candidates.length > 0 && idx !== -1) {
            const chosenIdx =
              idx !== undefined && idx >= 0 && idx < candidates.length ? idx : 0;
            run.deck.push(candidates[chosenIdx]!.id);
            run.stats.cardsAdded += 1;
          }
          break;
        }

        case 'removeCard': {
          const explicit: number[] = [];
          for (let i = 0; i < out.count; i++) {
            const p = nextPick();
            if (p !== undefined) explicit.push(p);
          }
          if (explicit.length > 0) {
            const validUnique = Array.from(
              new Set(explicit.filter((i) => Number.isInteger(i) && i >= 0 && i < run.deck.length)),
            ).sort((a, b) => b - a);
            for (const idx of validUnique) {
              run.deck.splice(idx, 1);
            }
          } else {
            for (let i = 0; i < out.count && run.deck.length > 0; i++) {
              const idx = rng.int(0, run.deck.length - 1);
              run.deck.splice(idx, 1);
            }
          }
          break;
        }

        case 'upgradeCard': {
          const upgradable: number[] = [];
          for (let i = 0; i < run.deck.length; i++) {
            const inst = run.deck[i]!;
            if (inst.endsWith('+')) continue;
            const def = resolveCard(config, inst);
            if (def.unplayable || def.type === 'curse') continue;
            upgradable.push(i);
          }

          if (out.random) {
            rng.shuffle(upgradable);
            const toUpgrade = upgradable.slice(0, out.count);
            for (const idx of toUpgrade) {
              run.deck[idx] = `${run.deck[idx]!}+`;
            }
          } else {
            const chosen = new Set<number>();
            for (let i = 0; i < out.count; i++) {
              const p = nextPick();
              if (p !== undefined && upgradable.includes(p) && !chosen.has(p)) {
                chosen.add(p);
              }
            }
            // Fallback if picks omitted or fewer than count
            for (const idx of upgradable) {
              if (chosen.size >= out.count) break;
              if (!chosen.has(idx)) chosen.add(idx);
            }
            for (const idx of chosen) {
              run.deck[idx] = `${run.deck[idx]!}+`;
            }
          }
          break;
        }

        case 'transformCard': {
          const pool = getUnlockedRewardCardPool(
            profile,
            config,
            run.keeper,
            run.mode,
            runMods.allCardsUnlocked,
          );
          if (pool.length === 0 || run.deck.length === 0) break;

          const indices: number[] = [];
          for (let i = 0; i < out.count; i++) {
            const p = nextPick();
            if (
              p !== undefined &&
              Number.isInteger(p) &&
              p >= 0 &&
              p < run.deck.length &&
              !indices.includes(p)
            ) {
              indices.push(p);
            }
          }
          if (indices.length < out.count) {
            const remaining = run.deck
              .map((_, idx) => idx)
              .filter((idx) => !indices.includes(idx));
            rng.shuffle(remaining);
            for (const idx of remaining) {
              if (indices.length >= out.count) break;
              indices.push(idx);
            }
          }

          for (const idx of indices) {
            const cur = run.deck[idx]!;
            const baseId = cur.endsWith('+') ? cur.slice(0, -1) : cur;
            const others = pool.filter((c) => c.id !== baseId);
            const replacement = rng.pick(others.length > 0 ? others : pool);
            run.deck[idx] = replacement.id;
          }
          break;
        }

        case 'duplicateCard': {
          if (run.deck.length === 0) break;
          const p = nextPick();
          const idx =
            p !== undefined && Number.isInteger(p) && p >= 0 && p < run.deck.length
              ? p
              : rng.int(0, run.deck.length - 1);
          run.deck.push(run.deck[idx]!);
          run.stats.cardsAdded += 1;
          break;
        }

        case 'relic': {
          const owned = new Set<RelicId>(run.relics.map((r) => r.id));
          const pool = getUnlockedAvailableRelics(
            profile,
            config,
            run.keeper,
            run.mode,
            owned,
            runMods.allCardsUnlocked,
          );
          let targetId: RelicId | null = null;
          if (
            out.relic === 'randomCommon' ||
            out.relic === 'randomUncommon' ||
            out.relic === 'randomRare'
          ) {
            const rarity: RelicRarity =
              out.relic === 'randomRare'
                ? 'rare'
                : out.relic === 'randomUncommon'
                  ? 'uncommon'
                  : 'common';
            const picked = pickRelicByRarityWithFallback(rarity, pool, owned, rng);
            targetId = picked ? picked.id : null;
          } else if (!owned.has(out.relic)) {
            targetId = out.relic;
          }

          if (targetId) {
            addRelicToRun(run, targetId, config, profile, rng, runMods.allCardsUnlocked);
          } else {
            run.embers += 50;
          }
          break;
        }

        case 'consumable': {
          const freeSlot = run.consumables.findIndex((c) => c === null);
          if (freeSlot < 0) break;
          if (out.consumable === 'random') {
            const pool = getUnlockedConsumables(
              profile,
              config,
              run.keeper,
              run.mode,
              runMods.allCardsUnlocked,
            );
            if (pool.length > 0) {
              run.consumables[freeSlot] = rng.pick(pool).id;
            }
          } else {
            run.consumables[freeSlot] = out.consumable;
          }
          break;
        }

        case 'curse': {
          run.deck.push(out.card);
          break;
        }

        case 'battle': {
          startsBattle = true;
          battleNodeType = out.nodeType;
          break;
        }

        case 'chance': {
          if (rng.next() < out.p) {
            applyOutcomes(out.success);
          } else {
            applyOutcomes(out.failure);
          }
          break;
        }
      }
    }
  };

  applyOutcomes(choice.outcomes);
  pending.resolved = true;
  pending.resultText = choice.resultText;

  return {
    ok: true,
    startsBattle,
    ...(battleNodeType !== undefined ? { battleNodeType } : {}),
    text: choice.resultText,
  };
}
