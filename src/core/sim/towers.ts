import type { GameConfig } from '../config/loadConfig';
import { dist, distPointToSegment, tileCenter } from '../math';
import type { Rng } from '../rng';
import type {
  BattleModifiers,
  BattleState,
  Element,
  EnemyDef,
  EnemyState,
  SimEvent,
  SpecialTileKind,
  StatusApply,
  StructureState,
  TileCoord,
  TowerDef,
  TowerId,
  TowerState,
  TowerTargetMode,
  Vec2,
} from '../types';
import type { BattleMap } from './battleMap';
import { applyDamage } from './damage';
import { isEnemyTargetable } from './enemies';
import {
  isTowerFortified,
  tryBreakChargeRam,
  tryInterruptChanneling,
} from './enemyAbilities';
import { emitResourceChanged } from './events';
import {
  addTransientLight,
  BEAM_DAMAGE_MUL,
  getPosLight,
  getTileLight,
  igniteBrazierIfPresent,
  isEnemyVisibleToTowers,
  recomputeLightGrid,
} from './light';
import { recordMaxCharge, recordSuppliesGain } from './stats';
import { applyBurnWithOverflow, applyStatus } from './statuses';
import {
  type ReactionContext,
  triggerCombustExplosion,
  triggerShockArc,
  triggerThermalShockSplash,
} from './reactions';
import {
  type ActiveTowerLink,
  computeTowerLinks,
  getTowerSynergyFlags,
  getTowerSynergyFlagsFromLinks,
} from './synergy';

export interface ComputedTowerStats {
  damage: number;
  baseDamage: number;
  range: number;
  cooldownTicks: number;
  upgradeCost: number | null;
  auraBonus: number;
  auraGoldPerKill: number;
  levelMul: number;
  boostDamageMul: number;
  networkMul: number;
  tempDamageMul: number;
  level3DamageMul: number;
  towerPenaltyMul: number;
  multishot: number;
  killSupplies: number;
  fortified: boolean;
  disabled: boolean;
}

export interface TowerStatsOptions {
  charge?: number;
  temps?: BattleState['temps'];
  freeUpgrades?: number;
  upgradeCostBattleMul?: number;
  towerPenaltyMul?: number;
  specialTile?: SpecialTileKind | null;
  structures?: readonly StructureState[];
  towerLit?: boolean;
  precomputedLinks?: readonly ActiveTowerLink[];
}

export interface TowerKillRecord {
  enemy: EnemyState;
  enemyDef: EnemyDef;
  supplies: number;
  killerTowerUid: number;
}

export interface TowerStepContext {
  config: GameConfig;
  towers: TowerState[];
  enemies: EnemyState[];
  modifiers: BattleModifiers;
  temps: BattleState['temps'];
  charge: number;
  coreHp: number;
  maxCoreHp: number;
  towerPenaltyMul?: number;
  map?: BattleMap;
  state?: BattleState;
  rng: Rng;
}

export interface TowerStepResult {
  events: SimEvent[];
  kills: TowerKillRecord[];
  maxHit: number;
}

export function createTower(
  uid: number,
  defId: TowerId,
  tile: TileCoord,
  level: 1 | 2 | 3 = 1,
  suppliesInvested = 0,
): TowerState {
  return {
    uid,
    defId,
    tile: { col: tile.col, row: tile.row },
    level,
    cooldown: 0,
    boosts: [],
    suppliesInvested,
    disabledTicks: 0,
    killGrowth: 0,
    sporeDebuff: null,
    stats: { damage: 0, kills: 0 },
  };
}

function getTempMul(
  temps: BattleState['temps'],
  stat: BattleState['temps'][number]['stat'],
  element?: Element,
): number {
  let mul = 1;
  for (const t of temps) {
    if (t.stat !== stat) continue;
    if (t.element !== undefined && element !== undefined && t.element !== element) continue;
    mul *= t.value;
  }
  return mul;
}

function getTempSum(
  temps: BattleState['temps'],
  stat: BattleState['temps'][number]['stat'],
): number {
  let sum = 0;
  for (const t of temps) {
    if (t.stat === stat) {
      sum += t.value;
    }
  }
  return sum;
}

export function hasAwakening(tower: TowerState, branch: 'A' | 'B'): boolean {
  return tower.level === 3 && (tower.awakening === branch || tower.awakening === 'AB');
}

export function applyTowerLevelUpgrade(
  tower: TowerState,
  targetLevel: 2 | 3,
  opts: {
    state: BattleState;
    map: BattleMap;
    config: GameConfig;
    modifiers: BattleModifiers;
    events: SimEvent[];
    branch?: 'A' | 'B';
  },
): void {
  const { state, map, config, modifiers, events, branch } = opts;
  tower.level = targetLevel;
  if (tower.level === 3) {
    if (modifiers.dualAwakeningCostHp > 0) {
      tower.awakening = 'AB';
      const hpCost = modifiers.dualAwakeningCostHp;
      const prevHp = state.coreHp;
      state.coreHp = Math.max(1, state.coreHp - hpCost);
      const lost = prevHp - state.coreHp;
      if (lost > 0) {
        state.stats.coreDamageTaken += lost;
        events.push({ type: 'coreDamaged', hp: state.coreHp, amount: lost, absorbed: 0 });
      }
    } else {
      tower.awakening = branch ?? 'A';
    }
  }
  if (modifiers.lightBrazierOnUpgrade) {
    let bestBrazier: { col: number; row: number; d: number } | null = null;
    for (const st of map.specialTiles) {
      if (st.kind !== 'brazier_slot') continue;
      const k = `${st.col},${st.row}`;
      if (state.light.litBraziers.includes(k)) continue;
      const d = Math.hypot(st.col - tower.tile.col, st.row - tower.tile.row);
      if (!bestBrazier || d < bestBrazier.d) {
        bestBrazier = { col: st.col, row: st.row, d };
      }
    }
    if (bestBrazier) {
      igniteBrazierIfPresent(state, map, bestBrazier.col, bestBrazier.row);
    }
  }
  recomputeLightGrid(state, map, config);
  events.push({ type: 'towerUpgraded', uid: tower.uid, level: tower.level });
}

export function getAuraBonusForTower(
  tower: TowerState,
  towers: readonly TowerState[],
  config: GameConfig,
  modifiers: BattleModifiers,
  temps: BattleState['temps'] = [],
): { bonus: number; goldPerKill: number } {
  const pos = tileCenter(tower.tile);
  const auraBuffMul = getTempMul(temps, 'auraBonusMul');
  let bestBonus = 0;
  let bestGold = 0;

  for (const other of towers) {
    if (other.uid === tower.uid) continue;
    const otherDef = config.towers.get(other.defId);
    if (!otherDef?.aura) continue;
    const awakeRadius = hasAwakening(other, 'B') && other.defId === 'ember_beacon' ? 3.0 : otherDef.aura.radius;
    const radius = awakeRadius + modifiers.auraRadiusAdd;
    if (dist(pos, tileCenter(other.tile)) <= radius) {
      const lvlBonus = (otherDef.aura.damageBonus[other.level - 1] ?? 0) * auraBuffMul;
      if (lvlBonus > bestBonus) {
        bestBonus = lvlBonus;
      }
      if (otherDef.aura.goldPerKill > bestGold) {
        bestGold = otherDef.aura.goldPerKill;
      }
    }
  }

  return { bonus: bestBonus, goldPerKill: bestGold };
}

export function computeTowerStats(
  tower: TowerState,
  towers: readonly TowerState[],
  config: GameConfig,
  modifiers: BattleModifiers,
  opts: TowerStatsOptions = {},
): ComputedTowerStats {
  const def = config.towers.get(tower.defId);
  if (!def) {
    throw new Error(`Unknown tower def "${tower.defId}"`);
  }

  const charge = opts.charge ?? 0;
  const temps = opts.temps ?? [];
  const freeUpgrades = opts.freeUpgrades ?? 0;
  const upgradeCostBattleMul = opts.upgradeCostBattleMul ?? 1;
  const towerPenaltyMul = opts.towerPenaltyMul ?? 1;

  const levelMul = 1 + def.perLevel.damageMul * (tower.level - 1);

  let boostDamageMul = 1;
  let boostRangeAdd = 0;
  let boostCooldownMul = 1;
  let chargeScalingPerCharge = 0;
  let boostMultishot = 0;
  let killSupplies = 0;
  let networkBonus = 0;

  const towerPos = tileCenter(tower.tile);

  for (const boost of tower.boosts) {
    const eff = boost.effect;
    switch (eff.kind) {
      case 'towerDamageMul':
        boostDamageMul *= eff.mul;
        break;
      case 'towerFortify':
        boostDamageMul *= eff.damageMul;
        break;
      case 'setTowerLevel':
        boostDamageMul *= eff.damageMul;
        break;
      case 'towerRangeAdd':
        boostRangeAdd += eff.add;
        break;
      case 'towerCooldownMul':
        boostCooldownMul *= eff.mul;
        break;
      case 'towerChargeScaling':
        chargeScalingPerCharge += eff.perCharge;
        break;
      case 'towerMultishot':
        boostMultishot += eff.add;
        break;
      case 'towerKillSupplies':
        killSupplies += eff.amount;
        break;
      case 'towerNetwork': {
        let nearby = 0;
        for (const other of towers) {
          if (other.uid === tower.uid) continue;
          if (dist(towerPos, tileCenter(other.tile)) <= eff.radius) {
            nearby += 1;
          }
        }
        networkBonus += nearby * eff.perTowerBonus;
        break;
      }
      case 'towerLitBoost':
        if (opts.towerLit) {
          boostCooldownMul *= eff.cooldownMul;
        }
        break;
      default:
        break;
    }
  }

  // Keeper signature tower stat passives
  if (def.id === 'arc_pylon' && hasAwakening(tower, 'B')) {
    chargeScalingPerCharge += 1;
  }
  if (def.id === 'bastion_turret' && opts.structures && opts.structures.length > 0) {
    let nearbyBarricades = 0;
    for (const st of opts.structures) {
      if (st.hp <= 0) continue;
      const sDef = config.structures.get(st.defId);
      if (sDef?.kind !== 'barricade') continue;
      if (dist(towerPos, tileCenter(st.tile)) <= 2.6) {
        nearbyBarricades += 1;
      }
    }
    const capped = Math.min(4, nearbyBarricades);
    if (capped > 0) {
      networkBonus += capped * 0.25;
      if (hasAwakening(tower, 'A')) {
        boostCooldownMul *= Math.pow(0.88, capped);
      }
    }
  }

  const synergy = opts.precomputedLinks
    ? getTowerSynergyFlagsFromLinks(tower, opts.precomputedLinks, config)
    : getTowerSynergyFlags(tower, towers, opts.structures ?? [], config);
  if (synergy.thermalResonance) {
    boostCooldownMul *= 0.89;
  }
  if ((tower.spellPulseTicks ?? 0) > 0) {
    boostDamageMul *= 1.25;
    if (modifiers.staticRingHasteTicks > 0) {
      boostCooldownMul *= 0.85;
    }
  }
  if ((tower.litFocusTicks ?? 0) >= 40) {
    boostCooldownMul *= 0.87;
  }

  const baseDamage = def.damage + tower.killGrowth + charge * chargeScalingPerCharge;
  const aura =
    def.attack === 'aura'
      ? { bonus: 0, goldPerKill: 0 }
      : getAuraBonusForTower(tower, towers, config, modifiers, temps);
  const networkMul = 1 + networkBonus;
  const tempDamageMul = getTempMul(temps, 'towerDamageMul', def.element);
  const level3DamageMul = tower.level === 3 ? modifiers.level3DamageMul : 1;
  const specialTile = opts.specialTile ?? null;
  const highgroundDamageMul = specialTile === 'highground' ? 1.15 : 1;
  const highgroundRangeAdd = specialTile === 'highground' ? 0.6 : 0;
  const brazierCdMul = specialTile === 'brazier_slot' ? 0.88 : 1;

  const range =
    def.attack === 'aura' && def.aura
      ? def.aura.radius + modifiers.auraRadiusAdd + highgroundRangeAdd
      : def.range +
        def.perLevel.rangeAdd * (tower.level - 1) +
        modifiers.towerRangeAdd +
        boostRangeAdd +
        highgroundRangeAdd;

  let cooldownTicks = 0;
  if (def.attack !== 'aura') {
    const tempCdMul = getTempMul(temps, 'towerCooldownMul');
    const sporeCdMul = tower.sporeDebuff ? tower.sporeDebuff.cooldownMul : 1;
    cooldownTicks = Math.max(
      config.balance.battle.minCooldownTicks,
      Math.ceil(def.cooldownTicks * boostCooldownMul * tempCdMul * sporeCdMul * brazierCdMul),
    );
  }

  let upgradeCost: number | null = null;
  if (tower.level < 3) {
    if (freeUpgrades > 0) {
      upgradeCost = 0;
    } else {
      const baseCost = def.upgradeCosts[tower.level - 1]!;
      upgradeCost = Math.round(baseCost * modifiers.upgradeCostMul * upgradeCostBattleMul);
    }
  }

  const displayDamage =
    def.attack === 'aura'
      ? 0
      : Math.round(
          baseDamage *
            levelMul *
            boostDamageMul *
            (1 + aura.bonus) *
            networkMul *
            tempDamageMul *
            level3DamageMul *
            towerPenaltyMul *
            highgroundDamageMul,
        );

  return {
    damage: displayDamage,
    baseDamage,
    range,
    cooldownTicks,
    upgradeCost,
    auraBonus: aura.bonus,
    auraGoldPerKill: aura.goldPerKill,
    levelMul,
    boostDamageMul,
    networkMul,
    tempDamageMul,
    level3DamageMul,
    towerPenaltyMul,
    multishot: modifiers.multishot + boostMultishot,
    killSupplies,
    fortified: isTowerFortified(tower),
    disabled: tower.disabledTicks > 0,
  };
}

export function getTowerKillSuppliesBonus(
  towerUid: number | null,
  towers: readonly TowerState[],
  config: GameConfig,
  modifiers: BattleModifiers,
  temps: BattleState['temps'] = [],
): { auraGoldPerKill: number; towerKillSupplies: number; tower: TowerState | null } {
  if (towerUid === null) {
    return { auraGoldPerKill: 0, towerKillSupplies: 0, tower: null };
  }
  const tower = towers.find((t) => t.uid === towerUid) ?? null;
  if (!tower) {
    return { auraGoldPerKill: 0, towerKillSupplies: 0, tower: null };
  }
  const aura = getAuraBonusForTower(tower, towers, config, modifiers, temps);
  let towerKillSupplies = 0;
  for (const boost of tower.boosts) {
    if (boost.effect.kind === 'towerKillSupplies') {
      towerKillSupplies += boost.effect.amount;
    }
  }
  return { auraGoldPerKill: aura.goldPerKill, towerKillSupplies, tower };
}

export function recordTowerKillCredit(tower: TowerState, def: TowerDef): void {
  tower.stats.kills += 1;
  if (def.killGrowth) {
    if (hasAwakening(tower, 'A') && tower.defId === 'forge_cannon') {
      // CR-07 forge_cannon A: unlimited killGrowth
      tower.killGrowth += def.killGrowth.damagePerKill;
    } else {
      tower.killGrowth = Math.min(def.killGrowth.max, tower.killGrowth + def.killGrowth.damagePerKill);
    }
  }
}

function isEnemyImmuneToElement(
  enemy: EnemyState,
  element: Element,
  config?: GameConfig,
): boolean {
  if (enemy.phaseImmune !== null && enemy.phaseImmune.element === element) {
    return true;
  }
  const enemyDef = config?.enemies.get(enemy.defId);
  return (enemyDef?.elementResist[element] ?? 1) <= 0;
}

function getEligibleEnemiesInRange(
  towerPos: Vec2,
  range: number,
  def: TowerDef,
  enemies: readonly EnemyState[],
  targetMode?: TowerTargetMode,
  state?: BattleState,
  config?: GameConfig,
  attackElement?: Element,
  canSeeDark = false,
): EnemyState[] {
  const candidates: EnemyState[] = [];
  for (const e of enemies) {
    if (!isEnemyTargetable(e)) continue;
    if (state && !canSeeDark && !isEnemyVisibleToTowers(state, e)) continue;
    if (!def.hitsAir && e.flying) continue;
    if (dist(towerPos, e.pos) <= range) {
      candidates.push(e);
    }
  }

  const el = attackElement ?? def.element;
  const resolvedMode: TowerTargetMode =
    targetMode ?? (def.targeting === 'strongest' ? 'strong' : 'first');

  const compareByMode = (a: EnemyState, b: EnemyState): number => {
    if (resolvedMode === 'first') {
      return b.progress - a.progress || a.uid - b.uid;
    }
    if (resolvedMode === 'strong') {
      return b.hp + b.shield - (a.hp + a.shield) || b.progress - a.progress || a.uid - b.uid;
    }
    if (resolvedMode === 'weak') {
      return a.hp + a.shield - (b.hp + b.shield) || b.progress - a.progress || a.uid - b.uid;
    }
    if (resolvedMode === 'air') {
      return Number(b.flying) - Number(a.flying) || b.progress - a.progress || a.uid - b.uid;
    }
    return a.uid - b.uid;
  };

  candidates.sort((a, b) => {
    const immA = isEnemyImmuneToElement(a, el, config) ? 1 : 0;
    const immB = isEnemyImmuneToElement(b, el, config) ? 1 : 0;
    if (immA !== immB) return immA - immB;
    return compareByMode(a, b);
  });

  return candidates;
}

function buildOnHitStatuses(tower: TowerState, def: TowerDef): StatusApply[] {
  const statuses: StatusApply[] = [];
  const slowBonus = def.perLevel.slowPctAdd * (tower.level - 1);
  for (const s of def.onHit) {
    if (s.type === 'chill' && slowBonus > 0) {
      statuses.push({ type: 'chill', slowPct: s.slowPct + slowBonus, durationTicks: s.durationTicks });
    } else {
      statuses.push(s);
    }
  }
  for (const boost of tower.boosts) {
    if (boost.effect.kind === 'towerOnHitStatus') {
      statuses.push(boost.effect.status);
    }
  }
  return statuses;
}

export function stepTowers(ctx: TowerStepContext): TowerStepResult {
  const events: SimEvent[] = [];
  const kills: TowerKillRecord[] = [];
  let maxHit = 0;

  const tempKillSupplies = getTempSum(ctx.temps, 'killSupplies');
  const sortedTowers = [...ctx.towers].sort((a, b) => a.uid - b.uid);
  let precomputedLinks: ActiveTowerLink[] | null = null;

  for (const tower of sortedTowers) {
    const def = ctx.config.towers.get(tower.defId);
    if (!def) continue;
    const isBeaconLaser = def.id === 'ember_beacon' && hasAwakening(tower, 'A');
    if (def.attack === 'aura' && !isBeaconLaser) {
      continue;
    }

    // Disabled towers neither reduce cooldown nor fire
    if (tower.disabledTicks > 0) {
      continue;
    }

    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
    }
    if (tower.cooldown > 0) {
      continue;
    }

    if (precomputedLinks === null) {
      precomputedLinks = computeTowerLinks(ctx.towers, ctx.state?.structures ?? [], ctx.config);
    }

    const towerLit =
      ctx.state !== undefined && getTileLight(ctx.state, tower.tile.col, tower.tile.row) === 2;
    const stats = computeTowerStats(tower, ctx.towers, ctx.config, ctx.modifiers, {
      charge: ctx.charge,
      temps: ctx.temps,
      towerPenaltyMul: ctx.towerPenaltyMul ?? 1,
      specialTile: ctx.map?.getSpecialTile(tower.tile) ?? null,
      structures: ctx.state?.structures,
      towerLit,
      precomputedLinks,
    });
    const towerPos = tileCenter(tower.tile);

    // CR-07 Lv3 awakening effective range & attack overrides
    let effRange = isBeaconLaser ? 3.0 : stats.range;
    if (def.id === 'ballista_tower' && hasAwakening(tower, 'A')) effRange += 2.0;
    if (def.id === 'storm_spire' && hasAwakening(tower, 'A') && ctx.charge >= 10) effRange = 30;
    if (def.id === 'storm_spire' && hasAwakening(tower, 'B')) effRange = Math.max(effRange, 3.5);
    if (def.id === 'dusk_censer' && hasAwakening(tower, 'B')) effRange += 1.0;

    const hasDarkSightBoost = tower.boosts.some((b) => b.effect.kind === 'towerDarkSight');
    const canSeeDark = def.id === 'dusk_censer' || hasDarkSightBoost;

    const attackElement: Element = isBeaconLaser ? 'fire' : def.element;
    const inRange = getEligibleEnemiesInRange(
      towerPos,
      effRange,
      isBeaconLaser ? { ...def, hitsAir: true } : def,
      ctx.enemies,
      tower.targetMode,
      ctx.state,
      ctx.config,
      attackElement,
      canSeeDark,
    );
    if (inRange.length === 0) {
      continue;
    }

    let effCooldown = isBeaconLaser ? 20 : stats.cooldownTicks;
    if (def.id === 'repeater_tower' && hasAwakening(tower, 'A')) {
      effCooldown = ctx.config.balance.battle.minCooldownTicks;
    }
    tower.cooldown = effCooldown;
    const synergy = getTowerSynergyFlagsFromLinks(tower, precomputedLinks, ctx.config);
    const onHitStatuses = buildOnHitStatuses(tower, def);
    if (synergy.emberEnchant) {
      tower.emberLinkShots = (tower.emberLinkShots ?? 0) + 1;
      if (tower.emberLinkShots % 3 === 0) {
        onHitStatuses.push({ type: 'burn', stacks: 1 });
      }
    }
    if (synergy.chargeRelay && ctx.state) {
      tower.chargeLinkShots = (tower.chargeLinkShots ?? 0) + 1;
      if (tower.chargeLinkShots % 6 === 0) {
        const beforeC = ctx.state.charge;
        ctx.state.charge = Math.min(ctx.state.maxCharge, ctx.state.charge + 1);
        recordMaxCharge(ctx.state.stats, ctx.state.charge);
        if (ctx.state.charge > beforeC) {
          emitResourceChanged(events, 'charge', ctx.state.charge, ctx.state.charge - beforeC);
          if (ctx.state.charge >= ctx.state.maxCharge) {
            ctx.state.overloadedReady = true;
          }
        }
      }
    }
    if (def.id === 'flame_brazier' && hasAwakening(tower, 'A')) {
      onHitStatuses.push({ type: 'burn', stacks: 2 });
    }
    if (def.id === 'cannon_tower' && hasAwakening(tower, 'A')) {
      onHitStatuses.push({ type: 'burn', stacks: 2 });
    }
    if (def.id === 'forge_cannon' && hasAwakening(tower, 'B')) {
      onHitStatuses.push({ type: 'burn', stacks: 2 });
    }
    if (def.id === 'hex_obelisk' && hasAwakening(tower, 'A')) {
      onHitStatuses.push({ type: 'hex', stacks: 1 });
    }
    if (def.id === 'repeater_tower' && hasAwakening(tower, 'B') && towerLit) {
      onHitStatuses.push({ type: 'burn', stacks: 1 });
    }
    if (def.id === 'beacon_mortar' && hasAwakening(tower, 'A')) {
      onHitStatuses.push({ type: 'burn', stacks: 1 });
    }
    if (def.id === 'dusk_censer' && hasAwakening(tower, 'A')) {
      onHitStatuses.push({ type: 'chill', slowPct: 0.3, durationTicks: 40 });
    }
    if (def.id === 'dusk_censer' && hasAwakening(tower, 'B')) {
      onHitStatuses.push({ type: 'hex', stacks: 1 });
    }
    if (def.id === 'frost_totem' && hasAwakening(tower, 'A')) {
      tower.pulseCount = (tower.pulseCount ?? 0) + 1;
      if (tower.pulseCount % 3 === 0) {
        onHitStatuses.push({ type: 'root', durationTicks: 30 });
      }
    }

    let effAttack = isBeaconLaser ? 'single' : def.attack;
    if ((def.id === 'arrow_tower' || def.id === 'tesla_coil') && hasAwakening(tower, 'A')) {
      effAttack = 'pierce';
    } else if (def.id === 'cannon_tower' && hasAwakening(tower, 'B')) {
      effAttack = 'single';
    } else if (def.id === 'flame_brazier' && hasAwakening(tower, 'B')) {
      effAttack = 'splash';
    } else if (def.id === 'storm_spire' && hasAwakening(tower, 'B')) {
      effAttack = 'pulse';
    }

    let extraMultishot = 0;
    if (def.id === 'arrow_tower' && hasAwakening(tower, 'B')) extraMultishot += 2;
    if (def.id === 'forge_cannon' && hasAwakening(tower, 'B')) extraMultishot += 2;
    if (def.id === 'spirit_lantern' && hasAwakening(tower, 'B')) extraMultishot += 1;
    if (def.id === 'repeater_tower' && hasAwakening(tower, 'B') && towerLit) extraMultishot += 1;
    if (def.id === 'prism_relay' && hasAwakening(tower, 'A')) extraMultishot += 2;
    if (def.id === 'bastion_turret' && hasAwakening(tower, 'B')) extraMultishot += 1;

    const hitPairs: Array<{ enemy: EnemyState; falloffMul: number }> = [];
    const fireTargets: Vec2[] = [];

    switch (effAttack) {
      case 'single': {
        const count = Math.min(inRange.length, 1 + stats.multishot + extraMultishot);
        for (let i = 0; i < count; i++) {
          const target = inRange[i]!;
          hitPairs.push({ enemy: target, falloffMul: 1 });
          fireTargets.push({ x: target.pos.x, y: target.pos.y });
        }
        break;
      }

      case 'splash': {
        const shotCount =
          def.id === 'forge_cannon' && hasAwakening(tower, 'B')
            ? Math.min(inRange.length, 3)
            : def.id === 'beacon_mortar' && hasAwakening(tower, 'B')
              ? Math.min(inRange.length, 2)
              : 1;
        const splashR =
          def.id === 'flame_brazier'
            ? 1.8
            : def.id === 'beacon_mortar' && hasAwakening(tower, 'B')
              ? 1.7
              : (def.splashRadius ?? 1.0);
        for (let si = 0; si < shotCount; si++) {
          const primary = inRange[si]!;
          const center = { x: primary.pos.x, y: primary.pos.y };
          fireTargets.push(center);
          if (ctx.state && def.id === 'cannon_tower' && hasAwakening(tower, 'A')) {
            addTransientLight(ctx.state, { x: center.x, y: center.y, radius: 2.0, level: 2, remainingTicks: 80 });
          }
          if (ctx.state && def.id === 'beacon_mortar') {
            const flareA = hasAwakening(tower, 'A');
            addTransientLight(ctx.state, {
              x: center.x,
              y: center.y,
              radius: flareA ? 3.2 : 2.2,
              level: 2,
              remainingTicks: flareA ? 120 : 60,
            });
          }
          for (const e of ctx.enemies) {
            if (!isEnemyTargetable(e)) continue;
            if (!def.hitsAir && e.flying) continue;
            if (dist(center, e.pos) <= splashR) {
              hitPairs.push({ enemy: e, falloffMul: 1 });
            }
          }
        }
        break;
      }

      case 'pulse': {
        for (const e of inRange) {
          hitPairs.push({ enemy: e, falloffMul: 1 });
          fireTargets.push({ x: e.pos.x, y: e.pos.y });
        }
        break;
      }

      case 'chain': {
        const primary = inRange[0]!;
        let maxChains = def.chainCount ?? 1;
        let searchR = def.chainSearchRadius ?? 1.5;
        if (def.id === 'tesla_coil' && hasAwakening(tower, 'B')) maxChains *= 2;
        if (def.id === 'storm_spire' && hasAwakening(tower, 'A') && ctx.charge >= 10) {
          maxChains = 8;
          searchR = 30;
        }
        const falloff = def.chainFalloff ?? 1;

        const visited = new Set<number>([primary.uid]);
        const chain: EnemyState[] = [primary];

        while (chain.length < maxChains) {
          const prev = chain[chain.length - 1]!;
          let best: EnemyState | null = null;
          let bestDist = Infinity;
          let bestImmune = 1;
          for (const e of ctx.enemies) {
            if (visited.has(e.uid) || !isEnemyTargetable(e)) continue;
            if (!def.hitsAir && e.flying) continue;
            const d = dist(prev.pos, e.pos);
            if (d > searchR) continue;
            const imm = isEnemyImmuneToElement(e, attackElement, ctx.config) ? 1 : 0;
            if (
              best === null ||
              imm < bestImmune ||
              (imm === bestImmune &&
                (d < bestDist || (d === bestDist && e.uid < best.uid)))
            ) {
              best = e;
              bestDist = d;
              bestImmune = imm;
            }
          }
          if (!best) break;
          visited.add(best.uid);
          chain.push(best);
        }

        for (let k = 0; k < chain.length; k++) {
          const e = chain[k]!;
          hitPairs.push({ enemy: e, falloffMul: Math.pow(falloff, k) });
          fireTargets.push({ x: e.pos.x, y: e.pos.y });
        }
        break;
      }

      case 'pierce': {
        const primary = inRange[0]!;
        const dx = primary.pos.x - towerPos.x;
        const dy = primary.pos.y - towerPos.y;
        const d = Math.hypot(dx, dy);
        const rayEnd: Vec2 =
          d > 0
            ? { x: towerPos.x + (dx / d) * effRange, y: towerPos.y + (dy / d) * effRange }
            : { x: towerPos.x + effRange, y: towerPos.y };
        fireTargets.push(rayEnd);

        const halfWidth = ctx.config.balance.battle.pierceHalfWidth;
        let piercedIdx = 0;
        for (const e of ctx.enemies) {
          if (!isEnemyTargetable(e)) continue;
          if (!def.hitsAir && e.flying) continue;
          if (distPointToSegment(e.pos, towerPos, rayEnd) <= halfWidth) {
            let bonusMul = 1;
            if (def.id === 'tesla_coil' && hasAwakening(tower, 'A')) bonusMul = 1 + 0.2 * piercedIdx;
            if (def.id === 'ballista_tower' && hasAwakening(tower, 'A')) bonusMul = 1 + 0.15 * piercedIdx;
            hitPairs.push({ enemy: e, falloffMul: bonusMul });
            piercedIdx += 1;
          }
        }
        break;
      }
    }

    events.push({
      type: 'towerFired',
      towerUid: tower.uid,
      defId: tower.defId,
      from: towerPos,
      targets: fireTargets,
    });

    const activeBeamMul =
      ctx.state && (ctx.state.beamFocusTicks ?? 0) > 0
        ? Math.max(ctx.modifiers.beamDamageMul, ctx.state.beamFocusDamageMul ?? BEAM_DAMAGE_MUL)
        : Math.max(BEAM_DAMAGE_MUL, ctx.modifiers.beamDamageMul);

    for (const { enemy, falloffMul } of hitPairs) {
      if (!enemy.alive) continue;
      const enemyDef = ctx.config.enemies.get(enemy.defId);
      if (!enemyDef) continue;

      const targetLight = ctx.state !== undefined ? getPosLight(ctx.state, enemy.pos.x, enemy.pos.y) : 1;
      const targetLit = targetLight === 2;
      const litMul = towerLit || targetLit ? activeBeamMul : 1;

      const guaranteedCrit =
        (def.id === 'arrow_tower' && hasAwakening(tower, 'A') && targetLit) ||
        (def.id === 'storm_spire' && hasAwakening(tower, 'A') && ctx.charge >= 10) ||
        (synergy.soulMark && (enemy.hex?.stacks ?? 0) >= 3);
      const focusCritAdd = (tower.litFocusTicks ?? 0) >= 40 ? 0.2 : 0;
      const effCritChance =
        def.critChance +
        focusCritAdd +
        (def.id === 'arc_pylon' && hasAwakening(tower, 'B') ? 0.2 : 0);
      const isCrit = guaranteedCrit || (effCritChance > 0 && ctx.rng.next() < effCritChance);

      const hexBonusMul =
        def.hexBonus && (enemy.hex?.stacks ?? 0) >= def.hexBonus.minStacks
          ? def.hexBonus.damageMul
          : 1;

      let awakenDmgMul = 1;
      let ignoreArmor = false;
      let ignoreArmorPct = 0;
      if (synergy.soulMark && (enemy.hex?.stacks ?? 0) >= 3) {
        ignoreArmorPct = Math.min(1, ignoreArmorPct + 0.4);
      }
      if (
        synergy.killboxCross &&
        (enemy.blockedBy !== null || enemy.rootTicks > 0 || enemy.chill !== null)
      ) {
        awakenDmgMul *= 1.3;
      }
      const wasShocked = enemy.shockTicks > 0;
      let boostShieldOnKill = 0;
      for (const b of tower.boosts) {
        if (b.effect.kind === 'towerDarkSight' && targetLight === 0) {
          awakenDmgMul *= b.effect.darkDamageMul;
        } else if (b.effect.kind === 'towerArmorPierce') {
          ignoreArmorPct = Math.min(1, ignoreArmorPct + b.effect.ignoreArmorPct);
          boostShieldOnKill += b.effect.shieldOnKill;
        }
      }
      if (def.id === 'dusk_censer' && targetLight === 0) {
        awakenDmgMul *= hasAwakening(tower, 'A') ? 2.0 : 1.4;
      }
      if (def.id === 'bastion_turret' && hasAwakening(tower, 'B')) {
        ignoreArmorPct = Math.min(1, ignoreArmorPct + 0.5);
      }
      if (def.id === 'cannon_tower' && hasAwakening(tower, 'B')) {
        ignoreArmor = true;
        if (enemy.elite || enemyDef.role === 'boss') awakenDmgMul *= 1.8;
      }
      if (def.id === 'frost_totem' && hasAwakening(tower, 'B') && enemy.chill) {
        awakenDmgMul *= 1.35;
      }
      if (def.id === 'flame_brazier' && hasAwakening(tower, 'B') && enemy.burn) {
        awakenDmgMul *= 1 + enemy.burn.stacks * 0.4;
      }
      if (def.id === 'storm_spire' && hasAwakening(tower, 'B')) {
        awakenDmgMul *= 1.6;
      }
      if (def.id === 'hex_obelisk' && hasAwakening(tower, 'A') && targetLight === 0) {
        awakenDmgMul *= 3.0;
      }
      if (def.id === 'ballista_tower' && hasAwakening(tower, 'B') && enemy.blockedBy !== null) {
        awakenDmgMul *= 2.0;
      }
      if (def.id === 'prism_relay' && hasAwakening(tower, 'B') && towerLit) {
        awakenDmgMul *= 2.2;
        ignoreArmor = true;
      }

      const dmgBase = (isBeaconLaser ? 14 : stats.baseDamage) * falloffMul * awakenDmgMul;
      const dmg = applyDamage({
        base: dmgBase,
        element: attackElement,
        source: 'tower',
        target: enemy,
        targetDef: enemyDef,
        balance: ctx.config.balance,
        modifiers: ctx.modifiers,
        coreHp: ctx.coreHp,
        maxCoreHp: ctx.maxCoreHp,
        isCrit,
        critMult: def.critMult,
        towerLevelMul: stats.levelMul,
        boostDamageMul: stats.boostDamageMul,
        auraBonus: stats.auraBonus,
        networkMul: stats.networkMul,
        hexBonusMul,
        tempDamageMul: stats.tempDamageMul,
        towerLevel3Mul: stats.level3DamageMul,
        towerPenaltyMul: stats.towerPenaltyMul,
        litMul,
        ignoreArmor,
        ignoreArmorPct,
      });

      // CR-07 arrow_tower B: +1 supply per hit (cap 15/wave)
      if (!dmg.immune && ctx.state && def.id === 'arrow_tower' && hasAwakening(tower, 'B')) {
        const earned = tower.awakeningSuppliesEarned ?? 0;
        if (earned < 15) {
          tower.awakeningSuppliesEarned = earned + 1;
          ctx.state.supplies += 1;
          recordSuppliesGain(ctx.state.stats, 1, ctx.state.supplies);
          emitResourceChanged(events, 'supplies', ctx.state.supplies, 1);
        }
      }
      // CR-07 ballista_tower B: knockback 1.0 (0.35 on bosses) with per-enemy ICD to prevent infinite juggle softlocks
      if (
        !dmg.immune &&
        def.id === 'ballista_tower' &&
        hasAwakening(tower, 'B') &&
        enemy.alive &&
        (enemy.knockbackCdTicks ?? 0) <= 0
      ) {
        const isBoss = enemyDef.role === 'boss';
        enemy.progress = Math.max(0, enemy.progress - (isBoss ? 0.35 : 1.0));
        enemy.blockedBy = null;
        if (ctx.map) {
          enemy.pos = enemy.flying
            ? ctx.map.flightPositionAt(enemy.pathIndex, enemy.progress)
            : ctx.map.positionAt(enemy.pathIndex, enemy.progress);
        }
        enemy.knockbackCdTicks = isBoss ? 60 : 30;
      }

      if (ctx.state && def.element === 'lightning') {
        addTransientLight(ctx.state, {
          x: enemy.pos.x,
          y: enemy.pos.y,
          radius: 1.5,
          level: 2,
          remainingTicks: 24,
        });
      }

      tower.stats.damage += dmg.total;
      if (dmg.total > maxHit) {
        maxHit = dmg.total;
      }

      if (dmg.immune) {
        events.push({
          type: 'enemyImmune',
          uid: enemy.uid,
          element: attackElement,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
        });
      } else if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
        const react = dmg.thermalShock
          ? ('thermalShock' as const)
          : dmg.hexCollapse
            ? ('hexCollapse' as const)
            : undefined;
        events.push({
          type: 'enemyDamaged',
          uid: enemy.uid,
          amount: dmg.total,
          shieldAbsorbed: dmg.shieldAbsorbed,
          element: attackElement,
          crit: isCrit,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          source: 'tower',
          ...(react ? { reaction: react } : {}),
        });
      }

      const rCtx: ReactionContext = {
        config: ctx.config,
        ...(ctx.state ? { state: ctx.state } : {}),
        enemies: ctx.enemies,
        towers: ctx.towers,
        modifiers: ctx.modifiers,
        coreHp: ctx.coreHp,
        maxCoreHp: ctx.maxCoreHp,
        events,
        kills,
        tempKillSupplies,
      };

      if (dmg.killed) {
        recordTowerKillCredit(tower, def);
        if (boostShieldOnKill > 0 && ctx.state) {
          ctx.state.shield += boostShieldOnKill;
          emitResourceChanged(events, 'shield', ctx.state.shield, boostShieldOnKill);
        }
        const supplies =
          enemyDef.supplies +
          ctx.modifiers.killSupplies +
          tempKillSupplies +
          stats.auraGoldPerKill +
          stats.killSupplies;
        kills.push({
          enemy,
          enemyDef,
          supplies,
          killerTowerUid: tower.uid,
        });
        events.push({
          type: 'enemyKilled',
          uid: enemy.uid,
          defId: enemy.defId,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          supplies,
        });
      }

      if (dmg.hitShieldBroken) {
        events.push({
          type: 'comboReaction',
          kind: 'hitShieldBreak',
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          comboChain: 1,
        });
      }
      if (dmg.thermalShock) {
        tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
        const tsMax = triggerThermalShockSplash(rCtx, enemy, dmg.total, {
          source: 'tower',
          sourceTowerUid: tower.uid,
          extraRadius: synergy.thermalResonance ? 0.6 : 0,
        });
        if (tsMax > maxHit) maxHit = tsMax;
      }
      if (dmg.hexCollapse && enemy.alive) {
        tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
      }
      if (wasShocked && attackElement === 'lightning' && dmg.total > 0) {
        tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
        const arcMax = triggerShockArc(rCtx, enemy, dmg.total, {
          source: 'tower',
          sourceTowerUid: tower.uid,
        });
        if (arcMax > maxHit) maxHit = arcMax;
      }

      if (!dmg.killed && !dmg.immune) {
        for (const st of onHitStatuses) {
          if (st.type === 'burn') {
            const burnRes = applyBurnWithOverflow(
              enemy,
              st.stacks,
              ctx.config.balance,
              ctx.modifiers.burnMaxStacks,
              tower.uid,
              ctx.modifiers.unlimitedBurn,
            );
            if (burnRes.applied) {
              events.push({
                type: 'statusApplied',
                uid: enemy.uid,
                status: 'burn',
              });
            }
            if (burnRes.overflowStacks > 0) {
              const cMax = triggerCombustExplosion(rCtx, enemy, burnRes.overflowStacks, {
                source: 'tower',
                sourceTowerUid: tower.uid,
              });
              if (cMax > maxHit) maxHit = cMax;
            }
          } else {
            const applied = applyStatus(enemy, st, {
              balance: ctx.config.balance,
              isBoss: enemyDef.role === 'boss',
              chillDurationMul: ctx.modifiers.chillDurationMul,
              burnMaxStacksAdd: ctx.modifiers.burnMaxStacks,
              unlimitedBurn: ctx.modifiers.unlimitedBurn,
              sourceTowerUid: tower.uid,
            });
            if (applied) {
              events.push({
                type: 'statusApplied',
                uid: enemy.uid,
                status: st.type,
              });
              if (st.type === 'chill' || st.type === 'root') {
                tryBreakChargeRam(enemy, events);
                if (st.type === 'root') {
                  tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
                }
              }
            }
          }
        }

        // CR-07 hex_obelisk B: auto-detonate at >= 8 stacks, preserving 5 stacks and crediting kills cleanly
        if (
          def.id === 'hex_obelisk' &&
          hasAwakening(tower, 'B') &&
          enemy.alive &&
          enemy.hex &&
          enemy.hex.stacks >= 8
        ) {
          enemy.hex.stacks = 5;
          const detDmg = applyDamage({
            base: 80 + Math.round(enemy.maxHp * 0.04),
            element: 'none',
            source: 'tower',
            target: enemy,
            targetDef: enemyDef,
            balance: ctx.config.balance,
            modifiers: ctx.modifiers,
            coreHp: ctx.coreHp,
            maxCoreHp: ctx.maxCoreHp,
          });
          tower.stats.damage += detDmg.total;
          if (detDmg.total > maxHit) maxHit = detDmg.total;
          if (detDmg.total > 0 || detDmg.shieldAbsorbed > 0) {
            events.push({
              type: 'enemyDamaged',
              uid: enemy.uid,
              amount: detDmg.total,
              shieldAbsorbed: detDmg.shieldAbsorbed,
              element: 'none',
              crit: false,
              pos: { x: enemy.pos.x, y: enemy.pos.y },
              source: 'tower',
              reaction: 'hexCollapse',
            });
          }
          if (detDmg.hitShieldBroken) {
            events.push({
              type: 'comboReaction',
              kind: 'hitShieldBreak',
              pos: { x: enemy.pos.x, y: enemy.pos.y },
              comboChain: 1,
            });
          }
          if (detDmg.killed) {
            recordTowerKillCredit(tower, def);
            if (boostShieldOnKill > 0 && ctx.state) {
              ctx.state.shield += boostShieldOnKill;
              emitResourceChanged(events, 'shield', ctx.state.shield, boostShieldOnKill);
            }
            const supplies =
              enemyDef.supplies +
              ctx.modifiers.killSupplies +
              tempKillSupplies +
              stats.auraGoldPerKill +
              stats.killSupplies;
            kills.push({
              enemy,
              enemyDef,
              supplies,
              killerTowerUid: tower.uid,
            });
            events.push({
              type: 'enemyKilled',
              uid: enemy.uid,
              defId: enemy.defId,
              pos: { x: enemy.pos.x, y: enemy.pos.y },
              supplies,
            });
          } else if (!detDmg.immune) {
            tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
          }
        }
      }
    }
  }

  return { events, kills, maxHit };
}

/**
 * Triggers bonus shots from `arcCircuit`-linked tower pairs when a spell is cast,
 * plus a free 3-tower overload volley whenever full Charge Overload activates.
 */
export function triggerArcCircuitAndOverloadVolley(
  ctx: TowerStepContext,
  opts: { spellPos: Vec2 | null; overloadVolley: boolean },
): TowerStepResult {
  const events: SimEvent[] = [];
  const kills: TowerKillRecord[] = [];
  let maxHit = 0;

  const links = computeTowerLinks(ctx.towers, ctx.state?.structures ?? [], ctx.config);
  const circuitUids = new Set<number>();
  for (const l of links) {
    if (l.kind === 'arcCircuit') {
      circuitUids.add(l.fromUid);
      if (!l.toIsStructure) circuitUids.add(l.toUid);
    }
  }

  const overloadUids = new Set<number>();
  if (opts.overloadVolley) {
    const refPos = opts.spellPos ?? { x: 10, y: 6 };
    const candidates = ctx.towers
      .filter((t) => {
        if (t.disabledTicks > 0) return false;
        const d = ctx.config.towers.get(t.defId);
        return d !== undefined && d.attack !== 'aura';
      })
      .sort(
        (a, b) =>
          dist(refPos, tileCenter(a.tile)) - dist(refPos, tileCenter(b.tile)) || a.uid - b.uid,
      )
      .slice(0, 3);
    for (const c of candidates) overloadUids.add(c.uid);
  }

  const volleyUids = new Set<number>([...circuitUids, ...overloadUids]);
  if (volleyUids.size === 0) return { events, kills, maxHit };

  const tempKillSupplies = getTempSum(ctx.temps, 'killSupplies');
  const sortedTowers = ctx.towers
    .filter((t) => volleyUids.has(t.uid) && t.disabledTicks <= 0)
    .sort((a, b) => a.uid - b.uid);

  for (const tower of sortedTowers) {
    const def = ctx.config.towers.get(tower.defId);
    if (!def || def.attack === 'aura') continue;
    const towerPos = tileCenter(tower.tile);
    const towerLit =
      ctx.state !== undefined && getTileLight(ctx.state, tower.tile.col, tower.tile.row) === 2;
    const stats = computeTowerStats(tower, ctx.towers, ctx.config, ctx.modifiers, {
      charge: ctx.charge,
      temps: ctx.temps,
      towerPenaltyMul: ctx.towerPenaltyMul ?? 1,
      specialTile: ctx.map?.getSpecialTile(tower.tile) ?? null,
      structures: ctx.state?.structures,
      towerLit,
      precomputedLinks: links,
    });
    const isOverloadTower = overloadUids.has(tower.uid);
    const isCircuitOnly = !isOverloadTower && circuitUids.has(tower.uid);
    const atkElement: Element = isCircuitOnly ? 'lightning' : def.element;
    const dmgMul = isOverloadTower ? 1.25 : 0.85;
    const inRange = getEligibleEnemiesInRange(
      towerPos,
      stats.range + 1.5,
      def,
      ctx.enemies,
      tower.targetMode,
      ctx.state,
      ctx.config,
      atkElement,
      def.id === 'dusk_censer' || tower.boosts.some((b) => b.effect.kind === 'towerDarkSight'),
    );
    if (inRange.length === 0) continue;
    const enemy = inRange[0]!;
    const enemyDef = ctx.config.enemies.get(enemy.defId);
    if (!enemyDef) continue;

    const wasShocked = enemy.shockTicks > 0;
    let boostShieldOnKill = 0;
    for (const b of tower.boosts) {
      if (b.effect.kind === 'towerArmorPierce') {
        boostShieldOnKill += b.effect.shieldOnKill;
      }
    }

    events.push({
      type: 'towerFired',
      towerUid: tower.uid,
      defId: tower.defId,
      from: towerPos,
      targets: [{ x: enemy.pos.x, y: enemy.pos.y }],
    });

    const dmg = applyDamage({
      base: Math.max(6, Math.round(stats.baseDamage * dmgMul)),
      element: atkElement,
      source: 'tower',
      target: enemy,
      targetDef: enemyDef,
      balance: ctx.config.balance,
      modifiers: ctx.modifiers,
      coreHp: ctx.coreHp,
      maxCoreHp: ctx.maxCoreHp,
      towerLevelMul: stats.levelMul,
      boostDamageMul: stats.boostDamageMul,
      auraBonus: stats.auraBonus,
      networkMul: stats.networkMul,
      tempDamageMul: stats.tempDamageMul,
      towerLevel3Mul: stats.level3DamageMul,
      towerPenaltyMul: stats.towerPenaltyMul,
      litMul: towerLit ? Math.max(BEAM_DAMAGE_MUL, ctx.modifiers.beamDamageMul) : 1,
    });
    tower.stats.damage += dmg.total;
    if (dmg.total > maxHit) maxHit = dmg.total;

    if (dmg.immune) {
      events.push({
        type: 'enemyImmune',
        uid: enemy.uid,
        element: atkElement,
        pos: { x: enemy.pos.x, y: enemy.pos.y },
      });
    } else if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
      const react = dmg.thermalShock
        ? ('thermalShock' as const)
        : dmg.hexCollapse
          ? ('hexCollapse' as const)
          : isOverloadTower
            ? ('overload' as const)
            : ('shockArc' as const);
      events.push({
        type: 'enemyDamaged',
        uid: enemy.uid,
        amount: dmg.total,
        shieldAbsorbed: dmg.shieldAbsorbed,
        element: atkElement,
        crit: false,
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        source: 'tower',
        reaction: react,
      });
    }

    if (dmg.hitShieldBroken) {
      events.push({
        type: 'comboReaction',
        kind: 'hitShieldBreak',
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        comboChain: 1,
      });
    }

    if (dmg.killed) {
      recordTowerKillCredit(tower, def);
      if (boostShieldOnKill > 0 && ctx.state) {
        ctx.state.shield += boostShieldOnKill;
        emitResourceChanged(events, 'shield', ctx.state.shield, boostShieldOnKill);
      }
      const supplies =
        enemyDef.supplies +
        ctx.modifiers.killSupplies +
        tempKillSupplies +
        stats.auraGoldPerKill +
        stats.killSupplies;
      kills.push({ enemy, enemyDef, supplies, killerTowerUid: tower.uid });
      events.push({
        type: 'enemyKilled',
        uid: enemy.uid,
        defId: enemy.defId,
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        supplies,
      });
    }

    const rCtx: ReactionContext = {
      config: ctx.config,
      ...(ctx.state ? { state: ctx.state } : {}),
      enemies: ctx.enemies,
      towers: ctx.towers,
      modifiers: ctx.modifiers,
      coreHp: ctx.coreHp,
      maxCoreHp: ctx.maxCoreHp,
      events,
      kills,
      tempKillSupplies,
    };
    const synergy = getTowerSynergyFlagsFromLinks(tower, links, ctx.config);

    if (dmg.thermalShock) {
      tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
      const tsMax = triggerThermalShockSplash(rCtx, enemy, dmg.total, {
        source: 'tower',
        sourceTowerUid: tower.uid,
        extraRadius: synergy.thermalResonance ? 0.6 : 0,
      });
      if (tsMax > maxHit) maxHit = tsMax;
    }
    if (dmg.hexCollapse && enemy.alive) {
      tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
    }
    if (wasShocked && atkElement === 'lightning' && dmg.total > 0) {
      tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
      const arcMax = triggerShockArc(rCtx, enemy, dmg.total, {
        source: 'tower',
        sourceTowerUid: tower.uid,
      });
      if (arcMax > maxHit) maxHit = arcMax;
    }
  }

  return { events, kills, maxHit };
}

/**
 * Signature Stormcaller tower passive: whenever the player plays a spell card,
 * every active Arc Pylon discharges a resonant chain lightning bolt and grants Charge.
 */
export function triggerArcPylonsOnSpell(ctx: TowerStepContext): TowerStepResult {
  const events: SimEvent[] = [];
  const kills: TowerKillRecord[] = [];
  let maxHit = 0;

  const tempKillSupplies = getTempSum(ctx.temps, 'killSupplies');
  const sortedTowers = [...ctx.towers].sort((a, b) => a.uid - b.uid);
  const precomputedLinks = computeTowerLinks(ctx.towers, ctx.state?.structures ?? [], ctx.config);

  for (const tower of sortedTowers) {
    if (tower.defId !== 'arc_pylon' || tower.disabledTicks > 0) continue;
    const def = ctx.config.towers.get(tower.defId);
    if (!def) continue;

    const towerLit =
      ctx.state !== undefined && getTileLight(ctx.state, tower.tile.col, tower.tile.row) === 2;
    const stats = computeTowerStats(tower, ctx.towers, ctx.config, ctx.modifiers, {
      charge: ctx.charge,
      temps: ctx.temps,
      towerPenaltyMul: ctx.towerPenaltyMul ?? 1,
      specialTile: ctx.map?.getSpecialTile(tower.tile) ?? null,
      structures: ctx.state?.structures,
      towerLit,
      precomputedLinks,
    });
    const towerPos = tileCenter(tower.tile);
    const surgeA = hasAwakening(tower, 'A');
    const effRange = stats.range + 1.0;

    if (ctx.state) {
      const chargeGain = surgeA ? 2 : 1;
      const before = ctx.state.charge;
      ctx.state.charge = Math.min(ctx.state.maxCharge, ctx.state.charge + chargeGain);
      recordMaxCharge(ctx.state.stats, ctx.state.charge);
      if (ctx.state.charge !== before) {
        emitResourceChanged(events, 'charge', ctx.state.charge, ctx.state.charge - before);
      }
      if (ctx.state.charge >= ctx.state.maxCharge && ctx.state.maxCharge > 0) {
        ctx.state.overloadedReady = true;
      }
    }

    const inRange = getEligibleEnemiesInRange(
      towerPos,
      effRange,
      def,
      ctx.enemies,
      tower.targetMode,
      ctx.state,
      ctx.config,
      'lightning',
      tower.boosts.some((b) => b.effect.kind === 'towerDarkSight'),
    );
    if (inRange.length === 0) continue;

    const maxChains = surgeA ? 4 : 2;
    const searchR = (def.chainSearchRadius ?? 1.8) + 0.5;
    const primary = inRange[0]!;
    const visited = new Set<number>([primary.uid]);
    const chain: EnemyState[] = [primary];

    while (chain.length < maxChains) {
      const prev = chain[chain.length - 1]!;
      let best: EnemyState | null = null;
      let bestDist = Infinity;
      for (const e of ctx.enemies) {
        if (visited.has(e.uid) || !isEnemyTargetable(e)) continue;
        const d = dist(prev.pos, e.pos);
        if (d <= searchR && (d < bestDist || (d === bestDist && best !== null && e.uid < best.uid))) {
          best = e;
          bestDist = d;
        }
      }
      if (!best) break;
      visited.add(best.uid);
      chain.push(best);
    }

    const fireTargets = chain.map((e) => ({ x: e.pos.x, y: e.pos.y }));
    events.push({
      type: 'towerFired',
      towerUid: tower.uid,
      defId: tower.defId,
      from: towerPos,
      targets: fireTargets,
    });

    for (let k = 0; k < chain.length; k++) {
      const enemy = chain[k]!;
      if (!enemy.alive) continue;
      const enemyDef = ctx.config.enemies.get(enemy.defId);
      if (!enemyDef) continue;
      const dmg = applyDamage({
        base: stats.baseDamage * 1.15 * Math.pow(0.85, k),
        element: 'lightning',
        source: 'tower',
        target: enemy,
        targetDef: enemyDef,
        balance: ctx.config.balance,
        modifiers: ctx.modifiers,
        coreHp: ctx.coreHp,
        maxCoreHp: ctx.maxCoreHp,
        towerLevelMul: stats.levelMul,
        boostDamageMul: stats.boostDamageMul,
        auraBonus: stats.auraBonus,
        networkMul: stats.networkMul,
        tempDamageMul: stats.tempDamageMul,
        towerLevel3Mul: stats.level3DamageMul,
        towerPenaltyMul: stats.towerPenaltyMul,
        litMul: towerLit ? Math.max(BEAM_DAMAGE_MUL, ctx.modifiers.beamDamageMul) : 1,
      });

      if (ctx.state) {
        addTransientLight(ctx.state, {
          x: enemy.pos.x,
          y: enemy.pos.y,
          radius: 1.5,
          level: 2,
          remainingTicks: 24,
        });
      }

      tower.stats.damage += dmg.total;
      if (dmg.total > maxHit) maxHit = dmg.total;

      if (dmg.immune) {
        events.push({
          type: 'enemyImmune',
          uid: enemy.uid,
          element: 'lightning',
          pos: { x: enemy.pos.x, y: enemy.pos.y },
        });
      } else if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
        events.push({
          type: 'enemyDamaged',
          uid: enemy.uid,
          amount: dmg.total,
          shieldAbsorbed: dmg.shieldAbsorbed,
          element: 'lightning',
          crit: false,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          source: 'tower',
        });
      }

      if (dmg.hitShieldBroken) {
        events.push({
          type: 'comboReaction',
          kind: 'hitShieldBreak',
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          comboChain: 1,
        });
      }

      if (dmg.killed) {
        recordTowerKillCredit(tower, def);
        let boostShieldOnKill = 0;
        for (const b of tower.boosts) {
          if (b.effect.kind === 'towerArmorPierce') {
            boostShieldOnKill += b.effect.shieldOnKill;
          }
        }
        if (boostShieldOnKill > 0 && ctx.state) {
          ctx.state.shield += boostShieldOnKill;
          emitResourceChanged(events, 'shield', ctx.state.shield, boostShieldOnKill);
        }
        const supplies =
          enemyDef.supplies +
          ctx.modifiers.killSupplies +
          tempKillSupplies +
          stats.auraGoldPerKill +
          stats.killSupplies;
        kills.push({ enemy, enemyDef, supplies, killerTowerUid: tower.uid });
        events.push({
          type: 'enemyKilled',
          uid: enemy.uid,
          defId: enemy.defId,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          supplies,
        });
      } else if (!dmg.immune) {
        const applied = applyStatus(
          enemy,
          { type: 'shock', durationTicks: 30 },
          {
            balance: ctx.config.balance,
            isBoss: enemyDef.role === 'boss',
            chillDurationMul: ctx.modifiers.chillDurationMul,
            burnMaxStacksAdd: ctx.modifiers.burnMaxStacks,
            unlimitedBurn: ctx.modifiers.unlimitedBurn,
            sourceTowerUid: tower.uid,
          },
        );
        if (applied) {
          events.push({ type: 'statusApplied', uid: enemy.uid, status: 'shock' });
        }
      }
    }
  }

  return { events, kills, maxHit };
}
