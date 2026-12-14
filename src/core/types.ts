// ============================================================================
// §3.2.1 基础类型
// ============================================================================

export type CardId = string;
export type TowerId = string;
export type StructureId = string;
export type EnemyId = string;
export type RelicId = string;
export type ConsumableId = string;
export type KeeperId = string;
export type MapId = string;
export type ActId = string;
export type EventId = string;
export type PowerId = string;
export type AffixId = string;
export type CardInstance = string; // "fireball" 或升级版 "fireball+"

export type Element = 'physical' | 'fire' | 'frost' | 'lightning' | 'none';
export type CardType = 'tower' | 'spell' | 'boost' | 'trap' | 'barricade' | 'curse';
export type Rarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'curse';
export type RelicRarity = 'starter' | 'common' | 'uncommon' | 'rare' | 'shop' | 'boss' | 'forbidden';
export type TargetType = 'tile' | 'pathTile' | 'point' | 'tower' | 'none';
export type AttackType = 'single' | 'splash' | 'pulse' | 'chain' | 'aura' | 'pierce';
export type Targeting = 'first' | 'strongest' | 'none';
export type StatusKind = 'chill' | 'burn' | 'shock' | 'hex' | 'root';
export type NodeType = 'battle' | 'elite' | 'boss' | 'event' | 'shop' | 'rest' | 'treasure';
export type UnlockRule =
  | { type: 'default' }
  | { type: 'account'; level: number }
  | { type: 'mastery'; level: number }
  | { type: 'bossClear'; act: number };

export interface Vec2 {
  x: number;
  y: number;
}

export interface TileCoord {
  col: number;
  row: number;
}

// ============================================================================
// §2.7 全局数值配置（BalanceDef）
// ============================================================================

export interface BalanceDef {
  tickMs: number;
  battle: {
    energyCap: number;
    startEnergy: number;
    energyRegenTicks: number;
    buildPhaseEnergyGain: number;
    handSize: number;
    maxHand: number;
    waveDrawTicks: number;
    waveDeployCostAdd: number;
    targetingTimeScale: number;
    startSupplies: number;
    waveClearSuppliesBase: number;
    waveClearSuppliesPerWave: number;
    boostLimit: number;
    sellRefundRate: number;
    sellEnergyRefund: number;
    minCooldownTicks: number;
    levelDamageMulPerLevel: number;
    levelRangeAddPerLevel: number;
    maxCharge: number;
    chargeSpellDamagePerCharge: number;
    maxConsumables: number;
    barricadeAttackIntervalTicks: number;
    pierceHalfWidth: number;
  };
  status: {
    burn: {
      damagePerStack: number;
      intervalTicks: number;
      durationTicks: number;
      maxStacks: number;
      combustDamage?: number;
      combustRadius?: number;
    };
    shock: {
      damageTakenMul: number;
      durationTicks: number;
    };
    hex: {
      flatPerStack: number;
      maxStacks: number;
      decayTicks: number;
    };
    root: {
      bossDurationMul: number;
    };
    thermalShockMul: number;
  };
  waveGen: {
    waveBudgetBase: number;
    waveBudgetStep: number;
    maxGroups: number;
    maxGroupCount: number;
    groupDelayTicks: number;
    intervalJitter: number;
    minIntervalTicks: number;
    hpFloorGrowth: number;
    hpWaveGrowth: number;
    eliteHpMul: number;
    eliteDelayTicks: number;
    bossEscortBudgetMul: number;
    bossEscortDelayTicks: number;
    wavesByNode: {
      battle: number;
      elite: number;
      boss: number;
    };
    budgetMulByNode: {
      battle: number;
      elite: number;
      boss: number;
    };
  };
  run: {
    startEmbers: number;
    floorsPerAct: number;
    mapColumns: number;
    mapWalks: number;
    treasureFloor: number;
    restFloor: number;
    nodeWeights: {
      battle: number;
      event: number;
      elite: number;
      rest: number;
      shop: number;
    };
    eliteMinFloor: number;
    restMinFloor: number;
    restMaxFloor: number;
    shopMinFloor: number;
    restHealPct: number;
    actTransitionHealPct: number;
    cardRewardChoices: number;
    rarityWeights: {
      battle: { common: number; uncommon: number; rare: number };
      elite: { common: number; uncommon: number; rare: number };
    };
    treasureWeights: { common: number; uncommon: number; rare: number };
    emberReward: {
      battle: [number, number];
      elite: [number, number];
      boss: [number, number];
    };
    consumableDropChance: {
      battle: number;
      elite: number;
      boss: number;
    };
    shop: {
      keeperCards: number;
      neutralCards: number;
      relicCount: number;
      consumableCount: number;
      saleDiscount: number;
      cardPrice: {
        common: [number, number];
        uncommon: [number, number];
        rare: [number, number];
      };
      relicPrice: {
        common: [number, number];
        uncommon: [number, number];
        rare: [number, number];
        shop: [number, number];
      };
      consumablePrice: [number, number];
      removeBase: number;
      removeStep: number;
    };
  };
  score: {
    floor: number;
    elite: number;
    boss: number;
    win: number;
    act4Win: number;
    ascensionBonusPerLevel: number;
  };
  progression: {
    accountXpBase: number;
    accountXpStep: number;
    accountMaxLevel: number;
    masteryThresholds: number[];
    historyLimit: number;
  };
}

// ============================================================================
// §3.2.2 战斗内容定义
// ============================================================================

export type StatusApply =
  | { type: 'chill'; slowPct: number; durationTicks: number }
  | { type: 'burn'; stacks: number }
  | { type: 'shock'; durationTicks: number }
  | { type: 'hex'; stacks: number }
  | { type: 'root'; durationTicks: number };

export type TempStat =
  | 'towerDamageMul'
  | 'towerCooldownMul'
  | 'auraBonusMul'
  | 'killSupplies'
  | 'enemySpeedMul';

export type CardEffect =
  // —— 放置 ——
  | { kind: 'buildTower'; towerId: TowerId; level?: 1 | 2 | 3 }
  | { kind: 'buildStructure'; structureId: StructureId }
  // —— 伤害 ——
  | { kind: 'areaDamage'; damage: number; element: Element; radius: number; applyStatus?: StatusApply }
  | { kind: 'damageAll'; damage: number; element: Element; applyStatus?: StatusApply }
  | { kind: 'singleTarget'; damage: number; element: Element; searchRadius: number; applyStatus?: StatusApply }
  | {
      kind: 'chainDamage';
      damage: number;
      element: Element;
      chains: number;
      falloff: number;
      searchRadius: number;
      applyStatus?: StatusApply;
    }
  | { kind: 'randomHits'; hits: number; damage: number; element: Element }
  | { kind: 'consumeChargeDamage'; perCharge: number; element: Element; chains: number }
  | { kind: 'chargeScaledDamageAll'; perCharge: number; element: Element }
  | { kind: 'damageStatused'; damage: number; element: Element; status: StatusKind }
  | { kind: 'detonateHex'; perStack: number }
  | { kind: 'combustAll'; bonusPerStack: number; radius: number; retainRatio: number }
  | { kind: 'shatterFrozen'; damage: number; shredPct: number; refundEnergyOnKill: number; drawOnKill: number }
  | { kind: 'detonateAllTraps'; damageMul: number; radius: number; rootTicks: number }
  | { kind: 'shieldBash'; mul: number; radius: number }
  // —— 控制 ——
  | { kind: 'applyStatusAll'; status: StatusApply }
  | { kind: 'areaStatus'; radius: number; status: StatusApply }
  | { kind: 'spreadHex'; radius: number }
  | { kind: 'pushBack'; radius: number; distance: number; bossMul: number }
  // —— 资源 ——
  | { kind: 'gainEnergy'; amount: number }
  | { kind: 'gainSupplies'; amount: number }
  | { kind: 'gainSuppliesPct'; pct: number; max: number }
  | { kind: 'suppliesFromHex'; perStack: number }
  | { kind: 'gainCharge'; amount: number }
  | { kind: 'convertCharge'; chargeCost: number; energyGain: number }
  | { kind: 'drawCards'; count: number }
  | { kind: 'drawByType'; cardType: CardType; count: number }
  | { kind: 'returnFromDiscard'; count: number }
  | { kind: 'returnLastSpell' }
  | { kind: 'healCore'; amount: number }
  | { kind: 'shieldCore'; amount: number }
  // —— 规则修改 ——
  | { kind: 'nextSpellRepeat'; count: number }
  | { kind: 'nextCardCostReduce'; cardType: CardType; amount: number; count: number }
  | { kind: 'freeUpgrades'; count: number }
  | { kind: 'upgradeCostBattleMul'; mul: number; floor: number }
  // —— 塔目标效果（target=tower） ——
  | { kind: 'upgradeTower' }
  | { kind: 'setTowerLevel'; level: 3; damageMul: number }
  | { kind: 'towerDamageMul'; mul: number }
  | { kind: 'towerRangeAdd'; add: number }
  | { kind: 'towerCooldownMul'; mul: number }
  | { kind: 'towerOnHitStatus'; status: StatusApply }
  | { kind: 'towerMultishot'; add: number }
  | { kind: 'towerChargeScaling'; perCharge: number }
  | { kind: 'towerKillSupplies'; amount: number }
  | { kind: 'towerFortify'; damageMul: number }
  | { kind: 'towerNetwork'; perTowerBonus: number; radius: number }
  | { kind: 'towerLitBoost'; cooldownMul: number; lightRadiusAdd: number }
  | { kind: 'towerDarkSight'; darkDamageMul: number; fortify?: boolean }
  | { kind: 'towerArmorPierce'; ignoreArmorPct: number; shieldOnKill: number }
  // —— 结构物 ——
  | { kind: 'trapRecharge'; amount: number }
  | { kind: 'barricadeHeal'; amount: number }
  | { kind: 'barricadeInvuln'; durationTicks: number }
  // —— 持续 / 条件 ——
  | { kind: 'tempBuff'; stat: TempStat; value: number; durationTicks: number | 'wave'; element?: Element }
  | { kind: 'timedStrike'; everyTicks: number; durationTicks: number; damage: number; element: Element }
  | { kind: 'battlePower'; powerId: PowerId }
  | { kind: 'illuminateArea'; radius: number; durationTicks: number; level: 1 | 2 }
  | { kind: 'focusBeam'; durationTicks: number; damageMul: number }
  | { kind: 'sweepBeam'; damage: number; element: Element }
  | { kind: 'conditional'; coreHpBelowPct: number; then: CardEffect[] };

export interface CardStats {
  cost: number;
  supplyCost: number;
  effects: CardEffect[];
  exhaust: boolean;
  description: string;
}

export interface CardDef extends CardStats {
  id: CardId;
  name: string;
  type: CardType;
  rarity: Rarity;
  target: TargetType;
  pool: 'neutral' | KeeperId | 'curse';
  unplayable: boolean;
  curseEffect: 'loseEnergyOnDraw' | 'towerDamagePenaltyInHand' | 'loseEmbersAtBattleEnd' | 'none';
  upgraded: Partial<CardStats> & { description: string };
  iconFrame: number;
  unlock: UnlockRule;
}

export interface TowerAwakeningDef {
  id: string;
  name: string;
  description: string;
}

export interface TowerDef {
  id: TowerId;
  name: string;
  element: Element;
  attack: AttackType;
  damage: number;
  range: number;
  cooldownTicks: number;
  targeting: Targeting;
  hitsAir: boolean;
  splashRadius?: number;
  chainCount?: number;
  chainFalloff?: number;
  chainSearchRadius?: number;
  onHit: StatusApply[];
  critChance: number;
  critMult: number;
  upgradeCosts: [number, number];
  perLevel: {
    damageMul: number;
    rangeAdd: number;
    slowPctAdd: number;
  };
  aura?: {
    radius: number;
    damageBonus: [number, number, number];
    goldPerKill: number;
  };
  killGrowth?: {
    damagePerKill: number;
    max: number;
  };
  hexBonus?: {
    minStacks: number;
    damageMul: number;
  };
  lightRadius?: number;
  brightRadius?: number;
  awakenings?: {
    A: TowerAwakeningDef;
    B: TowerAwakeningDef;
  };
  spriteKey: string;
}

export interface StructureDef {
  id: StructureId;
  name: string;
  kind: 'trap' | 'barricade' | 'lantern';
  charges?: number;
  persistent?: {
    intervalTicks: number;
    durationTicks: number;
  };
  trigger?: {
    damage: number;
    element: Element;
    applyStatus: StatusApply[];
    pushBack?: { distance: number; bossMul: number };
  };
  hp?: number;
  thorns?: number;
  blockedDamage?: {
    damage: number;
    intervalTicks: number;
  };
  lightRadius?: number;
  brightRadius?: number;
  durationWaves?: number;
  spriteKey: string;
}

export type EnemyAbility =
  | { kind: 'flying' }
  | { kind: 'onDeathSpawn'; enemy: EnemyId; count: number }
  | { kind: 'summon'; enemy: EnemyId; count: number; everyTicks: number }
  | { kind: 'healAura'; pct: number; radius: number; everyTicks: number; includeSelf?: boolean }
  | { kind: 'shieldAura'; amount: number; radius: number; everyTicks: number; includeSelf: boolean }
  | { kind: 'burrow'; everyTicks: number; durationTicks: number }
  | { kind: 'blink'; everyTicks: number; distance: number }
  | { kind: 'disableTowers'; everyTicks: number; count: number; durationTicks: number; selection: 'random' | 'nearest' }
  | { kind: 'splitAtHp'; thresholdPct: number; enemy: EnemyId; count: number }
  | {
      kind: 'phaseImmune';
      element: Element;
      everyTicks: number;
      durationTicks: number;
      summon?: { enemy: EnemyId; count: number };
    }
  | { kind: 'sporeCloud'; radius: number; cooldownMul: number; durationTicks: number }
  | { kind: 'regen'; pct: number; everyTicks: number }
  | { kind: 'enrage'; thresholdPct: number; speedMul: number }
  | { kind: 'hitShield'; hits: number; damageMul?: number }
  | {
      kind: 'fogStalker';
      darkSpeedMul: number;
      darkShieldPer40: number;
      litSpeedMul: number;
      litVulnerableMul: number;
    }
  | {
      kind: 'chargeRam';
      speedMul: number;
      barricadeDmgMul: number;
      interruptStunTicks: number;
      interruptVulnMul: number;
    }
  | {
      kind: 'backlineAnchor';
      buffRadius: number;
      everyTicks: number;
      shieldPct: number;
      healPct: number;
      channelTicks?: number;
    }
  | {
      kind: 'bossPhases';
      phases: Array<{
        atHpPct: number;
        speedMul: number;
        spellResistMul?: number;
        summonNow?: { enemy: EnemyId; count: number };
        addAbilities: EnemyAbility[];
      }>;
    };

export interface EnemyDef {
  id: EnemyId;
  name: string;
  act: number;
  role: 'normal' | 'elite' | 'boss' | 'minion';
  hp: number;
  baseShieldPct?: number;
  speed: number;
  armor: number;
  supplies: number;
  coreDamage: number;
  attack: number;
  cost: number;
  spawnIntervalTicks: number;
  slowResist: number;
  spellResistMul: number;
  elementResist: Partial<Record<Element, number>>;
  statusImmune: StatusKind[];
  abilities: EnemyAbility[];
  size: 16 | 32;
  spriteKey: string;
  color: string;
  shape: 'blob' | 'quad' | 'wolf' | 'shell' | 'wing' | 'tall' | 'boss';
}

export interface AffixDef {
  id: AffixId;
  name: string;
  speedMul: number;
  armorAdd: number;
  spellResistMul: number;
  shieldPct: number;
  addAbilities: EnemyAbility[];
  statusImmune: StatusKind[];
  slowResistSet?: number;
}

export type SpecialTileKind = 'highground' | 'mire' | 'brazier_slot';

export interface SpecialTileDef {
  col: number;
  row: number;
  kind: SpecialTileKind;
}

export interface MapDef {
  id: MapId;
  act: number;
  kind: 'normal' | 'boss' | 'fixed';
  name: string;
  paths: TileCoord[][];
  blocked: TileCoord[];
  specialTiles?: SpecialTileDef[];
}

export interface ActDef {
  id: ActId;
  index: 1 | 2 | 3 | 4;
  name: string;
  bgm: string;
  bossBgm: string;
  palette: { ground: string; path: string };
  baseBudget: number;
  floorGrowth: number;
  hpMul: number;
  pool: Array<{ enemy: EnemyId; weight: number; minFloor: number }>;
  elitePool: Array<{ enemy: EnemyId; weight: number }>;
  bosses: EnemyId[];
  normalMaps: MapId[];
  bossMap: MapId;
  events: EventId[];
}

export interface PrologueDef {
  battles: Array<{
    map: MapId;
    coreHp: number;
    deck: CardInstance[];
    waves: WaveDef[];
    tutorialSteps: Array<{
      trigger:
        | 'start'
        | 'beamMoved'
        | 'firstCardDrawn'
        | 'firstTowerBuilt'
        | 'twoTowersBuilt'
        | 'waveStarted'
        | 'comboTriggered'
        | 'waveCleared'
        | 'towerLv3'
        | 'supplies30';
      text: string;
      highlight: string | null;
    }>;
  }>;
}

// ============================================================================
// §3.2.3 统一钩子效果（遗物 / 能力 / 誓约 / 修正）
// ============================================================================

export type TriggerType =
  | 'battleStart'
  | 'waveStart'
  | 'waveClear'
  | 'cardPlayed'
  | 'spellPlayed'
  | 'towerBuilt'
  | 'enemyKilled'
  | 'coreDamaged'
  | 'interval';

export type HookEffect =
  // —— 战斗静态修正 ——
  | { kind: 'startEnergy'; value: number }
  | { kind: 'energyCap'; value: number }
  | { kind: 'energyRegenTicks'; value: number }
  | { kind: 'startCharge'; value: number }
  | { kind: 'maxCharge'; value: number }
  | { kind: 'startSupplies'; value: number }
  | { kind: 'startShield'; value: number }
  | { kind: 'startDraw'; value: number }
  | { kind: 'maxHand'; value: number }
  | { kind: 'handSize'; value: number }
  | { kind: 'upgradeCostMul'; value: number }
  | { kind: 'elementDamageMul'; element: Element; value: number }
  | { kind: 'globalDamageMul'; value: number; when: 'always' | 'eliteOrBoss' | 'coreBelowHalf' }
  | { kind: 'level3DamageMul'; value: number }
  | { kind: 'physicalFlat'; value: number }
  | { kind: 'burnMaxStacks'; value: number }
  | { kind: 'burnNoExpire' }
  | { kind: 'chillDurationMul'; value: number }
  | { kind: 'towerRangeAdd'; value: number }
  | { kind: 'auraRadiusAdd'; value: number }
  | { kind: 'multishot'; value: number }
  | { kind: 'trapDamageMul'; value: number }
  | { kind: 'trapChargesAdd'; value: number }
  | { kind: 'barricadeHpMul'; value: number }
  | { kind: 'killSupplies'; value: number }
  | { kind: 'sellRefundRate'; value: number }
  | { kind: 'enemyHpMul'; value: number }
  | { kind: 'enemySpeedMul'; value: number }
  | { kind: 'enemySpawnStatus'; status: StatusApply }
  | { kind: 'firstWaveEnemySpeedMul'; value: number }
  | { kind: 'firstTowerBoost'; effect: CardEffect }
  | { kind: 'firstTowerCardDiscountPerWave'; value: number }
  | { kind: 'coreDamageAdd'; value: number }
  | { kind: 'permanentChill'; value: number }
  | { kind: 'spellCostDelta'; value: number }
  | { kind: 'towerCostDelta'; value: number }
  // —— 触发型 ——
  | {
      kind: 'trigger';
      on: TriggerType;
      effects: CardEffect[];
      chance?: number;
      everyN?: number;
      cooldownTicks?: number;
      everyTicks?: number;
      filter?: { cardType?: CardType; minHex?: number; firstOnly?: boolean };
    }
  // —— 远征级 ——
  | { kind: 'maxCoreHp'; value: number }
  | { kind: 'startHpPct'; value: number }
  | { kind: 'cardRewardChoices'; value: number }
  | { kind: 'upgradedRewardChance'; value: number }
  | { kind: 'shopPriceMul'; value: number }
  | { kind: 'shopItemCountDelta'; value: number }
  | { kind: 'restHealAdd'; value: number }
  | { kind: 'restHealDisabled' }
  | { kind: 'forgeCount'; value: number }
  | { kind: 'emberGainMul'; value: number }
  | { kind: 'battleEndEmbers'; value: number }
  | { kind: 'eliteEmberMul'; value: number }
  | { kind: 'freeMapMove' }
  | { kind: 'consumableDropMul'; value: number }
  | { kind: 'phoenix' }
  | { kind: 'onPickup'; heal?: number; addCurse?: CardId; embers?: number; randomRelics?: number }
  | { kind: 'eventDamageMul'; value: number }
  | { kind: 'startCurse'; card: CardId }
  | { kind: 'startRandomTraps'; count: number }
  | { kind: 'eliteAffixAdd'; value: number }
  | { kind: 'eliteWeightMul'; value: number }
  | { kind: 'bossHpMul'; value: number }
  | { kind: 'removePreBossRest' }
  | { kind: 'doubleBossAct3' }
  | { kind: 'noShops' }
  | { kind: 'allCardsUnlocked' }
  | { kind: 'unlimitedBoosts' }
  | { kind: 'unlimitedBurn' }
  | { kind: 'overloadDamagePerStack'; value: number }
  | { kind: 'beamDamageMulSet'; value: number }
  | { kind: 'beamTurnMul'; value: number }
  | { kind: 'dualAwakeningCostHp'; value: number }
  | { kind: 'darkKillRefundEnergy'; maxPerWave: number }
  | { kind: 'waveStartCoreHpLoss'; value: number }
  | { kind: 'fogTideImmuneWaves'; value: number }
  | { kind: 'fogTideStartAdd'; value: number }
  | { kind: 'darkCritAdd'; value: number }
  | { kind: 'waveClearSuppliesAdd'; value: number }
  | { kind: 'startLitBraziers' }
  | { kind: 'flyingSpeedMul'; value: number }
  | { kind: 'tideShiftSpawn' }
  | { kind: 'lightBurstOnBuild'; everyN: number; radius: number }
  | { kind: 'waveStartBeamSweep'; durationTicks: number }
  | { kind: 'lightBrazierOnUpgrade' }
  | { kind: 'noTacticalPause' }
  | { kind: 'beamWidthMul'; value: number }
  | { kind: 'fogTideStepMul'; value: number }
  | { kind: 'bossFogTideAdd'; value: number }
  | { kind: 'darkEnemyShieldPct'; value: number }
  | { kind: 'tacticalPausePerWave'; value: number }
  | { kind: 'ashFuse'; bonusSupplies: number }
  | { kind: 'plagueLantern'; radiusMul: number; waveDamage: number }
  | { kind: 'quenchPrism'; resetRadius: number }
  | { kind: 'staticRing'; extraJumps: number; hasteTicks: number }
  | { kind: 'clockworkReloader'; intervalTicks: number; critChance: number; critMult: number }
  | { kind: 'recoilWinch'; radius: number }
  | { kind: 'resonanceCoil'; chargeThreshold: number; energyGain: number; grantCard: CardId };

export interface RelicDef {
  id: RelicId;
  name: string;
  description: string;
  rarity: RelicRarity;
  tag?: 'rule' | 'stat';
  pool: 'neutral' | KeeperId;
  effects: HookEffect[];
  iconFrame: number;
  unlock: UnlockRule;
}

export interface PowerDef {
  id: PowerId;
  name: string;
  description: string;
  effects: HookEffect[];
}

export interface ConsumableDef {
  id: ConsumableId;
  name: string;
  description: string;
  target: TargetType;
  effects: CardEffect[];
  iconFrame: number;
  color: string;
  unlock: UnlockRule;
}

export interface AscensionDef {
  level: number;
  description: string;
  effects: HookEffect[];
}

export interface ModifierDef {
  id: string;
  name: string;
  description: string;
  effects: HookEffect[];
}

export interface BattleModifierDef {
  id: string;
  name: string;
  description: string;
  effects: HookEffect[];
}

// ============================================================================
// §3.2.4 守夜人、事件、解锁、成就
// ============================================================================

export interface KeeperDef {
  id: KeeperId;
  name: string;
  title: string;
  description: string;
  coreHp: number;
  starterDeck: Array<{ card: CardId; count: number }>;
  starterRelic: RelicId;
  altStarterRelic: RelicId;
  showCharge: boolean;
  color: string;
  portraitFrame: number;
  unlock: { type: 'default' } | { type: 'account'; level: number } | { type: 'bossClear'; act: number };
}

export type EventOutcome =
  | { kind: 'embers'; amount: number }
  | { kind: 'heal'; pct: number }
  | { kind: 'damage'; amount: number }
  | { kind: 'maxHp'; amount: number }
  | { kind: 'card'; card: CardId | 'randomCommon' | 'randomUncommon' | 'randomRare' }
  | { kind: 'chooseCard'; rarity: 'any' | 'rare'; count: number }
  | { kind: 'removeCard'; count: number }
  | { kind: 'upgradeCard'; count: number; random: boolean }
  | { kind: 'transformCard'; count: number }
  | { kind: 'duplicateCard' }
  | { kind: 'relic'; relic: RelicId | 'randomCommon' | 'randomUncommon' | 'randomRare' }
  | { kind: 'consumable'; consumable: ConsumableId | 'random' }
  | { kind: 'curse'; card: CardId }
  | { kind: 'battle'; nodeType: 'battle' | 'elite' }
  | { kind: 'chance'; p: number; success: EventOutcome[]; failure: EventOutcome[] };

export interface EventChoice {
  label: string;
  requires?: {
    embersAtLeast?: number;
    hpAbove?: number;
    hasCardType?: CardType;
  };
  outcomes: EventOutcome[];
  resultText: string;
}

export interface EventDef {
  id: EventId;
  title: string;
  text: string;
  acts: number[];
  choices: EventChoice[];
  unlock: UnlockRule;
}

export type UnlockToken =
  | `keeper:${string}`
  | `card:${string}`
  | `relic:${string}`
  | `consumable:${string}`
  | `event:${string}`
  | 'mode:daily'
  | 'mode:custom'
  | `cosmetic:${string}`;

export interface UnlockLevelDef {
  level: number;
  tokens: UnlockToken[];
  title: string;
}

export type AchievementCondition =
  | { kind: 'winWithKeeper'; keeper: KeeperId | 'any' }
  | { kind: 'winAscension'; level: number; keeper: KeeperId | 'any' }
  | { kind: 'reachAct'; act: number }
  | { kind: 'defeatBoss'; boss: EnemyId }
  | { kind: 'winWithDeckAtMost'; size: number }
  | { kind: 'winWithDeckAtLeast'; size: number }
  | { kind: 'winWithRelicsAtLeast'; count: number }
  | { kind: 'winWithoutRest' }
  | { kind: 'winWithoutTowerCards' }
  | { kind: 'winFullHp' }
  | { kind: 'totalKills'; count: number }
  | { kind: 'totalRuns'; count: number }
  | { kind: 'killsInBattle'; count: number }
  | { kind: 'damageInHit'; amount: number }
  | { kind: 'maxChargeReached' }
  | { kind: 'hexStacksOnEnemy'; stacks: number }
  | { kind: 'barricadeBlockedDamage'; amount: number }
  | { kind: 'suppliesInBattle'; amount: number }
  | { kind: 'trueEnding' }
  | { kind: 'accountLevel'; level: number }
  | { kind: 'masteryLevel'; level: number; keeper: KeeperId | 'any' }
  | { kind: 'codexPercent'; pct: number }
  | { kind: 'dailyCompleted'; count: number };

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  condition: AchievementCondition;
  iconFrame: number;
}

// ============================================================================
// §3.2.5 战斗运行时
// ============================================================================

export type BattlePhase = 'build' | 'wave' | 'won' | 'lost';

export interface EnemyState {
  uid: number;
  defId: EnemyId;
  elite: boolean;
  affixes: AffixId[];
  hp: number;
  maxHp: number;
  shield: number;
  armor: number;
  pathIndex: number;
  progress: number;
  pos: Vec2;
  flying: boolean;
  alive: boolean;
  speedMul: number;
  spellResistMul: number;
  slowResist: number;
  statusImmune: StatusKind[];
  chill: { pct: number; ticks: number } | null;
  burn: { stacks: number; ticks: number; nextTickIn: number; sourceTowerUid: number | null } | null;
  shockTicks: number;
  hex: { stacks: number; decayIn: number } | null;
  rootTicks: number;
  burrowedTicks: number;
  phaseImmune: { element: Element; ticks: number } | null;
  blockedBy: number | null;
  /** Wave index during which this enemy spawned (used for deferred early-call clear rewards). */
  spawnWave?: number;
  abilities: EnemyAbility[];
  abilityTimers: number[];
  phaseIndex: number;
  splitDone: boolean;
  enraged: boolean;
  /** Remaining prismatic hit-shield layers (each hit removes 1 layer and deals reduced dmg). */
  hitShield?: number;
  hitShieldMax?: number;
  /** Stagger break stun duration (cannot move or cast, takes staggerVulnMul damage). */
  staggerTicks?: number;
  staggerVulnMul?: number;
  /** Active interruptible wind-up channel (2.5s = 50t) before an elite/boss signature cast. */
  channeling?: {
    abilityIndex: number;
    abilityKind: EnemyAbility['kind'];
    ticksLeft: number;
    totalTicks: number;
  };
  /** True while a fogStalker is exposed in bright light (slowed & vulnerable). */
  litExposed?: boolean;
  /** True after a chargeRam enemy has crashed into a trap/chill/root. */
  ramBroken?: boolean;
  /** Per-enemy internal cooldown ticks (20t = 1.0s) for 8-stack Hex Collapse true damage. */
  hexCollapseCdTicks?: number;
  /** Post-stagger interrupt immunity ticks (60t for bosses) to prevent permastun. */
  staggerImmuneTicks?: number;
  /** Per-enemy knockback internal cooldown ticks (prevents multi-ballista infinite juggle softlocks). */
  knockbackCdTicks?: number;
}

export interface BoostApplied {
  cardId: CardInstance;
  effect: CardEffect;
}

export type TowerTargetMode = 'first' | 'strong' | 'weak' | 'air';

export interface TowerState {
  uid: number;
  defId: TowerId;
  tile: TileCoord;
  level: 1 | 2 | 3;
  cooldown: number;
  boosts: BoostApplied[];
  suppliesInvested: number;
  disabledTicks: number;
  disabledTotalTicks?: number;
  extinguishedTicks?: number;
  killGrowth: number;
  awakening?: 'A' | 'B' | 'AB';
  pulseCount?: number;
  shotStreak?: number;
  lastTargetUid?: number | null;
  awakeningSuppliesEarned?: number;
  awakeningDrawsUsed?: number;
  targetMode?: TowerTargetMode;
  sporeDebuff?: { cooldownMul: number; ticks: number } | null;
  spellPulseTicks?: number;
  litFocusTicks?: number;
  emberLinkShots?: number;
  chargeLinkShots?: number;
  /** Deterministic tick gate for quench_prism cooldown reset (20t ICD per tower). */
  quenchResetReadyTick?: number;
  stats: { damage: number; kills: number };
}

export type LightLevel = 0 | 1 | 2;

export interface TransientLight {
  x: number;
  y: number;
  radius: number;
  level: 1 | 2;
  remainingTicks: number;
}

export interface LightState {
  grid: LightLevel[];
  beamAngleDeg10: number;
  beamTargetDeg10: number;
  beamTurnSpeedDeg10: number;
  beamHalfAngleDeg10?: number;
  fogTideLevel: number;
  fogTideStepMul?: number;
  litBraziers: string[];
  transientLights: TransientLight[];
}

export interface StructureState {
  uid: number;
  defId: StructureId;
  tile: TileCoord;
  charges: number;
  remainingTicks: number;
  intervalIn: number;
  hp: number;
  maxHp: number;
  invulnTicks: number;
  triggeredUids: number[];
}

export interface DeckState {
  drawPile: CardInstance[];
  hand: CardInstance[];
  discardPile: CardInstance[];
  exhausted: CardInstance[];
}

export interface BattleModifiers {
  startEnergy: number;
  energyCap: number;
  energyRegenTicks: number;
  startCharge: number;
  maxCharge: number;
  startSupplies: number;
  startShield: number;
  startDraw: number;
  maxHand: number;
  handSize: number;
  upgradeCostMul: number;
  elementDamageMul: Record<Element, number>;
  globalDamageMul: { always: number; eliteOrBoss: number; coreBelowHalf: number };
  level3DamageMul: number;
  physicalFlat: number;
  burnMaxStacks: number;
  burnNoExpire: boolean;
  chillDurationMul: number;
  towerRangeAdd: number;
  auraRadiusAdd: number;
  multishot: number;
  trapDamageMul: number;
  trapChargesAdd: number;
  barricadeHpMul: number;
  killSupplies: number;
  sellRefundRate: number;
  enemyHpMul: number;
  enemySpeedMul: number;
  enemySpawnStatus: StatusApply[];
  firstWaveEnemySpeedMul: number;
  firstTowerBoost: CardEffect[];
  firstTowerCardDiscountPerWave: number;
  coreDamageAdd: number;
  permanentChill: number;
  spellCostDelta: number;
  towerCostDelta: number;
  waveDeployCostAdd: number;
  unlimitedBoosts: boolean;
  unlimitedBurn: boolean;
  overloadDamagePerStack: number;
  beamDamageMul: number;
  beamTurnMul: number;
  dualAwakeningCostHp: number;
  darkKillRefundEnergyMax: number;
  waveStartCoreHpLoss: number;
  fogTideImmuneWaves: number;
  fogTideStartAdd: number;
  darkCritAdd: number;
  waveClearSuppliesAdd: number;
  startLitBraziers: boolean;
  flyingSpeedMul: number;
  tideShiftSpawn: boolean;
  lightBurstOnBuildEveryN: number;
  lightBurstOnBuildRadius: number;
  waveStartBeamSweepTicks: number;
  lightBrazierOnUpgrade: boolean;
  noTacticalPause: boolean;
  beamWidthMul: number;
  fogTideStepMul: number;
  bossFogTideAdd: number;
  darkEnemyShieldPct: number;
  tacticalPausePerWave: number | null;
  ashFuseSupplies: number;
  plagueLanternRadiusMul: number;
  plagueLanternWaveDamage: number;
  quenchPrismResetRadius: number;
  staticRingExtraJumps: number;
  staticRingHasteTicks: number;
  clockworkReloaderTicks: number;
  clockworkTrapCritChance: number;
  clockworkTrapCritMult: number;
  recoilWinchRadius: number;
  resonanceCoilThreshold: number;
  resonanceCoilEnergyGain: number;
  resonanceCoilGrantCard: CardId | null;
}

export interface BattleStats {
  ticks: number;
  kills: number;
  leaks: number;
  cardsPlayed: number;
  spellsPlayed: number;
  towerCardsPlayed: number;
  suppliesEarned: number;
  maxSupplies: number;
  energySpent: number;
  wavesCleared: number;
  maxHit: number;
  maxChargeReached: number;
  maxHexOnEnemy: number;
  barricadeDamageTaken: number;
  damageByTower: Record<TowerId, number>;
  damageBySpell: number;
  damageByStructure: number;
  coreDamageTaken: number;
  tacticalPauses?: number;
}

export interface BattleState {
  phase: BattlePhase;
  waveIndex: number;
  totalWaves: number;
  tick: number;
  coreHp: number;
  maxCoreHp: number;
  shield: number;
  supplies: number;
  energy: number;
  energyCap: number;
  charge: number;
  maxCharge: number;
  deck: DeckState;
  consumables: (ConsumableId | null)[];
  towers: TowerState[];
  structures: StructureState[];
  enemies: EnemyState[];
  temps: Array<{ stat: TempStat; value: number; ticks: number | 'wave'; element?: Element }>;
  strikes: Array<{ everyTicks: number; in: number; ticks: number; damage: number; element: Element }>;
  powers: PowerId[];
  pendingSpellRepeats: number;
  costReductions: Array<{ cardType: CardType; amount: number; count: number }>;
  freeUpgrades: number;
  upgradeCostBattleMul: number;
  firstTowerBuilt: boolean;
  towerCardsThisWave: number;
  hookCounters: Record<string, number>;
  energyTimer: number;
  drawTimer: number;
  phoenixAvailable: boolean;
  phoenixUsed: boolean;
  light: LightState;
  beamFocusTicks?: number;
  beamFocusDamageMul?: number;
  darkKillEnergyRefundsThisWave?: number;
  battleModifierId?: string | null;
  /** Waves called early whose clear reward is deferred until their residual enemies are cleared. */
  pendingWaveClearWaves?: number[];
  /** Remaining tactical pause charges in the current wave (null = unlimited, e.g. prologue). */
  tacticalPausesRemainingThisWave?: number | null;
  overloadedReady?: boolean;
  resonanceChargeSpent?: number;
  resonanceCoilProcsThisWave?: number;
  clockworkTimer?: number;
  lastSpellPlayed: CardInstance | null;
  stats: BattleStats;
}

export interface SpawnGroup {
  enemy: EnemyId;
  count: number;
  intervalTicks: number;
  delayTicks: number;
  spawn: number;
  elite?: { affixes: AffixId[] };
  hpMul?: number;
}

export interface WaveDef {
  groups: SpawnGroup[];
}

export interface BattleInit {
  seed: number;
  map: MapDef;
  mirrored: boolean;
  waves: WaveDef[];
  nodeType: 'battle' | 'elite' | 'boss' | 'prologue';
  act: number;
  floor: number;
  coreHp: number;
  maxCoreHp: number;
  deck: CardInstance[];
  consumables: (ConsumableId | null)[];
  hooks: Array<{ sourceId: string; effects: HookEffect[] }>;
  phoenixAvailable: boolean;
  battleModifierId?: string | null;
}

export interface BattleOutcome {
  result: 'won' | 'lost';
  coreHp: number;
  consumables: (ConsumableId | null)[];
  phoenixUsed: boolean;
  stats: BattleStats;
  enemiesSeen: EnemyId[];
  killedBy: EnemyId | null;
  embersPenalty: number;
}

export interface BattleCheckpoint {
  state: BattleState;
  rngState: number;
  nextUid: number;
  spawnCursor: number;
  enemiesSeen?: EnemyId[];
  dataVersion?: number;
}

// ============================================================================
// §3.2.6 命令、结果与事件
// ============================================================================

export type CardTarget =
  | { kind: 'tile'; col: number; row: number }
  | { kind: 'pathTile'; col: number; row: number }
  | { kind: 'point'; x: number; y: number }
  | { kind: 'tower'; uid: number };

export type BattleCommand =
  | { type: 'playCard'; handIndex: number; target?: CardTarget }
  | { type: 'cycleCard'; handIndex: number }
  | { type: 'useConsumable'; slot: number; target?: CardTarget }
  | { type: 'upgradeTower'; uid: number; branch?: 'A' | 'B' }
  | { type: 'sellTower'; uid: number }
  | { type: 'setTowerTargetMode'; uid: number; mode: TowerTargetMode }
  | { type: 'aimBeam'; targetAngleDeg10: number }
  | { type: 'startWave' }
  | { type: 'callNextWaveEarly' };

export type CommandErrorCode =
  | 'WRONG_PHASE'
  | 'INVALID_HAND_INDEX'
  | 'INVALID_SLOT'
  | 'NOT_ENOUGH_ENERGY'
  | 'NOT_ENOUGH_SUPPLIES'
  | 'INVALID_TARGET'
  | 'TILE_NOT_BUILDABLE'
  | 'TILE_NOT_PATH'
  | 'TILE_OCCUPIED'
  | 'TILE_DARK'
  | 'TOWER_NOT_FOUND'
  | 'MAX_LEVEL'
  | 'BOOST_LIMIT'
  | 'NO_ENEMY_IN_RANGE'
  | 'NO_CHARGE'
  | 'UNPLAYABLE'
  | 'CANNOT_CALL_EARLY'
  | 'NO_CARDS_TO_CYCLE';

export type CommandResult = { ok: true; events: SimEvent[] } | { ok: false; error: CommandErrorCode };

export type SimEvent =
  | { type: 'phaseChanged'; from: BattlePhase; to: BattlePhase }
  | { type: 'waveStarted'; waveIndex: number; total: number }
  | { type: 'waveCleared'; waveIndex: number; bonusSupplies: number }
  | {
      type: 'enemySpawned';
      uid: number;
      defId: EnemyId;
      pos: Vec2;
      boss: boolean;
      elite: boolean;
      flying: boolean;
      affixes: AffixId[];
    }
  | {
      type: 'enemyDamaged';
      uid: number;
      amount: number;
      shieldAbsorbed: number;
      element: Element;
      crit: boolean;
      pos: Vec2;
      source: 'tower' | 'spell' | 'structure' | 'burn' | 'thorns';
      /** Elemental or synergy reaction that amplified or triggered this hit. */
      reaction?: 'thermalShock' | 'combust' | 'shockArc' | 'hexCollapse' | 'trapChain' | 'overload';
    }
  | {
      type: 'comboReaction';
      kind:
        | 'combust'
        | 'thermalShock'
        | 'shockArc'
        | 'hexPlague'
        | 'trapChain'
        | 'overloadVolley'
        | 'spellPulse'
        | 'hitShieldBreak'
        | 'staggerBreak'
        | 'ramCrash'
        | 'fogExpose';
      pos: Vec2;
      fromPos?: Vec2;
      radius?: number;
      amount?: number;
      comboChain?: number;
    }
  | { type: 'enemyKilled'; uid: number; defId: EnemyId; pos: Vec2; supplies: number }
  | { type: 'enemyLeaked'; uid: number; coreDamage: number }
  | {
      type: 'enemyAbility';
      uid: number;
      ability: EnemyAbility['kind'];
      pos: Vec2;
      element?: Element;
      radius?: number;
      targetPositions?: Vec2[];
    }
  | { type: 'enemyImmune'; uid: number; element: Element; pos: Vec2 }
  | { type: 'enemyHealed'; uid: number; amount: number; pos: Vec2 }
  | { type: 'bossPhase'; uid: number; phaseIndex: number }
  | { type: 'statusApplied'; uid: number; status: StatusKind }
  | { type: 'towerFired'; towerUid: number; defId: TowerId; from: Vec2; targets: Vec2[] }
  | { type: 'towerBuilt'; uid: number; defId: TowerId; tile: TileCoord }
  | { type: 'towerUpgraded'; uid: number; level: 2 | 3 }
  | { type: 'towerSold'; uid: number; refund: number }
  | { type: 'towerBoosted'; uid: number; cardId: CardInstance }
  | { type: 'towerDisabled'; uid: number; ticks: number }
  | { type: 'structurePlaced'; uid: number; defId: StructureId; tile: TileCoord }
  | { type: 'structureTriggered'; uid: number; targetUid: number }
  | { type: 'structureDamaged'; uid: number; hp: number }
  | { type: 'structureRemoved'; uid: number; reason: 'depleted' | 'destroyed' | 'expired' }
  | { type: 'cardPlayed'; card: CardInstance; target?: CardTarget }
  | { type: 'spellCast'; card: CardInstance; pos: Vec2 | null; radius: number; element: Element }
  | { type: 'consumableUsed'; id: ConsumableId; slot: number }
  | { type: 'cardDrawn'; card: CardInstance }
  | { type: 'resourceChanged'; resource: 'supplies' | 'energy' | 'charge' | 'shield'; value: number; delta: number }
  | { type: 'coreDamaged'; hp: number; amount: number; absorbed: number }
  | { type: 'coreHealed'; hp: number; amount: number }
  | { type: 'hookTriggered'; sourceId: string }
  | { type: 'lightChanged'; beamAngleDeg10: number; fogTideLevel: number }
  | { type: 'phoenixRevive'; hp: number }
  | { type: 'battleEnded'; outcome: BattleOutcome };

// ============================================================================
// §3.2.7 远征与存档
// ============================================================================

export interface MapNode {
  id: string;
  floor: number;
  col: number;
  type: NodeType;
  next: string[];
  battleModifierId?: string;
}

export interface RunMap {
  act: number;
  nodes: MapNode[];
}

export type PendingNode =
  | {
      kind: 'battle';
      nodeId: string;
      nodeType: 'battle' | 'elite' | 'boss';
      checkpoint: BattleCheckpoint | null;
      fromEvent: EventId | null;
    }
  | {
      kind: 'reward';
      nodeId: string;
      embers: number;
      cards: CardInstance[];
      relics: RelicId[];
      relicIsChoice: boolean;
      consumable: ConsumableId | null;
      claimed: { embers: boolean; card: boolean; relic: boolean; consumable: boolean };
      rerollsUsed?: number;
      isAnchorReward?: boolean;
      sourceNodeType?: 'battle' | 'elite' | 'boss';
    }
  | {
      kind: 'shop';
      nodeId: string;
      cards: Array<{ card: CardInstance; price: number; sold: boolean; onSale?: boolean }>;
      relics: Array<{ relic: RelicId; price: number; sold: boolean }>;
      consumables: Array<{ id: ConsumableId; price: number; sold: boolean }>;
      removeUsed: boolean;
    }
  | {
      kind: 'event';
      nodeId: string;
      eventId: EventId;
      resolved: boolean;
      resultText: string | null;
    }
  | { kind: 'rest'; nodeId: string; done: boolean }
  | { kind: 'treasure'; nodeId: string; relic: RelicId; relicChoices?: RelicId[]; claimed: boolean }
  | { kind: 'act4Choice' };

export interface RunStats {
  floorsClimbed: number;
  elitesKilled: number;
  bossesKilled: EnemyId[];
  battles: number;
  kills: number;
  restsUsed: number;
  cardsAdded: number;
  maxHit: number;
  maxCharge: number;
  maxHex: number;
  barricadeDamage: number;
  maxSuppliesInBattle: number;
  maxKillsInBattle: number;
  towerCardsPlayed: number;
  playTicks: number;
  tookDamage: boolean;
}

export interface RunSave {
  seed: number;
  keeper: KeeperId;
  ascension: number;
  mode: 'standard' | 'daily' | 'custom';
  modifiers: string[];
  act: number;
  map: RunMap;
  position: string | null;
  visited: string[];
  hp: number;
  maxHp: number;
  embers: number;
  deck: CardInstance[];
  relics: Array<{ id: RelicId; counter: number; used: boolean }>;
  consumables: (ConsumableId | null)[];
  removeCount: number;
  seenEvents: EventId[];
  act4Unlocked: boolean;
  inAct4: boolean;
  pending: PendingNode | null;
  stats: RunStats;
  startedAt: number;
}

export interface RunSummary {
  seed: number;
  keeper: KeeperId;
  ascension: number;
  mode: RunSave['mode'];
  result: 'won' | 'lost' | 'abandoned' | 'trueEnding';
  act: number;
  floor: number;
  score: number;
  deck: CardInstance[];
  relics: RelicId[];
  endedAt: number;
  killedBy: EnemyId | null;
  stats: RunStats;
}

export interface Settings {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  fullscreen: boolean;
  defaultSpeed: 0.5 | 1 | 2;
  screenShake: boolean;
  showDamageNumbers: boolean;
  locale?: 'zh-CN' | 'en-US';
  colorblindMode?: boolean;
  largeText?: boolean;
  autoSortHand?: boolean;
}

export interface ProfileV3 {
  version: 3;
  createdAt: number;
  updatedAt: number;
  settings: Settings;
  account: { level: number; xp: number };
  keepers: Record<
    KeeperId,
    { masteryXp: number; maxAscension: number; wins: number; runs: number; bestScore: number }
  >;
  unlocks: UnlockToken[];
  codex: {
    cardsSeen: CardId[];
    cardsOwned: CardId[];
    relicsSeen: RelicId[];
    relicsOwned: RelicId[];
    enemies: EnemyId[];
    events: EventId[];
    consumables: ConsumableId[];
  };
  achievements: Record<string, number>;
  history: RunSummary[];
  daily: Record<string, number>;
  prologueDone: boolean;
  act4Unlocked: boolean;
  trueEndingSeen: boolean;
  totals: {
    runs: number;
    wins: number;
    kills: number;
    playTimeSec: number;
    dailyCompleted: number;
  };
  run: RunSave | null;
}

export type ProfileV2 = ProfileV3;
