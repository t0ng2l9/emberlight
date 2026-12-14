import type { GameConfig } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { Rng } from '../rng';
import type {
  CardInstance,
  PendingNode,
  ProfileV2,
  Rarity,
  RelicId,
  RelicRarity,
  RunSave,
} from '../types';
import {
  cardAffinityWeight,
  getTopDeckArchetypes,
  pickAnchorCards,
} from './archetypes';
import type { RunModifiers } from './runHooks';
import {
  getUnlockedAvailableRelics,
  getUnlockedConsumables,
  getUnlockedRewardCardPool,
  pickRelicByRarityWithFallback,
} from './runState';

export type RewardPending = Extract<PendingNode, { kind: 'reward' }>;

export function rollRewardCardChoices(
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  run: Readonly<RunSave>,
  runMods: RunModifiers,
  nodeId: string,
  nodeType: 'battle' | 'elite' | 'boss',
  rerollIndex = 0,
  excludeCardIds: readonly CardInstance[] = [],
): { cards: CardInstance[]; isAnchorReward: boolean } {
  const rng = new Rng(
    rerollIndex === 0
      ? hashSeed(run.seed, 'rewardCards', nodeId)
      : hashSeed(run.seed, 'rewardCards', nodeId, 'reroll', rerollIndex),
  );
  const runBal = config.balance.run;
  const cardChoicesCount = Math.max(2, runBal.cardRewardChoices + runMods.cardRewardChoicesDelta);
  const cardPool = getUnlockedRewardCardPool(
    profile,
    config,
    run.keeper,
    run.mode,
    runMods.allCardsUnlocked,
  );
  const excludeSet = new Set(excludeCardIds.map((c) => (c.endsWith('+') ? c.slice(0, -1) : c)));

  // Floor 0 soft archetype anchor on the player's very first battle reward
  const isAnchorReward =
    run.act === 1 && run.stats.battles <= 1 && nodeType === 'battle' && rerollIndex === 0;
  if (isAnchorReward) {
    const anchorDefs = pickAnchorCards(
      cardPool,
      run.keeper,
      cardChoicesCount,
      rng,
      config,
      excludeSet,
      run.deck,
    );
    const cards = anchorDefs.map((picked) => {
      const upgraded = rng.next() < runMods.upgradedRewardChance;
      return upgraded ? `${picked.id}+` : picked.id;
    });
    return { cards, isAnchorReward: true };
  }

  // Subsequent rewards: Archetype Funnel Slot Bucketing + 1.6x Deck Affinity soft weighting
  const topArchetypes = getTopDeckArchetypes(run.deck, run.relics, config);
  const isConstructionCard = (t: string): boolean =>
    t === 'tower' || t === 'boost' || t === 'trap' || t === 'barricade';
  const pickedCardIds = new Set<string>();
  const cards: CardInstance[] = [];

  for (let i = 0; i < cardChoicesCount; i++) {
    let candidates = cardPool.filter((c) => !pickedCardIds.has(c.id) && !excludeSet.has(c.id));
    if (candidates.length === 0) {
      candidates = cardPool.filter((c) => !pickedCardIds.has(c.id));
    }
    if (candidates.length === 0) break;

    if (i === 0) {
      const construction = candidates.filter((c) => isConstructionCard(c.type));
      if (construction.length > 0) {
        candidates = construction;
      }
    } else if (i === 1) {
      const spells = candidates.filter((c) => c.type === 'spell');
      if (spells.length > 0) {
        candidates = spells;
      }
    }

    if (nodeType === 'boss') {
      const rares = candidates.filter((c) => c.rarity === 'rare');
      if (rares.length > 0) {
        candidates = rares;
      } else {
        const anyRares = cardPool.filter((c) => !pickedCardIds.has(c.id) && c.rarity === 'rare');
        if (anyRares.length > 0) {
          candidates = anyRares;
        }
      }
    } else {
      const weights = runBal.rarityWeights[nodeType];
      const rarities: Array<{ r: Rarity; w: number }> = [
        { r: 'common', w: weights.common },
        { r: 'uncommon', w: weights.uncommon },
        { r: 'rare', w: weights.rare },
      ];
      const targetRarity = rng.weighted(rarities, (x) => x.w).r;
      const byRarity = candidates.filter((c) => c.rarity === targetRarity);
      if (byRarity.length > 0) {
        candidates = byRarity;
      }
    }

    // Slot 0 & 1 apply 1.6x deck archetype affinity; Slot 2+ stays wild with keeper weighting so pivoting stays easy
    const picked = rng.weighted(candidates, (c) => {
      let w = 1;
      if (i < 2) {
        w *= cardAffinityWeight(c, topArchetypes, config);
      } else if (c.pool === run.keeper) {
        w *= 1.45;
      }
      return w;
    });
    pickedCardIds.add(picked.id);
    const upgraded = rng.next() < runMods.upgradedRewardChance;
    cards.push(upgraded ? `${picked.id}+` : picked.id);
  }

  return { cards, isAnchorReward: false };
}

export function generateBattleReward(
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  run: Readonly<RunSave>,
  runMods: RunModifiers,
  nodeId: string,
  nodeType: 'battle' | 'elite' | 'boss',
): RewardPending {
  const rng = new Rng(hashSeed(run.seed, 'reward', nodeId));
  const runBal = config.balance.run;

  // 1. Embers
  const range = runBal.emberReward[nodeType];
  const rawEmbers = rng.int(range[0], range[1]);
  let embers =
    Math.round(
      rawEmbers * runMods.emberGainMul * (nodeType === 'elite' ? runMods.eliteEmberMul : 1),
    ) + runMods.battleEndEmbers;

  // 2. Cards — Floor 0 Anchor or Affinity-Weighted Funnel
  const { cards, isAnchorReward } = rollRewardCardChoices(
    config,
    profile,
    run,
    runMods,
    nodeId,
    nodeType,
    0,
  );

  // 3. Relics
  const ownedRelics = new Set<RelicId>(run.relics.map((r) => r.id));
  const relicPool = getUnlockedAvailableRelics(
    profile,
    config,
    run.keeper,
    run.mode,
    ownedRelics,
    runMods.allCardsUnlocked,
  );

  const relics: RelicId[] = [];
  let relicIsChoice = false;

  if (nodeType === 'elite') {
    const tw = runBal.treasureWeights;
    const targetRarity = rng.weighted(
      [
        { r: 'common' as RelicRarity, w: tw.common },
        { r: 'uncommon' as RelicRarity, w: tw.uncommon },
        { r: 'rare' as RelicRarity, w: tw.rare },
      ],
      (x) => x.w,
    ).r;
    const picked = pickRelicByRarityWithFallback(targetRarity, relicPool, ownedRelics, rng);
    if (picked) {
      relics.push(picked.id);
    } else {
      embers += 50;
    }
  } else if (nodeType === 'boss') {
    relicIsChoice = true;
    const chosen = new Set<RelicId>(ownedRelics);
    for (let i = 0; i < 3; i++) {
      const picked = pickRelicByRarityWithFallback('boss', relicPool, chosen, rng);
      if (!picked) break;
      chosen.add(picked.id);
      relics.push(picked.id);
    }
    if (relics.length === 0) {
      embers += 50;
    }
  }

  // 4. Consumable
  let consumable: string | null = null;
  const dropChance = Math.min(1, runBal.consumableDropChance[nodeType] * runMods.consumableDropMul);
  if (rng.next() < dropChance) {
    const consPool = getUnlockedConsumables(
      profile,
      config,
      run.keeper,
      run.mode,
      runMods.allCardsUnlocked,
    );
    if (consPool.length > 0) {
      consumable = rng.pick(consPool).id;
    }
  }

  return {
    kind: 'reward',
    nodeId,
    embers,
    cards,
    relics,
    relicIsChoice,
    consumable,
    claimed: {
      embers: embers <= 0,
      card: cards.length === 0,
      relic: relics.length === 0,
      consumable: consumable === null,
    },
    rerollsUsed: 0,
    isAnchorReward,
    sourceNodeType: nodeType,
  };
}
