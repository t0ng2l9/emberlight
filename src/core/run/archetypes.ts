import type { GameConfig } from '../config/loadConfig';
import type { Rng } from '../rng';
import type {
  CardDef,
  CardEffect,
  CardInstance,
  HookEffect,
  KeeperId,
  RelicDef,
  RelicId,
} from '../types';

function baseCardId(inst: CardInstance): string {
  return inst.endsWith('+') ? inst.slice(0, -1) : inst;
}

export type ArchetypeId = 'burn' | 'hex' | 'chill' | 'shock' | 'trap' | 'charge';

export const ALL_ARCHETYPES: readonly ArchetypeId[] = [
  'burn',
  'hex',
  'chill',
  'shock',
  'trap',
  'charge',
];

export const ARCHETYPE_META: Readonly<
  Record<ArchetypeId, { name: string; badge: string; colorHex: string }>
> = {
  burn: { name: '燃烧爆燃', badge: '🔥 燃烧', colorHex: '#ff8a4c' },
  hex: { name: '咒印瘟疫', badge: '👁 咒印', colorHex: '#c084fc' },
  chill: { name: '冰冻热震', badge: '❄ 冰冻', colorHex: '#67e8f9' },
  shock: { name: '感电传导', badge: '⚡ 感电', colorHex: '#fde047' },
  trap: { name: '陷阱阵地', badge: '⚙ 陷阱', colorHex: '#fb923c' },
  charge: { name: '充能法术', badge: '✦ 充能', colorHex: '#60a5fa' },
};

export const CORE_ENGINE_RELIC_IDS: ReadonlySet<RelicId> = new Set([
  'ash_fuse',
  'plague_lantern',
  'quench_prism',
  'static_ring',
  'clockwork_reloader',
  'recoil_winch',
  'resonance_coil',
]);

function addElementTag(element: string, tags: Set<ArchetypeId>): void {
  if (element === 'fire') tags.add('burn');
  else if (element === 'frost') tags.add('chill');
  else if (element === 'lightning') tags.add('shock');
}

function addStatusTag(statusType: string, tags: Set<ArchetypeId>): void {
  if (statusType === 'burn') tags.add('burn');
  else if (statusType === 'chill') tags.add('chill');
  else if (statusType === 'shock') tags.add('shock');
  else if (statusType === 'hex') tags.add('hex');
}

function collectCardEffectArchetypes(
  effects: readonly CardEffect[],
  tags: Set<ArchetypeId>,
  config?: GameConfig,
): void {
  for (const eff of effects) {
    switch (eff.kind) {
      case 'buildTower': {
        const t = config?.towers.get(eff.towerId);
        if (t) {
          if (t.element === 'fire' || t.onHit.some((s) => s.type === 'burn')) tags.add('burn');
          if (t.element === 'frost' || t.onHit.some((s) => s.type === 'chill')) tags.add('chill');
          if (t.element === 'lightning' || t.onHit.some((s) => s.type === 'shock')) tags.add('shock');
          if (t.onHit.some((s) => s.type === 'hex') || t.hexBonus) tags.add('hex');
          if (t.id === 'arc_pylon' || t.id === 'storm_spire') tags.add('charge');
          if (t.id === 'bastion_turret') tags.add('trap');
          if (t.id === 'repeater_tower') tags.add('burn');
        }
        break;
      }
      case 'buildStructure': {
        const s = config?.structures.get(eff.structureId);
        if (s) {
          if (s.kind === 'trap' || s.kind === 'barricade') tags.add('trap');
          if (s.trigger?.applyStatus.some((st) => st.type === 'chill')) tags.add('chill');
          if (s.trigger?.applyStatus.some((st) => st.type === 'hex')) tags.add('hex');
          if (s.trigger?.applyStatus.some((st) => st.type === 'burn')) tags.add('burn');
          if (s.trigger?.applyStatus.some((st) => st.type === 'shock')) tags.add('shock');
        }
        break;
      }
      case 'combustAll':
        tags.add('burn');
        break;
      case 'shatterFrozen':
        tags.add('chill');
        tags.add('burn');
        break;
      case 'detonateAllTraps':
      case 'trapRecharge':
      case 'barricadeHeal':
      case 'barricadeInvuln':
        tags.add('trap');
        break;
      case 'detonateHex':
      case 'spreadHex':
      case 'suppliesFromHex':
        tags.add('hex');
        break;
      case 'gainCharge':
      case 'consumeChargeDamage':
      case 'convertCharge':
      case 'chargeScaledDamageAll':
      case 'towerChargeScaling':
      case 'nextSpellRepeat':
        tags.add('charge');
        break;
      case 'areaDamage':
      case 'chainDamage':
      case 'randomHits':
      case 'damageAll':
      case 'singleTarget':
      case 'timedStrike':
      case 'sweepBeam':
        addElementTag(eff.element, tags);
        if ('applyStatus' in eff && eff.applyStatus) {
          addStatusTag(eff.applyStatus.type, tags);
        }
        break;
      case 'damageStatused':
        addStatusTag(eff.status, tags);
        break;
      case 'applyStatusAll':
      case 'areaStatus':
      case 'towerOnHitStatus':
        addStatusTag(eff.status.type, tags);
        break;
      case 'battlePower': {
        const power = config?.powers.get(eff.powerId);
        if (power) {
          collectHookEffectArchetypes(power.effects, tags, config);
        }
        break;
      }
      case 'conditional':
        collectCardEffectArchetypes(eff.then, tags, config);
        break;
      default:
        break;
    }
  }
}

function collectHookEffectArchetypes(
  effects: readonly HookEffect[],
  tags: Set<ArchetypeId>,
  config?: GameConfig,
): void {
  for (const eff of effects) {
    switch (eff.kind) {
      case 'ashFuse':
      case 'burnMaxStacks':
      case 'burnNoExpire':
      case 'unlimitedBurn':
        tags.add('burn');
        break;
      case 'plagueLantern':
        tags.add('hex');
        break;
      case 'quenchPrism':
      case 'chillDurationMul':
      case 'permanentChill':
        tags.add('chill');
        break;
      case 'staticRing':
        tags.add('shock');
        break;
      case 'clockworkReloader':
      case 'recoilWinch':
      case 'trapChargesAdd':
      case 'trapDamageMul':
      case 'barricadeHpMul':
      case 'startRandomTraps':
        tags.add('trap');
        break;
      case 'resonanceCoil':
      case 'startCharge':
      case 'maxCharge':
      case 'overloadDamagePerStack':
        tags.add('charge');
        break;
      case 'elementDamageMul':
        addElementTag(eff.element, tags);
        break;
      case 'enemySpawnStatus':
        addStatusTag(eff.status.type, tags);
        break;
      case 'firstTowerBoost':
        collectCardEffectArchetypes([eff.effect], tags, config);
        break;
      case 'trigger':
        if (eff.on === 'spellPlayed') {
          tags.add('charge');
        }
        if (eff.filter?.minHex !== undefined && eff.filter.minHex > 0) {
          tags.add('hex');
        }
        collectCardEffectArchetypes(eff.effects, tags, config);
        break;
      default:
        break;
    }
  }
}

export function inferCardArchetypes(card: CardDef, config: GameConfig): ArchetypeId[] {
  const tags = new Set<ArchetypeId>();

  const buildsLanternOnly =
    card.effects.length > 0 &&
    card.effects.every(
      (eff) =>
        eff.kind === 'buildStructure' &&
        config.structures.get(eff.structureId)?.kind === 'lantern',
    );
  if ((card.type === 'trap' || card.type === 'barricade') && !buildsLanternOnly) {
    tags.add('trap');
  }

  collectCardEffectArchetypes(card.effects, tags, config);

  return Array.from(tags);
}

export function inferRelicArchetypes(relic: RelicDef, config?: GameConfig): ArchetypeId[] {
  const tags = new Set<ArchetypeId>();
  collectHookEffectArchetypes(relic.effects, tags, config);
  return Array.from(tags);
}

export function computeDeckArchetypeScores(
  deck: readonly CardInstance[],
  relics: readonly { id: RelicId }[],
  config: GameConfig,
): Record<ArchetypeId, number> {
  const scores: Record<ArchetypeId, number> = {
    burn: 0,
    hex: 0,
    chill: 0,
    shock: 0,
    trap: 0,
    charge: 0,
  };
  for (const inst of deck) {
    const id = baseCardId(inst);
    const def = config.cards.get(id);
    if (!def) continue;
    for (const tag of inferCardArchetypes(def, config)) {
      scores[tag] += 1;
    }
  }
  for (const r of relics) {
    const def = config.relics.get(r.id);
    if (!def) continue;
    for (const tag of inferRelicArchetypes(def, config)) {
      scores[tag] += 2;
    }
  }
  return scores;
}

/**
 * Returns the top 1..2 active archetypes in the player's deck (score >= 2),
 * used for 1.6x soft affinity weighting without locking the player out of pivoting.
 */
export function getTopDeckArchetypes(
  deck: readonly CardInstance[],
  relics: readonly { id: RelicId }[],
  config: GameConfig,
): ArchetypeId[] {
  const scores = computeDeckArchetypeScores(deck, relics, config);
  return ALL_ARCHETYPES.filter((a) => scores[a] >= 2)
    .sort((a, b) => scores[b] - scores[a])
    .slice(0, 2);
}

export function cardAffinityWeight(
  card: CardDef,
  topArchetypes: readonly ArchetypeId[],
  config: GameConfig,
): number {
  if (topArchetypes.length === 0) return 1.0;
  const tags = inferCardArchetypes(card, config);
  return tags.some((t) => topArchetypes.includes(t)) ? 1.6 : 1.0;
}

interface StarterEnablers {
  counts: Map<string, number>;
  hasTrap: boolean;
  hasBarricade: boolean;
  hasBurn: boolean;
  hasChill: boolean;
  hasShock: boolean;
  hasHex: boolean;
  hasCharge: boolean;
}

function inspectStarterEnablers(
  keeper: KeeperId,
  config: GameConfig,
  deckOverride?: readonly CardInstance[],
): StarterEnablers {
  const counts = new Map<string, number>();
  let hasTrap = false;
  let hasBarricade = false;
  let hasBurn = false;
  let hasChill = false;
  let hasShock = false;
  let hasHex = false;
  let hasCharge = false;

  const markStatus = (st: string): void => {
    if (st === 'burn') hasBurn = true;
    else if (st === 'chill') hasChill = true;
    else if (st === 'shock') hasShock = true;
    else if (st === 'hex') hasHex = true;
  };

  const inspectCard = (cardId: string, copies: number): void => {
    counts.set(cardId, (counts.get(cardId) ?? 0) + copies);
    const def = config.cards.get(cardId);
    if (!def) return;
    for (const eff of def.effects) {
      if (eff.kind === 'buildStructure') {
        const sDef = config.structures.get(eff.structureId);
        if (sDef?.kind === 'trap') hasTrap = true;
        if (sDef?.kind === 'barricade') hasBarricade = true;
        if (sDef?.trigger) {
          for (const st of sDef.trigger.applyStatus) markStatus(st.type);
        }
      } else if (eff.kind === 'buildTower') {
        const tDef = config.towers.get(eff.towerId);
        if (tDef) {
          for (const st of tDef.onHit) markStatus(st.type);
          if (tDef.id === 'arc_pylon') hasCharge = true;
        }
      } else if (eff.kind === 'gainCharge') {
        hasCharge = true;
      } else if (
        eff.kind === 'applyStatusAll' ||
        eff.kind === 'areaStatus' ||
        eff.kind === 'towerOnHitStatus'
      ) {
        markStatus(eff.status.type);
      } else if ('applyStatus' in eff && eff.applyStatus) {
        markStatus(eff.applyStatus.type);
      }
    }
  };

  if (deckOverride && deckOverride.length > 0) {
    for (const inst of deckOverride) {
      inspectCard(baseCardId(inst), 1);
    }
  } else {
    const kDef = config.keepers.get(keeper);
    if (kDef) {
      for (const entry of kDef.starterDeck) {
        inspectCard(entry.card, entry.count);
      }
    }
  }

  return { counts, hasTrap, hasBarricade, hasBurn, hasChill, hasShock, hasHex, hasCharge };
}

function isDeadFloor0Spell(card: CardDef, enablers: StarterEnablers): boolean {
  if (card.type !== 'spell') return false;
  const hasStandaloneDamage = card.effects.some(
    (e) =>
      e.kind === 'areaDamage' ||
      e.kind === 'damageAll' ||
      e.kind === 'singleTarget' ||
      e.kind === 'chainDamage' ||
      e.kind === 'randomHits' ||
      e.kind === 'sweepBeam',
  );
  for (const eff of card.effects) {
    if ((eff.kind === 'detonateAllTraps' || eff.kind === 'trapRecharge') && !enablers.hasTrap) {
      return true;
    }
    if ((eff.kind === 'barricadeHeal' || eff.kind === 'barricadeInvuln') && !enablers.hasBarricade) {
      return true;
    }
    if (eff.kind === 'combustAll' && !enablers.hasBurn) {
      return true;
    }
    if (eff.kind === 'shatterFrozen' && !enablers.hasChill) {
      return true;
    }
    if (
      (eff.kind === 'detonateHex' || eff.kind === 'spreadHex' || eff.kind === 'suppliesFromHex') &&
      !enablers.hasHex
    ) {
      return true;
    }
    if (
      (eff.kind === 'consumeChargeDamage' ||
        eff.kind === 'convertCharge' ||
        eff.kind === 'chargeScaledDamageAll') &&
      !enablers.hasCharge
    ) {
      return true;
    }
    if (eff.kind === 'damageStatused' && !hasStandaloneDamage) {
      if (eff.status === 'burn' && !enablers.hasBurn) return true;
      if (eff.status === 'chill' && !enablers.hasChill) return true;
      if (eff.status === 'shock' && !enablers.hasShock) return true;
      if (eff.status === 'hex' && !enablers.hasHex) return true;
    }
  }
  return false;
}

/**
 * Floor 0 Soft Archetype Anchor:
 * Offers `count` cards representing distinct archetypes so the player immediately sees
 * clear build directions right after their very first battle.
 */
export function pickAnchorCards(
  cardPool: readonly CardDef[],
  keeper: KeeperId,
  count: number,
  rng: Rng,
  config: GameConfig,
  excludeIds: ReadonlySet<string> = new Set(),
  currentDeck?: readonly CardInstance[],
): CardDef[] {
  const keeperOrder: Record<KeeperId, ArchetypeId[]> = {
    lamplighter: ['burn', 'chill', 'trap', 'shock', 'hex', 'charge'],
    stormcaller: ['charge', 'shock', 'burn', 'chill', 'trap', 'hex'],
    mistweaver: ['hex', 'chill', 'trap', 'burn', 'shock', 'charge'],
    ironwarden: ['trap', 'burn', 'chill', 'shock', 'hex', 'charge'],
  };
  const enablers = inspectStarterEnablers(keeper, config, currentDeck);

  // Filter archOrder to archetypes that actually have eligible common/uncommon cards in cardPool
  const availableArchs = new Set<ArchetypeId>();
  for (const c of cardPool) {
    if (excludeIds.has(c.id)) continue;
    if (c.rarity !== 'common' && c.rarity !== 'uncommon') continue;
    if (isDeadFloor0Spell(c, enablers)) continue;
    for (const tag of inferCardArchetypes(c, config)) {
      availableArchs.add(tag);
    }
  }

  const preferred = (keeperOrder[keeper] ?? [...ALL_ARCHETYPES]).filter((a) =>
    availableArchs.has(a),
  );
  // Guarantee keeper's top 1 available archetype + shuffle remaining deterministically
  const rest = preferred.slice(1);
  rng.shuffle(rest);
  const archOrder = preferred.length > 0 ? [preferred[0]!, ...rest] : [];

  const picked: CardDef[] = [];
  const usedIds = new Set<string>(excludeIds);

  const isConstruction = (t: string): boolean =>
    t === 'tower' || t === 'boost' || t === 'trap' || t === 'barricade';

  const pickFromEligible = (cands: CardDef[]): CardDef => {
    const nonDup = cands.filter((c) => (enablers.counts.get(c.id) ?? 0) < 2);
    const pool = nonDup.length > 0 ? nonDup : cands;
    return rng.weighted(pool, (c) => {
      let w = c.rarity === 'uncommon' ? 1.5 : 1.0;
      if (c.pool === keeper) w *= 1.35;
      return w;
    });
  };

  const skippedArchs: ArchetypeId[] = [];

  for (const arch of archOrder) {
    if (picked.length >= count) break;
    const slotIdx = picked.length;
    let eligible = cardPool.filter(
      (c) =>
        !usedIds.has(c.id) &&
        (c.rarity === 'common' || c.rarity === 'uncommon') &&
        !isDeadFloor0Spell(c, enablers) &&
        inferCardArchetypes(c, config).includes(arch),
    );
    if (slotIdx === 0) {
      const cons = eligible.filter((c) => isConstruction(c.type));
      if (cons.length > 0) eligible = cons;
      else {
        skippedArchs.push(arch);
        continue;
      }
    } else if (slotIdx === 1) {
      const sp = eligible.filter((c) => c.type === 'spell');
      if (sp.length > 0) eligible = sp;
      else {
        skippedArchs.push(arch);
        continue;
      }
    }
    if (eligible.length === 0) continue;
    const chosen = pickFromEligible(eligible);
    usedIds.add(chosen.id);
    picked.push(chosen);
  }

  // Second pass over archetypes skipped due to slot 0/1 type constraints
  for (const arch of skippedArchs) {
    if (picked.length >= count) break;
    const eligible = cardPool.filter(
      (c) =>
        !usedIds.has(c.id) &&
        (c.rarity === 'common' || c.rarity === 'uncommon') &&
        !isDeadFloor0Spell(c, enablers) &&
        inferCardArchetypes(c, config).includes(arch),
    );
    if (eligible.length === 0) continue;
    const chosen = pickFromEligible(eligible);
    usedIds.add(chosen.id);
    picked.push(chosen);
  }

  // Fallback fill if pool is unusually small (still preferring live, non-duplicate cards)
  while (picked.length < count) {
    let rem = cardPool.filter((c) => !usedIds.has(c.id) && !isDeadFloor0Spell(c, enablers));
    if (rem.length === 0) {
      rem = cardPool.filter((c) => !usedIds.has(c.id));
    }
    if (rem.length === 0) break;
    const nonDup = rem.filter((c) => (enablers.counts.get(c.id) ?? 0) < 2);
    const c = rng.pick(nonDup.length > 0 ? nonDup : rem);
    usedIds.add(c.id);
    picked.push(c);
  }

  return picked;
}

function inferKeeperFromRun(
  ownedRelics: readonly { id: RelicId }[],
  deck: readonly CardInstance[],
  config: GameConfig,
): KeeperId | null {
  for (const r of ownedRelics) {
    const def = config.relics.get(r.id);
    if (def && def.pool !== 'neutral') return def.pool;
  }
  for (const inst of deck) {
    const def = config.cards.get(baseCardId(inst));
    if (def && def.pool !== 'neutral' && def.pool !== 'curse') return def.pool;
  }
  return null;
}

/**
 * Picks 3 distinct rule-bending core engine relics for Act 1 Treasure (3-pick-1),
 * boosting relics matching the player's current deck archetypes while keeping variety.
 * Also filters out any archetype-tagged relic that has zero matching cards in the
 * keeper's unlocked card pool (or neutral pool + current deck) so dead relics never leak.
 */
export function pickCoreEngineRelicChoices(
  relicPool: readonly RelicDef[],
  deck: readonly CardInstance[],
  ownedRelics: readonly { id: RelicId }[],
  count: number,
  rng: Rng,
  config: GameConfig,
  keeper?: KeeperId,
  unlockedCardPool?: readonly CardDef[],
): RelicDef[] {
  const topArch = getTopDeckArchetypes(deck, ownedRelics, config);
  const supportedArchetypes = new Set<ArchetypeId>();

  for (const inst of deck) {
    const def = config.cards.get(baseCardId(inst));
    if (!def) continue;
    for (const tag of inferCardArchetypes(def, config)) {
      supportedArchetypes.add(tag);
    }
  }

  if (unlockedCardPool) {
    for (const card of unlockedCardPool) {
      for (const tag of inferCardArchetypes(card, config)) {
        supportedArchetypes.add(tag);
      }
    }
  } else {
    const effectiveKeeper = keeper ?? inferKeeperFromRun(ownedRelics, deck, config);
    for (const card of config.cards.values()) {
      if (card.type === 'curse') continue;
      if (
        card.pool === 'neutral' ||
        (effectiveKeeper !== null && card.pool === effectiveKeeper)
      ) {
        for (const tag of inferCardArchetypes(card, config)) {
          supportedArchetypes.add(tag);
        }
      }
    }
  }

  const available = relicPool.filter((r) => {
    if (r.rarity !== 'common' && r.rarity !== 'uncommon' && r.rarity !== 'rare') return false;
    const tags = inferRelicArchetypes(r, config);
    if (tags.length === 0) return true;
    return tags.some((t) => supportedArchetypes.has(t));
  });

  const picked: RelicDef[] = [];
  const used = new Set<RelicId>();

  while (picked.length < count) {
    const cands = available.filter((r) => !used.has(r.id));
    if (cands.length === 0) break;
    const chosen = rng.weighted(cands, (r) => {
      let w = CORE_ENGINE_RELIC_IDS.has(r.id) ? 3.2 : r.tag === 'rule' ? 1.6 : 0.7;
      const tags = inferRelicArchetypes(r, config);
      if (topArch.length > 0 && tags.some((t) => topArch.includes(t))) {
        w *= 1.8;
      }
      return w;
    });
    used.add(chosen.id);
    picked.push(chosen);
  }

  return picked;
}
