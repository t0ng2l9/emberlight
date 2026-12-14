import type { GameConfig } from '../config/loadConfig';
import type { HookSource } from '../sim/hooks';
import type { HookEffect, RunSave } from '../types';

export interface RunModifiers {
  maxCoreHpDelta: number;
  startHpPct: number;
  cardRewardChoicesDelta: number;
  upgradedRewardChance: number;
  shopPriceMul: number;
  shopItemCountDelta: number;
  restHealAdd: number;
  restHealDisabled: boolean;
  forgeCount: number;
  emberGainMul: number;
  battleEndEmbers: number;
  eliteEmberMul: number;
  freeMapMove: boolean;
  consumableDropMul: number;
  eventDamageMul: number;
  removePreBossRest: boolean;
  doubleBossAct3: boolean;
  noShops: boolean;
  allCardsUnlocked: boolean;
}

export function collectAscAndModEffects(
  config: GameConfig,
  ascension: number,
  modifiers: readonly string[],
): HookEffect[] {
  const effects: HookEffect[] = [];
  for (const asc of config.ascension) {
    if (asc.level <= ascension) {
      effects.push(...asc.effects);
    }
  }
  for (const modId of modifiers) {
    const mod = config.modifiers.get(modId);
    if (mod) {
      effects.push(...mod.effects);
    }
  }
  return effects;
}

export function collectRunHookSources(
  config: GameConfig,
  run: Readonly<RunSave>,
): HookSource[] {
  const sources: HookSource[] = [];
  for (const relicEntry of run.relics) {
    const def = config.relics.get(relicEntry.id);
    if (def) {
      sources.push({ sourceId: `relic:${def.id}`, effects: [...def.effects] });
    }
  }
  for (const asc of config.ascension) {
    if (asc.level <= run.ascension) {
      sources.push({ sourceId: `asc:${asc.level}`, effects: [...asc.effects] });
    }
  }
  for (const modId of run.modifiers) {
    const mod = config.modifiers.get(modId);
    if (mod) {
      sources.push({ sourceId: `mod:${mod.id}`, effects: [...mod.effects] });
    }
  }
  return sources;
}

export function computeRunModifiers(
  config: GameConfig,
  run: Readonly<RunSave>,
): RunModifiers {
  const mods: RunModifiers = {
    maxCoreHpDelta: 0,
    startHpPct: 1,
    cardRewardChoicesDelta: 0,
    upgradedRewardChance: 0,
    shopPriceMul: 1,
    shopItemCountDelta: 0,
    restHealAdd: 0,
    restHealDisabled: false,
    forgeCount: 1,
    emberGainMul: 1,
    battleEndEmbers: 0,
    eliteEmberMul: 1,
    freeMapMove: false,
    consumableDropMul: 1,
    eventDamageMul: 1,
    removePreBossRest: false,
    doubleBossAct3: false,
    noShops: false,
    allCardsUnlocked: false,
  };

  const sources = collectRunHookSources(config, run);
  for (const src of sources) {
    for (const eff of src.effects) {
      switch (eff.kind) {
        case 'maxCoreHp':
          mods.maxCoreHpDelta += eff.value;
          break;
        case 'startHpPct':
          mods.startHpPct *= eff.value;
          break;
        case 'cardRewardChoices':
          mods.cardRewardChoicesDelta += eff.value;
          break;
        case 'upgradedRewardChance':
          mods.upgradedRewardChance = Math.min(1, mods.upgradedRewardChance + eff.value);
          break;
        case 'shopPriceMul':
          mods.shopPriceMul *= eff.value;
          break;
        case 'shopItemCountDelta':
          mods.shopItemCountDelta += eff.value;
          break;
        case 'restHealAdd':
          mods.restHealAdd += eff.value;
          break;
        case 'restHealDisabled':
          mods.restHealDisabled = true;
          break;
        case 'forgeCount':
          mods.forgeCount = Math.max(mods.forgeCount, eff.value);
          break;
        case 'emberGainMul':
          mods.emberGainMul *= eff.value;
          break;
        case 'battleEndEmbers':
          mods.battleEndEmbers += eff.value;
          break;
        case 'eliteEmberMul':
          mods.eliteEmberMul *= eff.value;
          break;
        case 'freeMapMove':
          mods.freeMapMove = true;
          break;
        case 'consumableDropMul':
          mods.consumableDropMul *= eff.value;
          break;
        case 'eventDamageMul':
          mods.eventDamageMul *= eff.value;
          break;
        case 'removePreBossRest':
          mods.removePreBossRest = true;
          break;
        case 'doubleBossAct3':
          mods.doubleBossAct3 = true;
          break;
        case 'noShops':
          mods.noShops = true;
          break;
        case 'allCardsUnlocked':
          mods.allCardsUnlocked = true;
          break;
        default:
          break;
      }
    }
  }

  return mods;
}
