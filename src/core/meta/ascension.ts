import type { GameConfig } from '../config/loadConfig';
import type { HookEffect } from '../types';

export type AscensionSummaryCategory = 'combat' | 'light' | 'economy' | 'rule';

export interface AscensionSummaryEntry {
  category: AscensionSummaryCategory;
  label: string;
}

export interface AscensionTierStatus {
  level: number;
  description: string;
  active: boolean;
}

export function getAscensionEffects(config: GameConfig, level: number): HookEffect[] {
  const out: HookEffect[] = [];
  for (const asc of config.ascension) {
    if (asc.level <= level) {
      out.push(...asc.effects);
    }
  }
  return out;
}

export function getAscensionDescription(config: GameConfig, level: number): string {
  if (level <= 0) {
    return '标准难度，无额外誓约约束。';
  }
  const entry = config.ascension.find((a) => a.level === level);
  return entry ? `誓约 ${level}：${entry.description}` : '';
}

export function getAscensionTierList(
  config: GameConfig,
  activeLevel: number,
): AscensionTierStatus[] {
  return [...config.ascension]
    .sort((a, b) => a.level - b.level)
    .map((asc) => ({
      level: asc.level,
      description: asc.description,
      active: asc.level <= activeLevel,
    }));
}

export function summarizeAscensionModifiers(
  config: GameConfig,
  level: number,
): AscensionSummaryEntry[] {
  if (level <= 0) return [];
  const effects = getAscensionEffects(config, level);

  let enemyHpMul = 1;
  let enemySpeedMul = 1;
  let bossHpMul = 1;
  let bossFogTideAdd = 0;
  let startHpPct = 1;
  let eliteAffixAdd = 0;
  let eliteWeightMul = 1;
  let beamWidthMul = 1;
  let beamTurnMul = 1;
  let darkEnemyShieldPct = 0;
  let fogTideStepMul = 1;
  let startSupplies = 0;
  let shopPriceMul = 1;
  let shopItemCountDelta = 0;
  let upgradeCostMul = 1;
  let eventDamageMul = 1;
  let restHealAdd = 0;
  let cardRewardChoices = 0;
  let startEnergy = 0;
  let coreDamageAdd = 0;
  let tacticalPausePerWave: number | null = null;
  let noTacticalPause = false;
  let removePreBossRest = false;
  let doubleBossAct3 = false;
  const startCurses: string[] = [];

  for (const eff of effects) {
    switch (eff.kind) {
      case 'enemyHpMul':
        enemyHpMul *= eff.value;
        break;
      case 'enemySpeedMul':
        enemySpeedMul *= eff.value;
        break;
      case 'bossHpMul':
        bossHpMul *= eff.value;
        break;
      case 'bossFogTideAdd':
        bossFogTideAdd += eff.value;
        break;
      case 'startHpPct':
        startHpPct *= eff.value;
        break;
      case 'eliteAffixAdd':
        eliteAffixAdd += eff.value;
        break;
      case 'eliteWeightMul':
        eliteWeightMul *= eff.value;
        break;
      case 'beamWidthMul':
        beamWidthMul *= eff.value;
        break;
      case 'beamTurnMul':
        beamTurnMul *= eff.value;
        break;
      case 'darkEnemyShieldPct':
        darkEnemyShieldPct += eff.value;
        break;
      case 'fogTideStepMul':
        fogTideStepMul *= eff.value;
        break;
      case 'startSupplies':
        startSupplies += eff.value;
        break;
      case 'shopPriceMul':
        shopPriceMul *= eff.value;
        break;
      case 'shopItemCountDelta':
        shopItemCountDelta += eff.value;
        break;
      case 'upgradeCostMul':
        upgradeCostMul *= eff.value;
        break;
      case 'eventDamageMul':
        eventDamageMul *= eff.value;
        break;
      case 'restHealAdd':
        restHealAdd += eff.value;
        break;
      case 'cardRewardChoices':
        cardRewardChoices += eff.value;
        break;
      case 'startCurse':
        startCurses.push(config.cards.get(eff.card)?.name ?? eff.card);
        break;
      case 'startEnergy':
        startEnergy += eff.value;
        break;
      case 'coreDamageAdd':
        coreDamageAdd += eff.value;
        break;
      case 'tacticalPausePerWave':
        tacticalPausePerWave =
          tacticalPausePerWave === null ? eff.value : Math.min(tacticalPausePerWave, eff.value);
        break;
      case 'noTacticalPause':
        noTacticalPause = true;
        break;
      case 'removePreBossRest':
        removePreBossRest = true;
        break;
      case 'doubleBossAct3':
        doubleBossAct3 = true;
        break;
      default:
        break;
    }
  }

  const out: AscensionSummaryEntry[] = [];
  if (Math.abs(enemyHpMul - 1) > 1e-6) {
    out.push({ category: 'combat', label: `敌血×${enemyHpMul.toFixed(2)}` });
  }
  if (Math.abs(enemySpeedMul - 1) > 1e-6) {
    out.push({ category: 'combat', label: `敌速×${enemySpeedMul.toFixed(2)}` });
  }
  if (Math.abs(bossHpMul - 1) > 1e-6) {
    out.push({ category: 'combat', label: `Boss血×${bossHpMul.toFixed(2)}` });
  }
  if (eliteAffixAdd > 0) {
    out.push({ category: 'combat', label: `精英+${eliteAffixAdd}词缀` });
  }
  if (Math.abs(eliteWeightMul - 1) > 1e-6) {
    out.push({ category: 'combat', label: `精英频次×${eliteWeightMul.toFixed(1)}` });
  }
  if (coreDamageAdd > 0) {
    out.push({ category: 'combat', label: `漏怪+${coreDamageAdd}伤` });
  }
  if (doubleBossAct3) {
    out.push({ category: 'rule', label: '3章双Boss' });
  }

  if (bossFogTideAdd > 0) {
    out.push({ category: 'light', label: `Boss初雾+${bossFogTideAdd}` });
  }
  if (Math.abs(beamWidthMul - 1) > 1e-6) {
    out.push({ category: 'light', label: `光束宽×${beamWidthMul.toFixed(2)}` });
  }
  if (Math.abs(beamTurnMul - 1) > 1e-6) {
    out.push({ category: 'light', label: `光束转速×${beamTurnMul.toFixed(2)}` });
  }
  if (darkEnemyShieldPct > 0) {
    out.push({ category: 'light', label: `暗域护盾+${Math.round(darkEnemyShieldPct * 100)}%` });
  }
  if (Math.abs(fogTideStepMul - 1) > 1e-6) {
    out.push({ category: 'light', label: `雾潮提速×${fogTideStepMul.toFixed(2)}` });
  }

  if (Math.abs(startHpPct - 1) > 1e-6) {
    out.push({ category: 'economy', label: `初始血${Math.round(startHpPct * 100)}%` });
  }
  if (startSupplies !== 0) {
    out.push({ category: 'economy', label: `初始物资${startSupplies}` });
  }
  if (startEnergy !== 0) {
    out.push({ category: 'economy', label: `开局能量${startEnergy}` });
  }
  if (Math.abs(shopPriceMul - 1) > 1e-6) {
    out.push({ category: 'economy', label: `物价×${shopPriceMul.toFixed(2)}` });
  }
  if (shopItemCountDelta !== 0) {
    out.push({ category: 'economy', label: `商店槽位${shopItemCountDelta}` });
  }
  if (Math.abs(upgradeCostMul - 1) > 1e-6) {
    out.push({ category: 'economy', label: `升塔费×${upgradeCostMul.toFixed(2)}` });
  }
  if (Math.abs(eventDamageMul - 1) > 1e-6) {
    out.push({ category: 'economy', label: `事件伤×${eventDamageMul.toFixed(2)}` });
  }
  if (Math.abs(restHealAdd) > 1e-6) {
    out.push({ category: 'economy', label: `篝火回血${Math.round(restHealAdd * 100)}%` });
  }
  if (cardRewardChoices !== 0) {
    out.push({ category: 'economy', label: `选牌${cardRewardChoices}` });
  }
  for (const curseName of startCurses) {
    out.push({ category: 'economy', label: `诅咒「${curseName}」` });
  }

  if (noTacticalPause) {
    out.push({ category: 'rule', label: '禁战术暂停' });
  } else if (tacticalPausePerWave !== null) {
    out.push({ category: 'rule', label: `暂停限${tacticalPausePerWave}次/波` });
  }
  if (removePreBossRest) {
    out.push({ category: 'rule', label: '移除Boss前篝火' });
  }

  return out;
}

export function formatAscensionCompactSummary(
  config: GameConfig,
  level: number,
  maxItems = 8,
): string {
  const items = summarizeAscensionModifiers(config, level);
  if (items.length === 0) return '';
  if (items.length <= maxItems) {
    return items.map((e) => e.label).join(' · ');
  }
  const head = items.slice(0, maxItems).map((e) => e.label).join(' · ');
  return `${head} 等共${items.length}项`;
}
