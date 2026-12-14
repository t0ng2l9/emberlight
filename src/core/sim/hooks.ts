import type { GameConfig } from '../config/loadConfig';
import type { Rng } from '../rng';
import type {
  BalanceDef,
  BattleModifiers,
  BattleState,
  CardType,
  HookEffect,
  PowerId,
  SimEvent,
  TowerState,
  TriggerType,
} from '../types';
import type { BattleMap } from './battleMap';
import { createDefaultBattleModifiers } from './damage';
import { type EffectKillRecord, executeCardEffects } from './effects';

export interface HookSource {
  sourceId: string;
  effects: HookEffect[];
}

export interface TriggerFilterData {
  cardType?: CardType;
  enemyHexStacks?: number;
}

export interface HookFireContext {
  config: GameConfig;
  state: BattleState;
  map: BattleMap;
  rng: Rng;
  allocUid: () => number;
  events: SimEvent[];
  kills: EffectKillRecord[];
  onTowerBuilt?: (tower: TowerState) => void;
  onAddPower?: (powerId: PowerId) => void;
}

export function applyHookEffectsToModifiers(
  mods: BattleModifiers,
  effects: readonly HookEffect[],
): void {
  for (const eff of effects) {
    switch (eff.kind) {
      case 'startEnergy':
        mods.startEnergy += eff.value;
        break;
      case 'energyCap':
        mods.energyCap += eff.value;
        break;
      case 'energyRegenTicks':
        mods.energyRegenTicks = Math.min(mods.energyRegenTicks, eff.value);
        break;
      case 'startCharge':
        mods.startCharge += eff.value;
        break;
      case 'maxCharge':
        mods.maxCharge += eff.value;
        break;
      case 'startSupplies':
        mods.startSupplies += eff.value;
        break;
      case 'startShield':
        mods.startShield += eff.value;
        break;
      case 'startDraw':
        mods.startDraw += eff.value;
        break;
      case 'maxHand':
        mods.maxHand += eff.value;
        break;
      case 'handSize':
        mods.handSize += eff.value;
        break;
      case 'upgradeCostMul':
        mods.upgradeCostMul *= eff.value;
        break;
      case 'elementDamageMul':
        mods.elementDamageMul[eff.element] *= eff.value;
        break;
      case 'globalDamageMul':
        mods.globalDamageMul[eff.when] *= eff.value;
        break;
      case 'level3DamageMul':
        mods.level3DamageMul *= eff.value;
        break;
      case 'physicalFlat':
        mods.physicalFlat += eff.value;
        break;
      case 'burnMaxStacks':
        mods.burnMaxStacks += eff.value;
        break;
      case 'burnNoExpire':
        mods.burnNoExpire = true;
        break;
      case 'chillDurationMul':
        mods.chillDurationMul *= eff.value;
        break;
      case 'towerRangeAdd':
        mods.towerRangeAdd += eff.value;
        break;
      case 'auraRadiusAdd':
        mods.auraRadiusAdd += eff.value;
        break;
      case 'multishot':
        mods.multishot += eff.value;
        break;
      case 'trapDamageMul':
        mods.trapDamageMul *= eff.value;
        break;
      case 'trapChargesAdd':
        mods.trapChargesAdd += eff.value;
        break;
      case 'barricadeHpMul':
        mods.barricadeHpMul *= eff.value;
        break;
      case 'killSupplies':
        mods.killSupplies += eff.value;
        break;
      case 'sellRefundRate':
        mods.sellRefundRate = Math.max(mods.sellRefundRate, eff.value);
        break;
      case 'enemyHpMul':
        mods.enemyHpMul *= eff.value;
        break;
      case 'enemySpeedMul':
        mods.enemySpeedMul *= eff.value;
        break;
      case 'enemySpawnStatus':
        mods.enemySpawnStatus.push(eff.status);
        break;
      case 'firstWaveEnemySpeedMul':
        mods.firstWaveEnemySpeedMul *= eff.value;
        break;
      case 'firstTowerBoost':
        mods.firstTowerBoost.push(eff.effect);
        break;
      case 'firstTowerCardDiscountPerWave':
        mods.firstTowerCardDiscountPerWave += eff.value;
        break;
      case 'coreDamageAdd':
        mods.coreDamageAdd += eff.value;
        break;
      case 'permanentChill':
        mods.permanentChill = Math.max(mods.permanentChill, eff.value);
        break;
      case 'spellCostDelta':
        mods.spellCostDelta += eff.value;
        break;
      case 'towerCostDelta':
        mods.towerCostDelta += eff.value;
        break;
      case 'unlimitedBoosts':
        mods.unlimitedBoosts = true;
        break;
      case 'unlimitedBurn':
        mods.unlimitedBurn = true;
        mods.burnMaxStacks = Math.max(mods.burnMaxStacks, 999);
        break;
      case 'overloadDamagePerStack':
        mods.overloadDamagePerStack = Math.max(mods.overloadDamagePerStack, eff.value);
        break;
      case 'beamDamageMulSet':
        mods.beamDamageMul = Math.max(mods.beamDamageMul, eff.value);
        break;
      case 'beamTurnMul':
        mods.beamTurnMul *= eff.value;
        break;
      case 'dualAwakeningCostHp':
        mods.dualAwakeningCostHp = eff.value;
        break;
      case 'darkKillRefundEnergy':
        mods.darkKillRefundEnergyMax += eff.maxPerWave;
        break;
      case 'waveStartCoreHpLoss':
        mods.waveStartCoreHpLoss += eff.value;
        break;
      case 'fogTideImmuneWaves':
        mods.fogTideImmuneWaves = Math.max(mods.fogTideImmuneWaves, eff.value);
        break;
      case 'fogTideStartAdd':
        mods.fogTideStartAdd += eff.value;
        break;
      case 'darkCritAdd':
        mods.darkCritAdd += eff.value;
        break;
      case 'waveClearSuppliesAdd':
        mods.waveClearSuppliesAdd += eff.value;
        break;
      case 'startLitBraziers':
        mods.startLitBraziers = true;
        break;
      case 'flyingSpeedMul':
        mods.flyingSpeedMul *= eff.value;
        break;
      case 'tideShiftSpawn':
        mods.tideShiftSpawn = true;
        break;
      case 'lightBurstOnBuild':
        mods.lightBurstOnBuildEveryN = eff.everyN;
        mods.lightBurstOnBuildRadius = Math.max(mods.lightBurstOnBuildRadius, eff.radius);
        break;
      case 'waveStartBeamSweep':
        mods.waveStartBeamSweepTicks = Math.max(mods.waveStartBeamSweepTicks, eff.durationTicks);
        break;
      case 'lightBrazierOnUpgrade':
        mods.lightBrazierOnUpgrade = true;
        break;
      case 'noTacticalPause':
        mods.noTacticalPause = true;
        mods.tacticalPausePerWave = 0;
        break;
      case 'beamWidthMul':
        mods.beamWidthMul *= eff.value;
        break;
      case 'fogTideStepMul':
        mods.fogTideStepMul *= eff.value;
        break;
      case 'bossFogTideAdd':
        mods.bossFogTideAdd += eff.value;
        break;
      case 'darkEnemyShieldPct':
        mods.darkEnemyShieldPct += eff.value;
        break;
      case 'tacticalPausePerWave':
        mods.tacticalPausePerWave =
          mods.tacticalPausePerWave === null
            ? eff.value
            : Math.min(mods.tacticalPausePerWave, eff.value);
        if (mods.tacticalPausePerWave <= 0) {
          mods.noTacticalPause = true;
        }
        break;
      case 'ashFuse':
        mods.ashFuseSupplies += eff.bonusSupplies;
        break;
      case 'plagueLantern':
        mods.plagueLanternRadiusMul = Math.max(mods.plagueLanternRadiusMul, eff.radiusMul);
        mods.plagueLanternWaveDamage += eff.waveDamage;
        break;
      case 'quenchPrism':
        mods.quenchPrismResetRadius = Math.max(mods.quenchPrismResetRadius, eff.resetRadius);
        break;
      case 'staticRing':
        mods.staticRingExtraJumps += eff.extraJumps;
        mods.staticRingHasteTicks = Math.max(mods.staticRingHasteTicks, eff.hasteTicks);
        break;
      case 'clockworkReloader':
        mods.clockworkReloaderTicks =
          mods.clockworkReloaderTicks === 0
            ? eff.intervalTicks
            : Math.min(mods.clockworkReloaderTicks, eff.intervalTicks);
        mods.clockworkTrapCritChance = Math.max(mods.clockworkTrapCritChance, eff.critChance);
        mods.clockworkTrapCritMult = Math.max(mods.clockworkTrapCritMult, eff.critMult);
        break;
      case 'recoilWinch':
        mods.recoilWinchRadius = Math.max(mods.recoilWinchRadius, eff.radius);
        break;
      case 'resonanceCoil':
        mods.resonanceCoilThreshold =
          mods.resonanceCoilThreshold === 0
            ? eff.chargeThreshold
            : Math.min(mods.resonanceCoilThreshold, eff.chargeThreshold);
        mods.resonanceCoilEnergyGain += eff.energyGain;
        mods.resonanceCoilGrantCard = eff.grantCard;
        break;
      default:
        break;
    }
  }
}

export function computeBattleModifiers(
  balance: BalanceDef,
  sources: readonly HookSource[],
): BattleModifiers {
  const mods = createDefaultBattleModifiers(balance);
  for (const src of sources) {
    applyHookEffectsToModifiers(mods, src.effects);
  }
  return mods;
}

export function countStartRandomTraps(sources: readonly HookSource[]): number {
  let count = 0;
  for (const src of sources) {
    for (const eff of src.effects) {
      if (eff.kind === 'startRandomTraps') {
        count += eff.count;
      }
    }
  }
  return count;
}

export function computeBossHpMul(sources: readonly HookSource[]): number {
  let mul = 1;
  for (const src of sources) {
    for (const eff of src.effects) {
      if (eff.kind === 'bossHpMul') {
        mul *= eff.value;
      }
    }
  }
  return mul;
}

export class BattleHooks {
  private readonly sources: HookSource[] = [];
  readonly modifiers: BattleModifiers;

  constructor(balance: BalanceDef, initialSources: readonly HookSource[]) {
    for (const src of initialSources) {
      this.sources.push({ sourceId: src.sourceId, effects: [...src.effects] });
    }
    this.modifiers = computeBattleModifiers(balance, this.sources);
  }

  addPower(powerId: PowerId, config: GameConfig, state?: BattleState): void {
    const def = config.powers.get(powerId);
    if (!def) {
      throw new Error(`Unknown power "${powerId}"`);
    }
    const source: HookSource = {
      sourceId: `power:${powerId}`,
      effects: [...def.effects],
    };
    this.sources.push(source);
    applyHookEffectsToModifiers(this.modifiers, source.effects);
    if (state) {
      state.powers.push(powerId);
      state.energyCap = this.modifiers.energyCap;
      state.maxCharge = this.modifiers.maxCharge;
    }
  }

  fire(
    trigger: TriggerType,
    ctx: HookFireContext,
    filterData: TriggerFilterData = {},
  ): void {
    const { state, rng, events } = ctx;

    for (let sIdx = 0; sIdx < this.sources.length; sIdx++) {
      const src = this.sources[sIdx]!;
      for (let eIdx = 0; eIdx < src.effects.length; eIdx++) {
        const eff = src.effects[eIdx]!;
        if (eff.kind !== 'trigger' || eff.on !== trigger) continue;

        const key = `${sIdx}:${src.sourceId}#${eIdx}`;

        // Filter checks
        if (eff.filter) {
          if (eff.filter.cardType !== undefined && filterData.cardType !== eff.filter.cardType) {
            continue;
          }
          if (
            eff.filter.minHex !== undefined &&
            (filterData.enemyHexStacks ?? 0) < eff.filter.minHex
          ) {
            continue;
          }
          if (eff.filter.firstOnly && (state.hookCounters[`${key}:done`] ?? 0) > 0) {
            continue;
          }
        }

        // Interval check
        if (trigger === 'interval') {
          const every = eff.everyTicks ?? 1;
          const next = (state.hookCounters[`${key}:iv`] ?? 0) + 1;
          if (next < every) {
            state.hookCounters[`${key}:iv`] = next;
            continue;
          }
          state.hookCounters[`${key}:iv`] = 0;
        }

        // Cooldown check
        if (eff.cooldownTicks !== undefined) {
          const nextAllowed = state.hookCounters[`${key}:cd`] ?? 0;
          if (state.tick < nextAllowed) {
            continue;
          }
        }

        // everyN check
        if (eff.everyN !== undefined) {
          const count = (state.hookCounters[`${key}:n`] ?? 0) + 1;
          state.hookCounters[`${key}:n`] = count;
          if (count % eff.everyN !== 0) {
            continue;
          }
        }

        // Chance check
        if (eff.chance !== undefined && rng.next() >= eff.chance) {
          continue;
        }

        if (eff.filter?.firstOnly) {
          state.hookCounters[`${key}:done`] = 1;
        }
        if (eff.cooldownTicks !== undefined) {
          state.hookCounters[`${key}:cd`] = state.tick + eff.cooldownTicks;
        }

        events.push({ type: 'hookTriggered', sourceId: src.sourceId });
        executeCardEffects(eff.effects, {
          config: ctx.config,
          state,
          map: ctx.map,
          modifiers: this.modifiers,
          rng,
          allocUid: ctx.allocUid,
          spellCharge: state.charge,
          events,
          kills: ctx.kills,
          ...(ctx.onTowerBuilt ? { onTowerBuilt: ctx.onTowerBuilt } : {}),
          ...(ctx.onAddPower ? { onAddPower: ctx.onAddPower } : {}),
        });
      }
    }
  }
}
