import type { z } from 'zod';
import achievementsJson from '../../data/achievements.json';
import actsJson from '../../data/acts.json';
import affixesJson from '../../data/affixes.json';
import ascensionJson from '../../data/ascension.json';
import balanceJson from '../../data/balance.json';
import battleModifiersJson from '../../data/battleModifiers.json';
import cardsJson from '../../data/cards.json';
import consumablesJson from '../../data/consumables.json';
import enemiesJson from '../../data/enemies.json';
import eventsJson from '../../data/events.json';
import keepersJson from '../../data/keepers.json';
import mapsJson from '../../data/maps.json';
import modifiersJson from '../../data/modifiers.json';
import powersJson from '../../data/powers.json';
import prologueJson from '../../data/prologue.json';
import relicsJson from '../../data/relics.json';
import structuresJson from '../../data/structures.json';
import towersJson from '../../data/towers.json';
import unlocksJson from '../../data/unlocks.json';
import type {
  AchievementDef,
  ActDef,
  AffixDef,
  AffixId,
  AscensionDef,
  BalanceDef,
  BattleModifierDef,
  CardDef,
  CardId,
  CardInstance,
  ConsumableDef,
  ConsumableId,
  EnemyDef,
  EnemyId,
  EventDef,
  EventId,
  KeeperDef,
  KeeperId,
  MapDef,
  MapId,
  ModifierDef,
  PowerDef,
  PowerId,
  PrologueDef,
  RelicDef,
  RelicId,
  StructureDef,
  StructureId,
  TowerDef,
  TowerId,
  UnlockLevelDef,
} from '../types';
import {
  achievementsSchema,
  actsSchema,
  affixesSchema,
  ascensionSchema,
  balanceSchema,
  cardsSchema,
  consumablesSchema,
  enemiesSchema,
  eventsSchema,
  keepersSchema,
  mapsSchema,
  modifiersSchema,
  powersSchema,
  prologueSchema,
  relicsSchema,
  structuresSchema,
  towersSchema,
  unlocksSchema,
} from './schemas';
import { validateCrossRefs } from './validateRefs';

export class ConfigError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Config validation failed with ${issues.length} issue(s):\n${issues.join('\n')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

export interface RawConfigJson {
  balance?: unknown;
  keepers?: unknown;
  cards?: unknown;
  towers?: unknown;
  structures?: unknown;
  enemies?: unknown;
  affixes?: unknown;
  maps?: unknown;
  acts?: unknown;
  relics?: unknown;
  powers?: unknown;
  consumables?: unknown;
  events?: unknown;
  ascension?: unknown;
  modifiers?: unknown;
  battleModifiers?: unknown;
  unlocks?: unknown;
  achievements?: unknown;
  prologue?: unknown;
}

export interface GameConfig {
  balance: BalanceDef;
  keepers: ReadonlyMap<KeeperId, KeeperDef>;
  cards: ReadonlyMap<CardId, CardDef>;
  towers: ReadonlyMap<TowerId, TowerDef>;
  structures: ReadonlyMap<StructureId, StructureDef>;
  enemies: ReadonlyMap<EnemyId, EnemyDef>;
  affixes: ReadonlyMap<AffixId, AffixDef>;
  maps: ReadonlyMap<MapId, MapDef>;
  acts: readonly ActDef[];
  relics: ReadonlyMap<RelicId, RelicDef>;
  powers: ReadonlyMap<PowerId, PowerDef>;
  consumables: ReadonlyMap<ConsumableId, ConsumableDef>;
  events: ReadonlyMap<EventId, EventDef>;
  ascension: readonly AscensionDef[];
  modifiers: ReadonlyMap<string, ModifierDef>;
  battleModifiers: ReadonlyMap<string, BattleModifierDef>;
  unlocks: readonly UnlockLevelDef[];
  achievements: readonly AchievementDef[];
  prologue: PrologueDef;
}

function parseTable<T>(
  name: string,
  schema: z.ZodType<T>,
  input: unknown,
  issues: string[],
): T | undefined {
  const res = schema.safeParse(input);
  if (res.success) {
    return res.data;
  }
  for (const err of res.error.issues) {
    const path = err.path.length > 0 ? `${name}.${err.path.join('.')}` : name;
    issues.push(`${path}: ${err.message}`);
  }
  return undefined;
}

function toReadonlyMap<K extends string, V extends { id: K }>(items: readonly V[]): ReadonlyMap<K, V> {
  const map = new Map<K, V>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return map;
}

export function loadGameConfig(raw?: RawConfigJson): GameConfig {
  const issues: string[] = [];

  const balance = parseTable('balance', balanceSchema, raw?.balance ?? balanceJson, issues);
  const keepers = parseTable('keepers', keepersSchema, raw?.keepers ?? keepersJson, issues);
  const cards = parseTable('cards', cardsSchema, raw?.cards ?? cardsJson, issues);
  const towers = parseTable('towers', towersSchema, raw?.towers ?? towersJson, issues);
  const structures = parseTable('structures', structuresSchema, raw?.structures ?? structuresJson, issues);
  const enemies = parseTable('enemies', enemiesSchema, raw?.enemies ?? enemiesJson, issues);
  const affixes = parseTable('affixes', affixesSchema, raw?.affixes ?? affixesJson, issues);
  const maps = parseTable('maps', mapsSchema, raw?.maps ?? mapsJson, issues);
  const acts = parseTable('acts', actsSchema, raw?.acts ?? actsJson, issues);
  const relics = parseTable('relics', relicsSchema, raw?.relics ?? relicsJson, issues);
  const powers = parseTable('powers', powersSchema, raw?.powers ?? powersJson, issues);
  const consumables = parseTable('consumables', consumablesSchema, raw?.consumables ?? consumablesJson, issues);
  const events = parseTable('events', eventsSchema, raw?.events ?? eventsJson, issues);
  const ascension = parseTable('ascension', ascensionSchema, raw?.ascension ?? ascensionJson, issues);
  const modifiers = parseTable('modifiers', modifiersSchema, raw?.modifiers ?? modifiersJson, issues);
  const battleModifiers = parseTable(
    'battleModifiers',
    modifiersSchema,
    raw?.battleModifiers ?? battleModifiersJson,
    issues,
  );
  const unlocks = parseTable('unlocks', unlocksSchema, raw?.unlocks ?? unlocksJson, issues);
  const achievements = parseTable('achievements', achievementsSchema, raw?.achievements ?? achievementsJson, issues);
  const prologue = parseTable('prologue', prologueSchema, raw?.prologue ?? prologueJson, issues);

  if (
    issues.length > 0 ||
    !balance ||
    !keepers ||
    !cards ||
    !towers ||
    !structures ||
    !enemies ||
    !affixes ||
    !maps ||
    !acts ||
    !relics ||
    !powers ||
    !consumables ||
    !events ||
    !ascension ||
    !modifiers ||
    !battleModifiers ||
    !unlocks ||
    !achievements ||
    !prologue
  ) {
    throw new ConfigError(issues);
  }

  const refIssues = validateCrossRefs({
    keepers: keepers as KeeperDef[],
    cards: cards as CardDef[],
    towers: towers as TowerDef[],
    structures: structures as StructureDef[],
    enemies: enemies as EnemyDef[],
    affixes: affixes as AffixDef[],
    maps: maps as MapDef[],
    acts: acts as ActDef[],
    relics: relics as RelicDef[],
    powers: powers as PowerDef[],
    consumables: consumables as ConsumableDef[],
    events: events as EventDef[],
    ascension: ascension as AscensionDef[],
    modifiers: modifiers as ModifierDef[],
    unlocks: unlocks as UnlockLevelDef[],
    achievements: achievements as AchievementDef[],
    prologue: prologue as PrologueDef,
  });

  if (refIssues.length > 0) {
    throw new ConfigError(refIssues);
  }

  return {
    balance: balance as BalanceDef,
    keepers: toReadonlyMap(keepers as KeeperDef[]),
    cards: toReadonlyMap(cards as CardDef[]),
    towers: toReadonlyMap(towers as TowerDef[]),
    structures: toReadonlyMap(structures as StructureDef[]),
    enemies: toReadonlyMap(enemies as EnemyDef[]),
    affixes: toReadonlyMap(affixes as AffixDef[]),
    maps: toReadonlyMap(maps as MapDef[]),
    acts: acts as ActDef[],
    relics: toReadonlyMap(relics as RelicDef[]),
    powers: toReadonlyMap(powers as PowerDef[]),
    consumables: toReadonlyMap(consumables as ConsumableDef[]),
    events: toReadonlyMap(events as EventDef[]),
    ascension: ascension as AscensionDef[],
    modifiers: toReadonlyMap(modifiers as ModifierDef[]),
    battleModifiers: toReadonlyMap(battleModifiers as BattleModifierDef[]),
    unlocks: unlocks as UnlockLevelDef[],
    achievements: achievements as AchievementDef[],
    prologue: prologue as PrologueDef,
  };
}

export function resolveCard(
  config: GameConfig,
  inst: CardInstance,
): CardDef & { isUpgraded: boolean } {
  const isUpgraded = inst.endsWith('+');
  const id = isUpgraded ? inst.slice(0, -1) : inst;
  const base = config.cards.get(id);
  if (!base) {
    throw new ConfigError([`resolveCard: unknown card "${inst}"`]);
  }
  if (!isUpgraded) {
    return { ...base, isUpgraded: false };
  }
  if (base.unplayable || base.type === 'curse') {
    throw new ConfigError([`resolveCard: cannot upgrade curse or unplayable card "${inst}"`]);
  }
  return {
    ...base,
    cost: base.upgraded.cost ?? base.cost,
    supplyCost: base.upgraded.supplyCost ?? base.supplyCost,
    effects: base.upgraded.effects ?? base.effects,
    exhaust: base.upgraded.exhaust ?? base.exhaust,
    description: base.upgraded.description,
    isUpgraded: true,
  };
}
