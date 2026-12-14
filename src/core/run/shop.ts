import type { GameConfig } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { Rng } from '../rng';
import type {
  PendingNode,
  ProfileV2,
  Rarity,
  RelicId,
  RelicRarity,
  RunSave,
} from '../types';
import type { RunModifiers } from './runHooks';
import {
  addRelicToRun,
  getUnlockedAvailableRelics,
  getUnlockedConsumables,
  getUnlockedRewardCardPool,
  pickRelicByRarityWithFallback,
} from './runState';

export type ShopPending = Extract<PendingNode, { kind: 'shop' }>;

export function getShopRemovePrice(
  config: GameConfig,
  run: Readonly<RunSave>,
  runMods: RunModifiers,
): number {
  const shopBal = config.balance.run.shop;
  return Math.round(
    (shopBal.removeBase + run.removeCount * shopBal.removeStep) * runMods.shopPriceMul,
  );
}

export function generateShop(
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  run: Readonly<RunSave>,
  runMods: RunModifiers,
  nodeId: string,
): ShopPending {
  const rng = new Rng(hashSeed(run.seed, 'shop', nodeId));
  const runBal = config.balance.run;
  const shopBal = runBal.shop;

  // 1. Cards: keeperCards + neutralCards adjusted by shopItemCountDelta (min 1)
  const totalCardSlots = Math.max(
    1,
    shopBal.keeperCards + shopBal.neutralCards + runMods.shopItemCountDelta,
  );
  const keeperCount = Math.min(
    totalCardSlots,
    Math.max(0, shopBal.keeperCards + Math.min(0, runMods.shopItemCountDelta)),
  );
  const neutralCount = Math.max(0, totalCardSlots - keeperCount);

  const allCards = getUnlockedRewardCardPool(
    profile,
    config,
    run.keeper,
    run.mode,
    runMods.allCardsUnlocked,
  );
  const keeperPool = allCards.filter((c) => c.pool === run.keeper);
  const neutralPool = allCards.filter((c) => c.pool === 'neutral');
  const pickedCardIds = new Set<string>();
  const cards: ShopPending['cards'] = [];

  const pickShopCard = (sourcePool: typeof allCards): void => {
    let candidates = sourcePool.filter((c) => !pickedCardIds.has(c.id));
    if (candidates.length === 0) {
      candidates = allCards.filter((c) => !pickedCardIds.has(c.id));
    }
    if (candidates.length === 0) return;

    const weights = runBal.rarityWeights.battle;
    const targetRarity = rng.weighted(
      [
        { r: 'common' as Rarity, w: weights.common },
        { r: 'uncommon' as Rarity, w: weights.uncommon },
        { r: 'rare' as Rarity, w: weights.rare },
      ],
      (x) => x.w,
    ).r;
    const byRarity = candidates.filter((c) => c.rarity === targetRarity);
    const chosen = rng.pick(byRarity.length > 0 ? byRarity : candidates);
    pickedCardIds.add(chosen.id);

    const priceBand =
      chosen.rarity === 'rare'
        ? shopBal.cardPrice.rare
        : chosen.rarity === 'uncommon'
          ? shopBal.cardPrice.uncommon
          : shopBal.cardPrice.common;
    const price = Math.round(rng.int(priceBand[0], priceBand[1]) * runMods.shopPriceMul);
    cards.push({ card: chosen.id, price, sold: false });
  };

  for (let i = 0; i < keeperCount; i++) pickShopCard(keeperPool);
  for (let i = 0; i < neutralCount; i++) pickShopCard(neutralPool);

  // Random 1 card gets saleDiscount (50% off)
  if (cards.length > 0) {
    const saleIdx = rng.int(0, cards.length - 1);
    cards[saleIdx]!.price = Math.round(cards[saleIdx]!.price * shopBal.saleDiscount);
    cards[saleIdx]!.onSale = true;
  }

  // 2. Relics: (relicCount - 1) treasure-weighted + 1 shop rarity
  const totalRelicSlots = Math.max(1, shopBal.relicCount + runMods.shopItemCountDelta);
  const owned = new Set<RelicId>(run.relics.map((r) => r.id));
  const relicPool = getUnlockedAvailableRelics(
    profile,
    config,
    run.keeper,
    run.mode,
    owned,
    runMods.allCardsUnlocked,
  );
  const chosenRelics = new Set<RelicId>(owned);
  const relics: ShopPending['relics'] = [];

  for (let i = 0; i < totalRelicSlots; i++) {
    const isShopSlot = i === totalRelicSlots - 1;
    let targetRarity: RelicRarity;
    if (isShopSlot) {
      targetRarity = 'shop';
    } else {
      const tw = runBal.treasureWeights;
      targetRarity = rng.weighted(
        [
          { r: 'common' as RelicRarity, w: tw.common },
          { r: 'uncommon' as RelicRarity, w: tw.uncommon },
          { r: 'rare' as RelicRarity, w: tw.rare },
        ],
        (x) => x.w,
      ).r;
    }
    const picked = pickRelicByRarityWithFallback(targetRarity, relicPool, chosenRelics, rng);
    if (!picked) break;
    chosenRelics.add(picked.id);

    const band =
      picked.rarity === 'shop'
        ? shopBal.relicPrice.shop
        : picked.rarity === 'rare'
          ? shopBal.relicPrice.rare
          : picked.rarity === 'uncommon'
            ? shopBal.relicPrice.uncommon
            : shopBal.relicPrice.common;
    const price = Math.round(rng.int(band[0], band[1]) * runMods.shopPriceMul);
    relics.push({ relic: picked.id, price, sold: false });
  }

  // 3. Consumables
  const totalConsSlots = Math.max(1, shopBal.consumableCount + runMods.shopItemCountDelta);
  const consPool = getUnlockedConsumables(
    profile,
    config,
    run.keeper,
    run.mode,
    runMods.allCardsUnlocked,
  );
  const consumables: ShopPending['consumables'] = [];
  if (consPool.length > 0) {
    for (let i = 0; i < totalConsSlots; i++) {
      const picked = rng.pick(consPool);
      const price = Math.round(
        rng.int(shopBal.consumablePrice[0], shopBal.consumablePrice[1]) * runMods.shopPriceMul,
      );
      consumables.push({ id: picked.id, price, sold: false });
    }
  }

  return {
    kind: 'shop',
    nodeId,
    cards,
    relics,
    consumables,
    removeUsed: false,
  };
}

export function buyShopItem(
  run: RunSave,
  shop: ShopPending,
  item: { card: number } | { relic: number } | { consumable: number },
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  runMods: RunModifiers,
): { ok: boolean; error?: 'NOT_ENOUGH_EMBERS' | 'SOLD' | 'SLOTS_FULL' } {
  if ('card' in item) {
    const entry = shop.cards[item.card];
    if (!entry || entry.sold) return { ok: false, error: 'SOLD' };
    if (run.embers < entry.price) return { ok: false, error: 'NOT_ENOUGH_EMBERS' };
    run.embers -= entry.price;
    entry.sold = true;
    run.deck.push(entry.card);
    run.stats.cardsAdded += 1;
    return { ok: true };
  }

  if ('relic' in item) {
    const entry = shop.relics[item.relic];
    if (!entry || entry.sold) return { ok: false, error: 'SOLD' };
    if (run.embers < entry.price) return { ok: false, error: 'NOT_ENOUGH_EMBERS' };
    run.embers -= entry.price;
    entry.sold = true;
    const rng = new Rng(hashSeed(run.seed, 'shopRelicPickup', shop.nodeId, item.relic));
    addRelicToRun(run, entry.relic, config, profile, rng, runMods.allCardsUnlocked);
    return { ok: true };
  }

  const entry = shop.consumables[item.consumable];
  if (!entry || entry.sold) return { ok: false, error: 'SOLD' };
  const freeSlot = run.consumables.findIndex((c) => c === null);
  if (freeSlot < 0) return { ok: false, error: 'SLOTS_FULL' };
  if (run.embers < entry.price) return { ok: false, error: 'NOT_ENOUGH_EMBERS' };
  run.embers -= entry.price;
  entry.sold = true;
  run.consumables[freeSlot] = entry.id;
  return { ok: true };
}

export function removeShopCard(
  run: RunSave,
  shop: ShopPending,
  deckIndex: number,
  config: GameConfig,
  runMods: RunModifiers,
): { ok: boolean; error?: 'NOT_ENOUGH_EMBERS' | 'USED' | 'INVALID' } {
  if (shop.removeUsed) return { ok: false, error: 'USED' };
  if (!Number.isInteger(deckIndex) || deckIndex < 0 || deckIndex >= run.deck.length) {
    return { ok: false, error: 'INVALID' };
  }
  const price = getShopRemovePrice(config, run, runMods);
  if (run.embers < price) return { ok: false, error: 'NOT_ENOUGH_EMBERS' };

  run.embers -= price;
  run.deck.splice(deckIndex, 1);
  run.removeCount += 1;
  shop.removeUsed = true;
  return { ok: true };
}
