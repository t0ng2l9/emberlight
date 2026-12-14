import { z } from 'zod';

const elementSchema = z.enum(['physical', 'fire', 'frost', 'lightning', 'none']);
const cardTypeSchema = z.enum(['tower', 'spell', 'boost', 'trap', 'barricade', 'curse']);
const raritySchema = z.enum(['starter', 'common', 'uncommon', 'rare', 'curse']);
const relicRaritySchema = z.enum(['starter', 'common', 'uncommon', 'rare', 'shop', 'boss', 'forbidden']);
const targetTypeSchema = z.enum(['tile', 'pathTile', 'point', 'tower', 'none']);
const attackTypeSchema = z.enum(['single', 'splash', 'pulse', 'chain', 'aura', 'pierce']);
const targetingSchema = z.enum(['first', 'strongest', 'none']);
const statusKindSchema = z.enum(['chill', 'burn', 'shock', 'hex', 'root']);
const triggerTypeSchema = z.enum([
  'battleStart',
  'waveStart',
  'waveClear',
  'cardPlayed',
  'spellPlayed',
  'towerBuilt',
  'enemyKilled',
  'coreDamaged',
  'interval',
]);

const unlockRuleSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('default') }).strict(),
  z.object({ type: z.literal('account'), level: z.number().int().min(1) }).strict(),
  z.object({ type: z.literal('mastery'), level: z.number().int().min(1) }).strict(),
  z.object({ type: z.literal('bossClear'), act: z.number().int().min(1) }).strict(),
]);

const tileCoordSchema = z
  .object({
    col: z.number().int(),
    row: z.number().int(),
  })
  .strict();

export const statusApplySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('chill'), slowPct: z.number().min(0).max(1), durationTicks: z.number().int().positive() }).strict(),
  z.object({ type: z.literal('burn'), stacks: z.number().int().positive() }).strict(),
  z.object({ type: z.literal('shock'), durationTicks: z.number().int().positive() }).strict(),
  z.object({ type: z.literal('hex'), stacks: z.number().int().positive() }).strict(),
  z.object({ type: z.literal('root'), durationTicks: z.number().int().positive() }).strict(),
]);

const tempStatSchema = z.enum([
  'towerDamageMul',
  'towerCooldownMul',
  'auraBonusMul',
  'killSupplies',
  'enemySpeedMul',
]);

type CardEffectInput =
  | { kind: 'buildTower'; towerId: string; level?: 1 | 2 | 3 }
  | { kind: 'buildStructure'; structureId: string }
  | { kind: 'areaDamage'; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; radius: number; applyStatus?: z.infer<typeof statusApplySchema> }
  | { kind: 'damageAll'; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; applyStatus?: z.infer<typeof statusApplySchema> }
  | { kind: 'singleTarget'; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; searchRadius: number; applyStatus?: z.infer<typeof statusApplySchema> }
  | { kind: 'chainDamage'; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; chains: number; falloff: number; searchRadius: number; applyStatus?: z.infer<typeof statusApplySchema> }
  | { kind: 'randomHits'; hits: number; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' }
  | { kind: 'consumeChargeDamage'; perCharge: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; chains: number }
  | { kind: 'chargeScaledDamageAll'; perCharge: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' }
  | { kind: 'damageStatused'; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; status: 'chill' | 'burn' | 'shock' | 'hex' | 'root' }
  | { kind: 'detonateHex'; perStack: number }
  | { kind: 'combustAll'; bonusPerStack: number; radius: number; retainRatio: number }
  | { kind: 'shatterFrozen'; damage: number; shredPct: number; refundEnergyOnKill: number; drawOnKill: number }
  | { kind: 'detonateAllTraps'; damageMul: number; radius: number; rootTicks: number }
  | { kind: 'shieldBash'; mul: number; radius: number }
  | { kind: 'applyStatusAll'; status: z.infer<typeof statusApplySchema> }
  | { kind: 'areaStatus'; radius: number; status: z.infer<typeof statusApplySchema> }
  | { kind: 'spreadHex'; radius: number }
  | { kind: 'pushBack'; radius: number; distance: number; bossMul: number }
  | { kind: 'gainEnergy'; amount: number }
  | { kind: 'gainSupplies'; amount: number }
  | { kind: 'gainSuppliesPct'; pct: number; max: number }
  | { kind: 'suppliesFromHex'; perStack: number }
  | { kind: 'gainCharge'; amount: number }
  | { kind: 'convertCharge'; chargeCost: number; energyGain: number }
  | { kind: 'drawCards'; count: number }
  | { kind: 'drawByType'; cardType: 'tower' | 'spell' | 'boost' | 'trap' | 'barricade' | 'curse'; count: number }
  | { kind: 'returnFromDiscard'; count: number }
  | { kind: 'returnLastSpell' }
  | { kind: 'healCore'; amount: number }
  | { kind: 'shieldCore'; amount: number }
  | { kind: 'nextSpellRepeat'; count: number }
  | { kind: 'nextCardCostReduce'; cardType: 'tower' | 'spell' | 'boost' | 'trap' | 'barricade' | 'curse'; amount: number; count: number }
  | { kind: 'freeUpgrades'; count: number }
  | { kind: 'upgradeCostBattleMul'; mul: number; floor: number }
  | { kind: 'upgradeTower' }
  | { kind: 'setTowerLevel'; level: 3; damageMul: number }
  | { kind: 'towerDamageMul'; mul: number }
  | { kind: 'towerRangeAdd'; add: number }
  | { kind: 'towerCooldownMul'; mul: number }
  | { kind: 'towerOnHitStatus'; status: z.infer<typeof statusApplySchema> }
  | { kind: 'towerMultishot'; add: number }
  | { kind: 'towerChargeScaling'; perCharge: number }
  | { kind: 'towerKillSupplies'; amount: number }
  | { kind: 'towerFortify'; damageMul: number }
  | { kind: 'towerNetwork'; perTowerBonus: number; radius: number }
  | { kind: 'towerLitBoost'; cooldownMul: number; lightRadiusAdd: number }
  | { kind: 'towerDarkSight'; darkDamageMul: number; fortify?: boolean }
  | { kind: 'towerArmorPierce'; ignoreArmorPct: number; shieldOnKill: number }
  | { kind: 'trapRecharge'; amount: number }
  | { kind: 'barricadeHeal'; amount: number }
  | { kind: 'barricadeInvuln'; durationTicks: number }
  | { kind: 'tempBuff'; stat: 'towerDamageMul' | 'towerCooldownMul' | 'auraBonusMul' | 'killSupplies' | 'enemySpeedMul'; value: number; durationTicks: number | 'wave'; element?: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' }
  | { kind: 'timedStrike'; everyTicks: number; durationTicks: number; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' }
  | { kind: 'battlePower'; powerId: string }
  | { kind: 'illuminateArea'; radius: number; durationTicks: number; level: 1 | 2 }
  | { kind: 'focusBeam'; durationTicks: number; damageMul: number }
  | { kind: 'sweepBeam'; damage: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' }
  | { kind: 'conditional'; coreHpBelowPct: number; then: CardEffectInput[] };

export const cardEffectSchema: z.ZodType<CardEffectInput> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('buildTower'), towerId: z.string().min(1), level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional() }).strict(),
    z.object({ kind: z.literal('buildStructure'), structureId: z.string().min(1) }).strict(),
    z.object({ kind: z.literal('areaDamage'), damage: z.number(), element: elementSchema, radius: z.number().positive(), applyStatus: statusApplySchema.optional() }).strict(),
    z.object({ kind: z.literal('damageAll'), damage: z.number(), element: elementSchema, applyStatus: statusApplySchema.optional() }).strict(),
    z.object({ kind: z.literal('singleTarget'), damage: z.number(), element: elementSchema, searchRadius: z.number().positive(), applyStatus: statusApplySchema.optional() }).strict(),
    z.object({ kind: z.literal('chainDamage'), damage: z.number(), element: elementSchema, chains: z.number().int().positive(), falloff: z.number().positive(), searchRadius: z.number().positive(), applyStatus: statusApplySchema.optional() }).strict(),
    z.object({ kind: z.literal('randomHits'), hits: z.number().int().positive(), damage: z.number(), element: elementSchema }).strict(),
    z.object({ kind: z.literal('consumeChargeDamage'), perCharge: z.number(), element: elementSchema, chains: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('chargeScaledDamageAll'), perCharge: z.number(), element: elementSchema }).strict(),
    z.object({ kind: z.literal('damageStatused'), damage: z.number(), element: elementSchema, status: statusKindSchema }).strict(),
    z.object({ kind: z.literal('detonateHex'), perStack: z.number() }).strict(),
    z.object({ kind: z.literal('combustAll'), bonusPerStack: z.number().min(0), radius: z.number().positive(), retainRatio: z.number().min(0).max(1) }).strict(),
    z.object({ kind: z.literal('shatterFrozen'), damage: z.number().positive(), shredPct: z.number().min(0).max(1), refundEnergyOnKill: z.number().int().min(0), drawOnKill: z.number().int().min(0) }).strict(),
    z.object({ kind: z.literal('detonateAllTraps'), damageMul: z.number().positive(), radius: z.number().positive(), rootTicks: z.number().int().min(0) }).strict(),
    z.object({ kind: z.literal('shieldBash'), mul: z.number(), radius: z.number().positive() }).strict(),
    z.object({ kind: z.literal('applyStatusAll'), status: statusApplySchema }).strict(),
    z.object({ kind: z.literal('areaStatus'), radius: z.number().positive(), status: statusApplySchema }).strict(),
    z.object({ kind: z.literal('spreadHex'), radius: z.number().positive() }).strict(),
    z.object({ kind: z.literal('pushBack'), radius: z.number().min(0), distance: z.number().positive(), bossMul: z.number().min(0) }).strict(),
    z.object({ kind: z.literal('gainEnergy'), amount: z.number().int() }).strict(),
    z.object({ kind: z.literal('gainSupplies'), amount: z.number() }).strict(),
    z.object({ kind: z.literal('gainSuppliesPct'), pct: z.number().min(0), max: z.number().min(0) }).strict(),
    z.object({ kind: z.literal('suppliesFromHex'), perStack: z.number() }).strict(),
    z.object({ kind: z.literal('gainCharge'), amount: z.number().int() }).strict(),
    z.object({ kind: z.literal('convertCharge'), chargeCost: z.number().int().positive(), energyGain: z.number().int() }).strict(),
    z.object({ kind: z.literal('drawCards'), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('drawByType'), cardType: cardTypeSchema, count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('returnFromDiscard'), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('returnLastSpell') }).strict(),
    z.object({ kind: z.literal('healCore'), amount: z.number() }).strict(),
    z.object({ kind: z.literal('shieldCore'), amount: z.number() }).strict(),
    z.object({ kind: z.literal('nextSpellRepeat'), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('nextCardCostReduce'), cardType: cardTypeSchema, amount: z.number().int().positive(), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('freeUpgrades'), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('upgradeCostBattleMul'), mul: z.number().positive(), floor: z.number().positive() }).strict(),
    z.object({ kind: z.literal('upgradeTower') }).strict(),
    z.object({ kind: z.literal('setTowerLevel'), level: z.literal(3), damageMul: z.number().positive() }).strict(),
    z.object({ kind: z.literal('towerDamageMul'), mul: z.number().positive() }).strict(),
    z.object({ kind: z.literal('towerRangeAdd'), add: z.number() }).strict(),
    z.object({ kind: z.literal('towerCooldownMul'), mul: z.number().positive() }).strict(),
    z.object({ kind: z.literal('towerOnHitStatus'), status: statusApplySchema }).strict(),
    z.object({ kind: z.literal('towerMultishot'), add: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('towerChargeScaling'), perCharge: z.number() }).strict(),
    z.object({ kind: z.literal('towerKillSupplies'), amount: z.number() }).strict(),
    z.object({ kind: z.literal('towerFortify'), damageMul: z.number().positive() }).strict(),
    z.object({ kind: z.literal('towerNetwork'), perTowerBonus: z.number(), radius: z.number().positive() }).strict(),
    z.object({ kind: z.literal('towerLitBoost'), cooldownMul: z.number().positive(), lightRadiusAdd: z.number().min(0) }).strict(),
    z.object({ kind: z.literal('towerDarkSight'), darkDamageMul: z.number().positive(), fortify: z.boolean().optional() }).strict(),
    z.object({ kind: z.literal('towerArmorPierce'), ignoreArmorPct: z.number().min(0).max(1), shieldOnKill: z.number().int().min(0) }).strict(),
    z.object({ kind: z.literal('trapRecharge'), amount: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('barricadeHeal'), amount: z.number().positive() }).strict(),
    z.object({ kind: z.literal('barricadeInvuln'), durationTicks: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('tempBuff'), stat: tempStatSchema, value: z.number(), durationTicks: z.union([z.number().int().positive(), z.literal('wave')]), element: elementSchema.optional() }).strict(),
    z.object({ kind: z.literal('timedStrike'), everyTicks: z.number().int().positive(), durationTicks: z.number().int().positive(), damage: z.number(), element: elementSchema }).strict(),
    z.object({ kind: z.literal('battlePower'), powerId: z.string().min(1) }).strict(),
    z.object({ kind: z.literal('illuminateArea'), radius: z.number().positive(), durationTicks: z.number().int().positive(), level: z.union([z.literal(1), z.literal(2)]) }).strict(),
    z.object({ kind: z.literal('focusBeam'), durationTicks: z.number().int().positive(), damageMul: z.number().positive() }).strict(),
    z.object({ kind: z.literal('sweepBeam'), damage: z.number().min(0), element: elementSchema }).strict(),
    z.object({ kind: z.literal('conditional'), coreHpBelowPct: z.number().min(0).max(1), then: z.array(cardEffectSchema) }).strict(),
  ]),
);

const rarityWeightTripleSchema = z
  .object({
    common: z.number().min(0),
    uncommon: z.number().min(0),
    rare: z.number().min(0),
  })
  .strict();

const priceRangeSchema = z.tuple([z.number(), z.number()]);

export const balanceSchema = z
  .object({
    tickMs: z.number().int().positive(),
    battle: z
      .object({
        energyCap: z.number().int().positive(),
        startEnergy: z.number().int().min(0),
        energyRegenTicks: z.number().int().positive(),
        buildPhaseEnergyGain: z.number().int().min(0),
        handSize: z.number().int().positive(),
        maxHand: z.number().int().positive(),
        waveDrawTicks: z.number().int().min(0),
        waveDeployCostAdd: z.number().int().min(0),
        targetingTimeScale: z.number().positive().max(1),
        startSupplies: z.number().min(0),
        waveClearSuppliesBase: z.number().min(0),
        waveClearSuppliesPerWave: z.number().min(0),
        boostLimit: z.number().int().positive(),
        sellRefundRate: z.number().min(0).max(1),
        sellEnergyRefund: z.number().int().min(0),
        minCooldownTicks: z.number().int().positive(),
        levelDamageMulPerLevel: z.number().min(0),
        levelRangeAddPerLevel: z.number().min(0),
        maxCharge: z.number().int().positive(),
        chargeSpellDamagePerCharge: z.number().min(0),
        maxConsumables: z.number().int().positive(),
        barricadeAttackIntervalTicks: z.number().int().positive(),
        pierceHalfWidth: z.number().positive(),
      })
      .strict(),
    status: z
      .object({
        burn: z
          .object({
            damagePerStack: z.number().positive(),
            intervalTicks: z.number().int().positive(),
            durationTicks: z.number().int().positive(),
            maxStacks: z.number().int().positive(),
            combustDamage: z.number().positive().optional(),
            combustRadius: z.number().positive().optional(),
          })
          .strict(),
        shock: z
          .object({
            damageTakenMul: z.number().positive(),
            durationTicks: z.number().int().positive(),
          })
          .strict(),
        hex: z
          .object({
            flatPerStack: z.number().min(0),
            maxStacks: z.number().int().positive(),
            decayTicks: z.number().int().positive(),
          })
          .strict(),
        root: z
          .object({
            bossDurationMul: z.number().positive(),
          })
          .strict(),
        thermalShockMul: z.number().positive(),
      })
      .strict(),
    waveGen: z
      .object({
        waveBudgetBase: z.number().positive(),
        waveBudgetStep: z.number().min(0),
        maxGroups: z.number().int().positive(),
        maxGroupCount: z.number().int().positive(),
        groupDelayTicks: z.number().int().min(0),
        intervalJitter: z.number().min(0),
        minIntervalTicks: z.number().int().positive(),
        hpFloorGrowth: z.number().min(0),
        hpWaveGrowth: z.number().min(0),
        eliteHpMul: z.number().positive(),
        eliteDelayTicks: z.number().int().min(0),
        bossEscortBudgetMul: z.number().min(0),
        bossEscortDelayTicks: z.number().int().min(0),
        wavesByNode: z
          .object({
            battle: z.number().int().positive(),
            elite: z.number().int().positive(),
            boss: z.number().int().positive(),
          })
          .strict(),
        budgetMulByNode: z
          .object({
            battle: z.number().positive(),
            elite: z.number().positive(),
            boss: z.number().positive(),
          })
          .strict(),
      })
      .strict(),
    run: z
      .object({
        startEmbers: z.number().int().min(0),
        floorsPerAct: z.number().int().positive(),
        mapColumns: z.number().int().positive(),
        mapWalks: z.number().int().positive(),
        treasureFloor: z.number().int().min(0),
        restFloor: z.number().int().min(0),
        nodeWeights: z
          .object({
            battle: z.number().min(0),
            event: z.number().min(0),
            elite: z.number().min(0),
            rest: z.number().min(0),
            shop: z.number().min(0),
          })
          .strict(),
        eliteMinFloor: z.number().int().min(0),
        restMinFloor: z.number().int().min(0),
        restMaxFloor: z.number().int().min(0),
        shopMinFloor: z.number().int().min(0),
        restHealPct: z.number().min(0).max(1),
        actTransitionHealPct: z.number().min(0).max(1),
        cardRewardChoices: z.number().int().positive(),
        rarityWeights: z
          .object({
            battle: rarityWeightTripleSchema,
            elite: rarityWeightTripleSchema,
          })
          .strict(),
        treasureWeights: rarityWeightTripleSchema,
        emberReward: z
          .object({
            battle: priceRangeSchema,
            elite: priceRangeSchema,
            boss: priceRangeSchema,
          })
          .strict(),
        consumableDropChance: z
          .object({
            battle: z.number().min(0).max(1),
            elite: z.number().min(0).max(1),
            boss: z.number().min(0).max(1),
          })
          .strict(),
        shop: z
          .object({
            keeperCards: z.number().int().min(0),
            neutralCards: z.number().int().min(0),
            relicCount: z.number().int().min(0),
            consumableCount: z.number().int().min(0),
            saleDiscount: z.number().min(0).max(1),
            cardPrice: z
              .object({
                common: priceRangeSchema,
                uncommon: priceRangeSchema,
                rare: priceRangeSchema,
              })
              .strict(),
            relicPrice: z
              .object({
                common: priceRangeSchema,
                uncommon: priceRangeSchema,
                rare: priceRangeSchema,
                shop: priceRangeSchema,
              })
              .strict(),
            consumablePrice: priceRangeSchema,
            removeBase: z.number().min(0),
            removeStep: z.number().min(0),
          })
          .strict(),
      })
      .strict(),
    score: z
      .object({
        floor: z.number(),
        elite: z.number(),
        boss: z.number(),
        win: z.number(),
        act4Win: z.number(),
        ascensionBonusPerLevel: z.number(),
      })
      .strict(),
    progression: z
      .object({
        accountXpBase: z.number().positive(),
        accountXpStep: z.number().min(0),
        accountMaxLevel: z.number().int().positive(),
        masteryThresholds: z.array(z.number().min(0)).min(1),
        historyLimit: z.number().int().positive(),
      })
      .strict(),
  })
  .strict();

export const keeperSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    title: z.string().min(1),
    description: z.string().min(1),
    coreHp: z.number().int().positive(),
    starterDeck: z.array(z.object({ card: z.string().min(1), count: z.number().int().positive() }).strict()),
    starterRelic: z.string().min(1),
    altStarterRelic: z.string().min(1),
    showCharge: z.boolean(),
    color: z.string().min(1),
    portraitFrame: z.number().int().min(0),
    unlock: z.discriminatedUnion('type', [
      z.object({ type: z.literal('default') }).strict(),
      z.object({ type: z.literal('account'), level: z.number().int().min(1) }).strict(),
      z.object({ type: z.literal('bossClear'), act: z.number().int().min(1) }).strict(),
    ]),
  })
  .strict();

export const keepersSchema = z.array(keeperSchema);

export const cardSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    type: cardTypeSchema,
    cost: z.number().int().min(0),
    supplyCost: z.number().int().min(0),
    rarity: raritySchema,
    target: targetTypeSchema,
    pool: z.string().min(1),
    unplayable: z.boolean(),
    curseEffect: z.enum(['loseEnergyOnDraw', 'towerDamagePenaltyInHand', 'loseEmbersAtBattleEnd', 'none']),
    exhaust: z.boolean(),
    effects: z.array(cardEffectSchema),
    description: z.string().min(1),
    upgraded: z
      .object({
        cost: z.number().int().min(0).optional(),
        supplyCost: z.number().int().min(0).optional(),
        effects: z.array(cardEffectSchema).optional(),
        exhaust: z.boolean().optional(),
        description: z.string().min(1),
      })
      .strict(),
    iconFrame: z.number().int().min(0),
    unlock: unlockRuleSchema,
  })
  .strict();

export const cardsSchema = z.array(cardSchema);

export const towerSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    element: elementSchema,
    attack: attackTypeSchema,
    damage: z.number().min(0),
    range: z.number().min(0),
    cooldownTicks: z.number().int().min(0),
    targeting: targetingSchema,
    hitsAir: z.boolean(),
    splashRadius: z.number().positive().optional(),
    chainCount: z.number().int().positive().optional(),
    chainFalloff: z.number().positive().optional(),
    chainSearchRadius: z.number().positive().optional(),
    onHit: z.array(statusApplySchema),
    critChance: z.number().min(0).max(1),
    critMult: z.number().min(1),
    upgradeCosts: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    perLevel: z
      .object({
        damageMul: z.number().min(0),
        rangeAdd: z.number().min(0),
        slowPctAdd: z.number().min(0),
      })
      .strict(),
    aura: z
      .object({
        radius: z.number().positive(),
        damageBonus: z.tuple([z.number(), z.number(), z.number()]),
        goldPerKill: z.number().min(0),
      })
      .strict()
      .optional(),
    killGrowth: z
      .object({
        damagePerKill: z.number().positive(),
        max: z.number().positive(),
      })
      .strict()
      .optional(),
    hexBonus: z
      .object({
        minStacks: z.number().int().positive(),
        damageMul: z.number().positive(),
      })
      .strict()
      .optional(),
    lightRadius: z.number().min(0).optional(),
    brightRadius: z.number().min(0).optional(),
    awakenings: z
      .object({
        A: z.object({ id: z.string().min(1), name: z.string().min(1), description: z.string().min(1) }).strict(),
        B: z.object({ id: z.string().min(1), name: z.string().min(1), description: z.string().min(1) }).strict(),
      })
      .strict()
      .optional(),
    spriteKey: z.string().min(1),
  })
  .strict();

export const towersSchema = z.array(towerSchema);

export const structureSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    kind: z.enum(['trap', 'barricade', 'lantern']),
    charges: z.number().int().positive().optional(),
    persistent: z
      .object({
        intervalTicks: z.number().int().positive(),
        durationTicks: z.number().int().positive(),
      })
      .strict()
      .optional(),
    trigger: z
      .object({
        damage: z.number().min(0),
        element: elementSchema,
        applyStatus: z.array(statusApplySchema),
        pushBack: z
          .object({
            distance: z.number().positive(),
            bossMul: z.number().min(0),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    hp: z.number().positive().optional(),
    thorns: z.number().min(0).optional(),
    blockedDamage: z
      .object({
        damage: z.number().positive(),
        intervalTicks: z.number().int().positive(),
      })
      .strict()
      .optional(),
    lightRadius: z.number().min(0).optional(),
    brightRadius: z.number().min(0).optional(),
    durationWaves: z.number().int().positive().optional(),
    spriteKey: z.string().min(1),
  })
  .strict();

export const structuresSchema = z.array(structureSchema);

type EnemyAbilityInput =
  | { kind: 'flying' }
  | { kind: 'onDeathSpawn'; enemy: string; count: number }
  | { kind: 'summon'; enemy: string; count: number; everyTicks: number }
  | { kind: 'healAura'; pct: number; radius: number; everyTicks: number; includeSelf?: boolean }
  | { kind: 'shieldAura'; amount: number; radius: number; everyTicks: number; includeSelf: boolean }
  | { kind: 'burrow'; everyTicks: number; durationTicks: number }
  | { kind: 'blink'; everyTicks: number; distance: number }
  | { kind: 'disableTowers'; everyTicks: number; count: number; durationTicks: number; selection: 'random' | 'nearest' }
  | { kind: 'splitAtHp'; thresholdPct: number; enemy: string; count: number }
  | { kind: 'phaseImmune'; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none'; everyTicks: number; durationTicks: number; summon?: { enemy: string; count: number } }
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
        summonNow?: { enemy: string; count: number };
        addAbilities: EnemyAbilityInput[];
      }>;
    };

export const enemyAbilitySchema: z.ZodType<EnemyAbilityInput> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('flying') }).strict(),
    z.object({ kind: z.literal('onDeathSpawn'), enemy: z.string().min(1), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('summon'), enemy: z.string().min(1), count: z.number().int().positive(), everyTicks: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('healAura'), pct: z.number().positive(), radius: z.number().positive(), everyTicks: z.number().int().positive(), includeSelf: z.boolean().optional() }).strict(),
    z.object({ kind: z.literal('shieldAura'), amount: z.number().positive(), radius: z.number().positive(), everyTicks: z.number().int().positive(), includeSelf: z.boolean() }).strict(),
    z.object({ kind: z.literal('burrow'), everyTicks: z.number().int().positive(), durationTicks: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('blink'), everyTicks: z.number().int().positive(), distance: z.number().positive() }).strict(),
    z.object({ kind: z.literal('disableTowers'), everyTicks: z.number().int().positive(), count: z.number().int().positive(), durationTicks: z.number().int().positive(), selection: z.enum(['random', 'nearest']) }).strict(),
    z.object({ kind: z.literal('splitAtHp'), thresholdPct: z.number().gt(0).lt(1), enemy: z.string().min(1), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('phaseImmune'), element: elementSchema, everyTicks: z.number().int().positive(), durationTicks: z.number().int().positive(), summon: z.object({ enemy: z.string().min(1), count: z.number().int().positive() }).strict().optional() }).strict(),
    z.object({ kind: z.literal('sporeCloud'), radius: z.number().positive(), cooldownMul: z.number().positive(), durationTicks: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('regen'), pct: z.number().positive(), everyTicks: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('enrage'), thresholdPct: z.number().gt(0).lt(1), speedMul: z.number().positive() }).strict(),
    z.object({ kind: z.literal('hitShield'), hits: z.number().int().positive(), damageMul: z.number().min(0).max(1).optional() }).strict(),
    z.object({
      kind: z.literal('fogStalker'),
      darkSpeedMul: z.number().positive(),
      darkShieldPer40: z.number().min(0),
      litSpeedMul: z.number().positive(),
      litVulnerableMul: z.number().positive(),
    }).strict(),
    z.object({
      kind: z.literal('chargeRam'),
      speedMul: z.number().positive(),
      barricadeDmgMul: z.number().positive(),
      interruptStunTicks: z.number().int().positive(),
      interruptVulnMul: z.number().positive(),
    }).strict(),
    z.object({
      kind: z.literal('backlineAnchor'),
      buffRadius: z.number().positive(),
      everyTicks: z.number().int().positive(),
      shieldPct: z.number().min(0),
      healPct: z.number().min(0),
      channelTicks: z.number().int().positive().optional(),
    }).strict(),
    z.object({
      kind: z.literal('bossPhases'),
      phases: z
        .array(
          z
            .object({
              atHpPct: z.number().gt(0).lt(1),
              speedMul: z.number().positive(),
              spellResistMul: z.number().positive().optional(),
              summonNow: z.object({ enemy: z.string().min(1), count: z.number().int().positive() }).strict().optional(),
              addAbilities: z.array(enemyAbilitySchema),
            })
            .strict(),
        )
        .min(1),
    }).strict(),
  ]),
);

export const enemySchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    act: z.number().int().min(1).max(4),
    role: z.enum(['normal', 'elite', 'boss', 'minion']),
    hp: z.number().positive(),
    baseShieldPct: z.number().min(0).max(2).optional(),
    speed: z.number().positive(),
    armor: z.number().min(0),
    supplies: z.number().int().min(0),
    coreDamage: z.number().int().positive(),
    attack: z.number().min(0),
    cost: z.number().min(0),
    spawnIntervalTicks: z.number().int().min(0),
    slowResist: z.number().min(0).max(1),
    spellResistMul: z.number().positive(),
    elementResist: z.object({
      physical: z.number().min(0).optional(),
      fire: z.number().min(0).optional(),
      frost: z.number().min(0).optional(),
      lightning: z.number().min(0).optional(),
      none: z.number().min(0).optional(),
    }).strict(),
    statusImmune: z.array(statusKindSchema),
    abilities: z.array(enemyAbilitySchema),
    size: z.union([z.literal(16), z.literal(32)]),
    spriteKey: z.string().min(1),
    color: z.string().min(1),
    shape: z.enum(['blob', 'quad', 'wolf', 'shell', 'wing', 'tall', 'boss']),
  })
  .strict();

export const enemiesSchema = z.array(enemySchema);

export const affixSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    speedMul: z.number().positive(),
    armorAdd: z.number().min(0),
    spellResistMul: z.number().positive(),
    shieldPct: z.number().min(0),
    addAbilities: z.array(enemyAbilitySchema),
    statusImmune: z.array(statusKindSchema),
    slowResistSet: z.number().min(0).max(1).optional(),
  })
  .strict();

export const affixesSchema = z.array(affixSchema);

export const specialTileSchema = z
  .object({
    col: z.number().int().min(0).max(19),
    row: z.number().int().min(0).max(11),
    kind: z.enum(['highground', 'mire', 'brazier_slot']),
  })
  .strict();

const mapSchema = z
  .object({
    id: z.string().min(1),
    act: z.number().int().min(1).max(4),
    kind: z.enum(['normal', 'boss', 'fixed']),
    name: z.string().min(1),
    paths: z.array(z.array(tileCoordSchema).min(2)).min(1),
    blocked: z.array(tileCoordSchema),
    specialTiles: z.array(specialTileSchema).optional(),
  })
  .strict();

export const mapsSchema = z.array(mapSchema);

export const actSchema = z
  .object({
    id: z.string().min(1),
    index: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    name: z.string().min(1),
    bgm: z.string().min(1),
    bossBgm: z.string().min(1),
    palette: z.object({ ground: z.string().min(1), path: z.string().min(1) }).strict(),
    baseBudget: z.number().positive(),
    floorGrowth: z.number().min(0),
    hpMul: z.number().positive(),
    pool: z.array(
      z.object({ enemy: z.string().min(1), weight: z.number().positive(), minFloor: z.number().int().min(0) }).strict(),
    ),
    elitePool: z.array(z.object({ enemy: z.string().min(1), weight: z.number().positive() }).strict()),
    bosses: z.array(z.string().min(1)).min(1),
    normalMaps: z.array(z.string().min(1)).min(1),
    bossMap: z.string().min(1),
    events: z.array(z.string().min(1)),
  })
  .strict();

export const actsSchema = z.array(actSchema);

export const hookEffectSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('startEnergy'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('energyCap'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('energyRegenTicks'), value: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('startCharge'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('maxCharge'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('startSupplies'), value: z.number() }).strict(),
  z.object({ kind: z.literal('startShield'), value: z.number() }).strict(),
  z.object({ kind: z.literal('startDraw'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('maxHand'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('handSize'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('upgradeCostMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('elementDamageMul'), element: elementSchema, value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('globalDamageMul'), value: z.number().positive(), when: z.enum(['always', 'eliteOrBoss', 'coreBelowHalf']) }).strict(),
  z.object({ kind: z.literal('level3DamageMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('physicalFlat'), value: z.number() }).strict(),
  z.object({ kind: z.literal('burnMaxStacks'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('burnNoExpire') }).strict(),
  z.object({ kind: z.literal('chillDurationMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('towerRangeAdd'), value: z.number() }).strict(),
  z.object({ kind: z.literal('auraRadiusAdd'), value: z.number() }).strict(),
  z.object({ kind: z.literal('multishot'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('trapDamageMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('trapChargesAdd'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('barricadeHpMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('killSupplies'), value: z.number() }).strict(),
  z.object({ kind: z.literal('sellRefundRate'), value: z.number().min(0).max(1) }).strict(),
  z.object({ kind: z.literal('enemyHpMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('enemySpeedMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('enemySpawnStatus'), status: statusApplySchema }).strict(),
  z.object({ kind: z.literal('firstWaveEnemySpeedMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('firstTowerBoost'), effect: cardEffectSchema }).strict(),
  z.object({ kind: z.literal('firstTowerCardDiscountPerWave'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('coreDamageAdd'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('permanentChill'), value: z.number().min(0).max(1) }).strict(),
  z.object({ kind: z.literal('spellCostDelta'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('towerCostDelta'), value: z.number().int() }).strict(),
  z.object({
    kind: z.literal('trigger'),
    on: triggerTypeSchema,
    effects: z.array(cardEffectSchema).min(1),
    chance: z.number().gt(0).lte(1).optional(),
    everyN: z.number().int().positive().optional(),
    cooldownTicks: z.number().int().positive().optional(),
    everyTicks: z.number().int().positive().optional(),
    filter: z
      .object({
        cardType: cardTypeSchema.optional(),
        minHex: z.number().int().positive().optional(),
        firstOnly: z.boolean().optional(),
      })
      .strict()
      .optional(),
  }).strict(),
  z.object({ kind: z.literal('maxCoreHp'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('startHpPct'), value: z.number().gt(0).lte(1) }).strict(),
  z.object({ kind: z.literal('cardRewardChoices'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('upgradedRewardChance'), value: z.number().min(0).max(1) }).strict(),
  z.object({ kind: z.literal('shopPriceMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('shopItemCountDelta'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('restHealAdd'), value: z.number() }).strict(),
  z.object({ kind: z.literal('restHealDisabled') }).strict(),
  z.object({ kind: z.literal('forgeCount'), value: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('emberGainMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('battleEndEmbers'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('eliteEmberMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('freeMapMove') }).strict(),
  z.object({ kind: z.literal('consumableDropMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('phoenix') }).strict(),
  z.object({
    kind: z.literal('onPickup'),
    heal: z.number().int().optional(),
    addCurse: z.string().min(1).optional(),
    embers: z.number().int().optional(),
    randomRelics: z.number().int().positive().optional(),
  }).strict(),
  z.object({ kind: z.literal('eventDamageMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('startCurse'), card: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('startRandomTraps'), count: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('eliteAffixAdd'), value: z.number().int() }).strict(),
  z.object({ kind: z.literal('eliteWeightMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('bossHpMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('removePreBossRest') }).strict(),
  z.object({ kind: z.literal('doubleBossAct3') }).strict(),
  z.object({ kind: z.literal('noShops') }).strict(),
  z.object({ kind: z.literal('allCardsUnlocked') }).strict(),
  z.object({ kind: z.literal('unlimitedBoosts') }).strict(),
  z.object({ kind: z.literal('unlimitedBurn') }).strict(),
  z.object({ kind: z.literal('overloadDamagePerStack'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('beamDamageMulSet'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('beamTurnMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('dualAwakeningCostHp'), value: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('darkKillRefundEnergy'), maxPerWave: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('waveStartCoreHpLoss'), value: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('fogTideImmuneWaves'), value: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('fogTideStartAdd'), value: z.number().int().min(0) }).strict(),
  z.object({ kind: z.literal('darkCritAdd'), value: z.number().min(0).max(1) }).strict(),
  z.object({ kind: z.literal('waveClearSuppliesAdd'), value: z.number().min(0) }).strict(),
  z.object({ kind: z.literal('startLitBraziers') }).strict(),
  z.object({ kind: z.literal('flyingSpeedMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('tideShiftSpawn') }).strict(),
  z.object({ kind: z.literal('lightBurstOnBuild'), everyN: z.number().int().positive(), radius: z.number().positive() }).strict(),
  z.object({ kind: z.literal('waveStartBeamSweep'), durationTicks: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('lightBrazierOnUpgrade') }).strict(),
  z.object({ kind: z.literal('noTacticalPause') }).strict(),
  z.object({ kind: z.literal('beamWidthMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('fogTideStepMul'), value: z.number().positive() }).strict(),
  z.object({ kind: z.literal('bossFogTideAdd'), value: z.number().int().min(0) }).strict(),
  z.object({ kind: z.literal('darkEnemyShieldPct'), value: z.number().min(0).max(2) }).strict(),
  z.object({ kind: z.literal('tacticalPausePerWave'), value: z.number().int().min(0) }).strict(),
  z.object({ kind: z.literal('ashFuse'), bonusSupplies: z.number().int().min(0) }).strict(),
  z.object({ kind: z.literal('plagueLantern'), radiusMul: z.number().positive(), waveDamage: z.number().min(0) }).strict(),
  z.object({ kind: z.literal('quenchPrism'), resetRadius: z.number().positive() }).strict(),
  z.object({ kind: z.literal('staticRing'), extraJumps: z.number().int().min(0), hasteTicks: z.number().int().min(0) }).strict(),
  z.object({ kind: z.literal('clockworkReloader'), intervalTicks: z.number().int().positive(), critChance: z.number().min(0).max(1), critMult: z.number().positive() }).strict(),
  z.object({ kind: z.literal('recoilWinch'), radius: z.number().positive() }).strict(),
  z.object({ kind: z.literal('resonanceCoil'), chargeThreshold: z.number().int().positive(), energyGain: z.number().int().min(0), grantCard: z.string().min(1) }).strict(),
]);

export const relicSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    rarity: relicRaritySchema,
    tag: z.enum(['rule', 'stat']).optional(),
    pool: z.string().min(1),
    effects: z.array(hookEffectSchema),
    iconFrame: z.number().int().min(0),
    unlock: unlockRuleSchema,
  })
  .strict();

export const relicsSchema = z.array(relicSchema);

export const powerSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    effects: z.array(hookEffectSchema),
  })
  .strict();

export const powersSchema = z.array(powerSchema);

export const consumableSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    description: z.string().min(1),
    target: targetTypeSchema,
    effects: z.array(cardEffectSchema),
    iconFrame: z.number().int().min(0),
    color: z.string().min(1),
    unlock: unlockRuleSchema,
  })
  .strict();

export const consumablesSchema = z.array(consumableSchema);

type EventOutcomeInput =
  | { kind: 'embers'; amount: number }
  | { kind: 'heal'; pct: number }
  | { kind: 'damage'; amount: number }
  | { kind: 'maxHp'; amount: number }
  | { kind: 'card'; card: string }
  | { kind: 'chooseCard'; rarity: 'any' | 'rare'; count: number }
  | { kind: 'removeCard'; count: number }
  | { kind: 'upgradeCard'; count: number; random: boolean }
  | { kind: 'transformCard'; count: number }
  | { kind: 'duplicateCard' }
  | { kind: 'relic'; relic: string }
  | { kind: 'consumable'; consumable: string }
  | { kind: 'curse'; card: string }
  | { kind: 'battle'; nodeType: 'battle' | 'elite' }
  | { kind: 'chance'; p: number; success: EventOutcomeInput[]; failure: EventOutcomeInput[] };

export const eventOutcomeSchema: z.ZodType<EventOutcomeInput> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('embers'), amount: z.number().int() }).strict(),
    z.object({ kind: z.literal('heal'), pct: z.number().gt(0).lte(1) }).strict(),
    z.object({ kind: z.literal('damage'), amount: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('maxHp'), amount: z.number().int() }).strict(),
    z.object({ kind: z.literal('card'), card: z.string().min(1) }).strict(),
    z.object({ kind: z.literal('chooseCard'), rarity: z.enum(['any', 'rare']), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('removeCard'), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('upgradeCard'), count: z.number().int().positive(), random: z.boolean() }).strict(),
    z.object({ kind: z.literal('transformCard'), count: z.number().int().positive() }).strict(),
    z.object({ kind: z.literal('duplicateCard') }).strict(),
    z.object({ kind: z.literal('relic'), relic: z.string().min(1) }).strict(),
    z.object({ kind: z.literal('consumable'), consumable: z.string().min(1) }).strict(),
    z.object({ kind: z.literal('curse'), card: z.string().min(1) }).strict(),
    z.object({ kind: z.literal('battle'), nodeType: z.enum(['battle', 'elite']) }).strict(),
    z.object({ kind: z.literal('chance'), p: z.number().gt(0).lt(1), success: z.array(eventOutcomeSchema), failure: z.array(eventOutcomeSchema) }).strict(),
  ]),
);

export const eventSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    text: z.string().min(1),
    acts: z.array(z.number().int().min(1).max(3)).min(1),
    choices: z
      .array(
        z
          .object({
            label: z.string().min(1),
            requires: z
              .object({
                embersAtLeast: z.number().int().min(0).optional(),
                hpAbove: z.number().int().min(0).optional(),
                hasCardType: cardTypeSchema.optional(),
              })
              .strict()
              .optional(),
            outcomes: z.array(eventOutcomeSchema),
            resultText: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
    unlock: unlockRuleSchema,
  })
  .strict();

export const eventsSchema = z.array(eventSchema);

export const ascensionSchema = z.array(
  z
    .object({
      level: z.number().int().min(1).max(20),
      description: z.string().min(1),
      effects: z.array(hookEffectSchema).min(1),
    })
    .strict(),
);

const unlockTokenSchema = z.string().regex(/^(keeper|card|relic|consumable|event|cosmetic):[a-z0-9_]+$|^mode:(daily|custom)$/);

export const unlocksSchema = z.array(
  z
    .object({
      level: z.number().int().min(2).max(30),
      tokens: z.array(unlockTokenSchema).min(1),
      title: z.string().min(1),
    })
    .strict(),
);

const achievementConditionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('winWithKeeper'), keeper: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('winAscension'), level: z.number().int().min(1), keeper: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('reachAct'), act: z.number().int().min(1).max(4) }).strict(),
  z.object({ kind: z.literal('defeatBoss'), boss: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('winWithDeckAtMost'), size: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('winWithDeckAtLeast'), size: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('winWithRelicsAtLeast'), count: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('winWithoutRest') }).strict(),
  z.object({ kind: z.literal('winWithoutTowerCards') }).strict(),
  z.object({ kind: z.literal('winFullHp') }).strict(),
  z.object({ kind: z.literal('totalKills'), count: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('totalRuns'), count: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('killsInBattle'), count: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('damageInHit'), amount: z.number().positive() }).strict(),
  z.object({ kind: z.literal('maxChargeReached') }).strict(),
  z.object({ kind: z.literal('hexStacksOnEnemy'), stacks: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('barricadeBlockedDamage'), amount: z.number().positive() }).strict(),
  z.object({ kind: z.literal('suppliesInBattle'), amount: z.number().positive() }).strict(),
  z.object({ kind: z.literal('trueEnding') }).strict(),
  z.object({ kind: z.literal('accountLevel'), level: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal('masteryLevel'), level: z.number().int().positive(), keeper: z.string().min(1) }).strict(),
  z.object({ kind: z.literal('codexPercent'), pct: z.number().positive().max(100) }).strict(),
  z.object({ kind: z.literal('dailyCompleted'), count: z.number().int().positive() }).strict(),
]);

export const achievementsSchema = z.array(
  z
    .object({
      id: z.string().min(1),
      name: z.string().min(1),
      description: z.string().min(1),
      condition: achievementConditionSchema,
      iconFrame: z.number().int().min(0),
    })
    .strict(),
);

export const modifiersSchema = z.array(
  z
    .object({
      id: z.string().min(1),
      name: z.string().min(1),
      description: z.string().min(1),
      effects: z.array(hookEffectSchema).min(1),
    })
    .strict(),
);

const spawnGroupSchema = z
  .object({
    enemy: z.string().min(1),
    count: z.number().int().positive(),
    intervalTicks: z.number().int().min(0),
    delayTicks: z.number().int().min(0),
    spawn: z.number().int().min(0),
    elite: z.object({ affixes: z.array(z.string().min(1)) }).strict().optional(),
    hpMul: z.number().positive().optional(),
  })
  .strict();

export const prologueSchema = z
  .object({
    battles: z
      .array(
        z
          .object({
            map: z.string().min(1),
            coreHp: z.number().int().positive(),
            deck: z.array(z.string().min(1)).min(1),
            waves: z.array(z.object({ groups: z.array(spawnGroupSchema).min(1) }).strict()).min(1),
            tutorialSteps: z.array(
              z
                .object({
                  trigger: z.enum([
                    'start',
                    'beamMoved',
                    'firstCardDrawn',
                    'firstTowerBuilt',
                    'twoTowersBuilt',
                    'waveStarted',
                    'comboTriggered',
                    'waveCleared',
                    'towerLv3',
                    'supplies30',
                  ]),
                  text: z.string().min(1),
                  highlight: z.string().nullable(),
                })
                .strict(),
            ),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();
