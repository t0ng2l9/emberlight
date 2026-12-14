import type {
  BalanceDef,
  BattleModifiers,
  Element,
  EnemyDef,
  EnemyState,
} from '../types';

export interface DamageParams {
  base: number;
  element: Element;
  source: 'tower' | 'spell' | 'structure' | 'burn' | 'thorns';
  target: EnemyState;
  targetDef: EnemyDef;
  balance: BalanceDef;
  modifiers: BattleModifiers;
  coreHp: number;
  maxCoreHp: number;
  charge?: number;
  isCrit?: boolean;
  critMult?: number;
  towerLevelMul?: number;
  boostDamageMul?: number;
  auraBonus?: number;
  networkMul?: number;
  hexBonusMul?: number;
  tempDamageMul?: number;
  towerLevel3Mul?: number;
  towerPenaltyMul?: number;
  litMul?: number;
  fogDR?: number;
  ignoreArmor?: boolean;
  ignoreArmorPct?: number;
}

export interface DamageResult {
  hpLost: number;
  shieldAbsorbed: number;
  total: number;
  killed: boolean;
  /** True when fire damage landed on a chilled target (thermal shock applied). */
  thermalShock: boolean;
  /** True when damage was negated by phase immunity or 0x elemental resistance. */
  immune: boolean;
  /** True when >=8 hex stacks triggered 6% maxHp true damage shadow collapse. */
  hexCollapse?: boolean;
  /** True when this hit broke the final prismatic hit-shield layer on the target. */
  hitShieldBroken?: boolean;
}

export function createDefaultBattleModifiers(balance: BalanceDef): BattleModifiers {
  return {
    startEnergy: balance.battle.startEnergy,
    energyCap: balance.battle.energyCap,
    energyRegenTicks: balance.battle.energyRegenTicks,
    startCharge: 0,
    maxCharge: balance.battle.maxCharge,
    startSupplies: balance.battle.startSupplies,
    startShield: 0,
    startDraw: 0,
    maxHand: balance.battle.maxHand,
    handSize: balance.battle.handSize,
    upgradeCostMul: 1,
    elementDamageMul: {
      physical: 1,
      fire: 1,
      frost: 1,
      lightning: 1,
      none: 1,
    },
    globalDamageMul: {
      always: 1,
      eliteOrBoss: 1,
      coreBelowHalf: 1,
    },
    level3DamageMul: 1,
    physicalFlat: 0,
    burnMaxStacks: 0,
    burnNoExpire: false,
    chillDurationMul: 1,
    towerRangeAdd: 0,
    auraRadiusAdd: 0,
    multishot: 0,
    trapDamageMul: 1,
    trapChargesAdd: 0,
    barricadeHpMul: 1,
    killSupplies: 0,
    sellRefundRate: balance.battle.sellRefundRate,
    enemyHpMul: 1,
    enemySpeedMul: 1,
    enemySpawnStatus: [],
    firstWaveEnemySpeedMul: 1,
    firstTowerBoost: [],
    firstTowerCardDiscountPerWave: 0,
    coreDamageAdd: 0,
    permanentChill: 0,
    spellCostDelta: 0,
    towerCostDelta: 0,
    waveDeployCostAdd: balance.battle.waveDeployCostAdd,
    unlimitedBoosts: false,
    unlimitedBurn: false,
    overloadDamagePerStack: 0.1,
    beamDamageMul: 1.25,
    beamTurnMul: 1,
    dualAwakeningCostHp: 0,
    darkKillRefundEnergyMax: 0,
    waveStartCoreHpLoss: 0,
    fogTideImmuneWaves: 0,
    fogTideStartAdd: 0,
    darkCritAdd: 0,
    waveClearSuppliesAdd: 0,
    startLitBraziers: false,
    flyingSpeedMul: 1,
    tideShiftSpawn: false,
    lightBurstOnBuildEveryN: 0,
    lightBurstOnBuildRadius: 0,
    waveStartBeamSweepTicks: 0,
    lightBrazierOnUpgrade: false,
    noTacticalPause: false,
    beamWidthMul: 1,
    fogTideStepMul: 1,
    bossFogTideAdd: 0,
    darkEnemyShieldPct: 0,
    tacticalPausePerWave: 2,
    ashFuseSupplies: 0,
    plagueLanternRadiusMul: 1,
    plagueLanternWaveDamage: 0,
    quenchPrismResetRadius: 0,
    staticRingExtraJumps: 0,
    staticRingHasteTicks: 0,
    clockworkReloaderTicks: 0,
    clockworkTrapCritChance: 0,
    clockworkTrapCritMult: 2,
    recoilWinchRadius: 0,
    resonanceCoilThreshold: 0,
    resonanceCoilEnergyGain: 0,
    resonanceCoilGrantCard: null,
  };
}

export function applyDamage(params: DamageParams): DamageResult {
  const {
    base,
    element,
    source,
    target,
    targetDef,
    balance,
    modifiers,
    coreHp,
    maxCoreHp,
    charge = 0,
    isCrit = false,
    critMult = 1,
    towerLevelMul = 1,
    boostDamageMul = 1,
    auraBonus = 0,
    networkMul = 1,
    hexBonusMul = 1,
    tempDamageMul = 1,
    towerLevel3Mul = 1,
    towerPenaltyMul = 1,
    litMul = 1,
    fogDR = 1,
    ignoreArmor = false,
    ignoreArmorPct = 0,
  } = params;

  if (!target.alive || target.burrowedTicks > 0) {
    return { hpLost: 0, shieldAbsorbed: 0, total: 0, killed: false, thermalShock: false, immune: false };
  }

  const isPhaseImmune = target.phaseImmune !== null && target.phaseImmune.element === element;
  const elemResist = isPhaseImmune ? 0 : (targetDef.elementResist[element] ?? 1);
  if (isPhaseImmune || elemResist <= 0) {
    return { hpLost: 0, shieldAbsorbed: 0, total: 0, killed: false, thermalShock: false, immune: true };
  }

  let relicGlobalMul = modifiers.globalDamageMul.always;
  if (target.elite || targetDef.role === 'boss') {
    relicGlobalMul *= modifiers.globalDamageMul.eliteOrBoss;
  }
  if (maxCoreHp > 0 && coreHp < maxCoreHp * 0.5) {
    relicGlobalMul *= modifiers.globalDamageMul.coreBelowHalf;
  }

  // Exact multiplier order per SPEC §2.2.7
  let raw = base;
  if (source === 'tower') {
    raw *=
      towerLevelMul *
      boostDamageMul *
      (1 + auraBonus) *
      networkMul *
      hexBonusMul *
      tempDamageMul *
      towerLevel3Mul *
      towerPenaltyMul;
  }
  raw *= litMul;
  raw *= modifiers.elementDamageMul[element] * relicGlobalMul;

  if (source === 'spell') {
    // CR-07 Charge Overload: >=10 stacks uses overloadDamagePerStack (+10%, or +15% with overdrive_core)
    const perCharge =
      charge >= 10
        ? modifiers.overloadDamagePerStack
        : balance.battle.chargeSpellDamagePerCharge;
    raw *= (1 + perCharge * charge) * target.spellResistMul;
  }
  if (source === 'structure') {
    raw *= modifiers.trapDamageMul;
  }
  if (isCrit) {
    raw *= critMult;
  }
  if (target.shockTicks > 0) {
    raw *= balance.status.shock.damageTakenMul;
  }
  if ((target.staggerTicks ?? 0) > 0 && (target.staggerVulnMul ?? 1) > 1) {
    raw *= target.staggerVulnMul!;
  }
  if (target.litExposed) {
    const fogAb = target.abilities.find((a) => a.kind === 'fogStalker');
    if (fogAb && fogAb.kind === 'fogStalker') {
      raw *= fogAb.litVulnerableMul;
    }
  }
  const thermalShock = element === 'fire' && source !== 'burn' && target.chill !== null;
  if (thermalShock) {
    const burnStacksForThermal = target.burn ? target.burn.stacks : 0;
    const thermalMul = balance.status.thermalShockMul + burnStacksForThermal * 0.12;
    raw *= thermalMul;
    // Thermal shock shatters 50% of active shield & armor on impact
    if (target.shield > 0) {
      target.shield = Math.floor(target.shield * 0.5);
    }
    if (target.armor > 0) {
      target.armor = Math.floor(target.armor * 0.5);
    }
    // Without quench_prism, thermal shock consumes chill so fire cannot infinitely re-trigger
    if (modifiers.quenchPrismResetRadius <= 0) {
      target.chill = null;
    }
  }
  raw *= fogDR;
  raw *= elemResist;

  if (element === 'physical') {
    const preArmor = raw + modifiers.physicalFlat;
    const effIgnorePct = ignoreArmor ? 1 : Math.min(1, Math.max(0, ignoreArmorPct));
    const armorRed = target.armor * (1 - effIgnorePct);
    const minFloor = Math.max(1, Math.ceil(preArmor * 0.25));
    raw = Math.max(minFloor, preArmor - armorRed);
  }
  const hexStacks = target.hex ? target.hex.stacks : 0;
  raw = raw + hexStacks * balance.status.hex.flatPerStack;

  // Prismatic Hit-Shield: reduces impact by 80%; direct hits strip 1 layer, burn DoT takes reduced damage without stripping
  let hitShieldBroken = false;
  if ((target.hitShield ?? 0) > 0) {
    const hsAb = target.abilities.find((a) => a.kind === 'hitShield');
    const hsMul = hsAb && hsAb.kind === 'hitShield' ? (hsAb.damageMul ?? 0.2) : 0.2;
    raw = Math.max(1, raw * hsMul);
    if (source !== 'burn') {
      target.hitShield = target.hitShield! - 1;
      if (target.hitShield <= 0) {
        target.hitShield = 0;
        hitShieldBroken = true;
        target.staggerTicks = Math.max(target.staggerTicks ?? 0, 10);
      }
    }
  }

  // 8-stack Hex Collapse: +6% maxHp true damage with per-enemy 20t (1.0s) ICD, applied after hitShield reduction
  let hexCollapse = false;
  if (
    hexStacks >= 8 &&
    source !== 'burn' &&
    source !== 'thorns' &&
    (target.hexCollapseCdTicks ?? 0) <= 0
  ) {
    raw += Math.max(4, Math.round(target.maxHp * 0.06));
    target.hexCollapseCdTicks = 20;
    hexCollapse = true;
  }

  const final =
    element === 'physical' ? Math.max(1, Math.round(raw)) : Math.max(0, Math.round(raw));

  const shieldAbsorbed = Math.min(target.shield, final);
  target.shield -= shieldAbsorbed;
  const remaining = final - shieldAbsorbed;
  const hpLost = Math.min(target.hp, remaining);
  target.hp -= hpLost;

  const killed = target.hp <= 0;
  if (killed) {
    target.hp = 0;
    target.alive = false;
  }

  return {
    hpLost,
    shieldAbsorbed,
    total: final,
    killed,
    thermalShock: thermalShock && final > 0,
    immune: false,
    ...(hexCollapse && final > 0 ? { hexCollapse: true } : {}),
    ...(hitShieldBroken ? { hitShieldBroken: true } : {}),
  };
}
