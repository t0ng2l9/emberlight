import { tileKey } from '../math';
import type {
  AchievementDef,
  ActDef,
  AffixDef,
  AscensionDef,
  CardDef,
  CardEffect,
  ConsumableDef,
  EnemyAbility,
  EnemyDef,
  EventDef,
  EventOutcome,
  HookEffect,
  KeeperDef,
  MapDef,
  ModifierDef,
  PowerDef,
  PrologueDef,
  RelicDef,
  StructureDef,
  TowerDef,
  UnlockLevelDef,
  UnlockRule,
} from '../types';

export interface ValidatedCollections {
  keepers: KeeperDef[];
  cards: CardDef[];
  towers: TowerDef[];
  structures: StructureDef[];
  enemies: EnemyDef[];
  affixes: AffixDef[];
  maps: MapDef[];
  acts: ActDef[];
  relics: RelicDef[];
  powers: PowerDef[];
  consumables: ConsumableDef[];
  events: EventDef[];
  ascension: AscensionDef[];
  modifiers: ModifierDef[];
  unlocks: UnlockLevelDef[];
  achievements: AchievementDef[];
  prologue: PrologueDef;
}

const MAP_COLS = 20;
const MAP_ROWS = 12;

function inMapBounds(col: number, row: number): boolean {
  return col >= 0 && col < MAP_COLS && row >= 0 && row < MAP_ROWS;
}

export function validateCrossRefs(data: ValidatedCollections): string[] {
  const errors: string[] = [];

  const keeperIds = new Set<string>();
  const cardById = new Map<string, CardDef>();
  const towerIds = new Set<string>();
  const structureIds = new Set<string>();
  const enemyById = new Map<string, EnemyDef>();
  const affixIds = new Set<string>();
  const mapById = new Map<string, MapDef>();
  const relicById = new Map<string, RelicDef>();
  const powerIds = new Set<string>();
  const consumableById = new Map<string, ConsumableDef>();
  const eventById = new Map<string, EventDef>();

  const registerUnique = <T extends { id: string }>(
    list: readonly T[],
    label: string,
    target: Set<string> | Map<string, T>,
  ): void => {
    list.forEach((item, idx) => {
      if (target.has(item.id)) {
        errors.push(`${label}[${idx}].id: duplicate id "${item.id}"`);
      } else if (target instanceof Map) {
        target.set(item.id, item);
      } else {
        target.add(item.id);
      }
    });
  };

  registerUnique(data.keepers, 'keepers', keeperIds);
  registerUnique(data.cards, 'cards', cardById);
  registerUnique(data.towers, 'towers', towerIds);
  registerUnique(data.structures, 'structures', structureIds);
  registerUnique(data.enemies, 'enemies', enemyById);
  registerUnique(data.affixes, 'affixes', affixIds);
  registerUnique(data.maps, 'maps', mapById);
  registerUnique(data.relics, 'relics', relicById);
  registerUnique(data.powers, 'powers', powerIds);
  registerUnique(data.consumables, 'consumables', consumableById);
  registerUnique(data.events, 'events', eventById);

  const checkCardEffect = (effect: CardEffect, path: string): void => {
    switch (effect.kind) {
      case 'buildTower':
        if (!towerIds.has(effect.towerId)) {
          errors.push(`${path}.towerId: unknown tower "${effect.towerId}"`);
        }
        break;
      case 'buildStructure':
        if (!structureIds.has(effect.structureId)) {
          errors.push(`${path}.structureId: unknown structure "${effect.structureId}"`);
        }
        break;
      case 'battlePower':
        if (!powerIds.has(effect.powerId)) {
          errors.push(`${path}.powerId: unknown power "${effect.powerId}"`);
        }
        break;
      case 'conditional':
        effect.then.forEach((sub, j) => checkCardEffect(sub, `${path}.then[${j}]`));
        break;
      default:
        break;
    }
  };

  const checkHookEffect = (effect: HookEffect, path: string): void => {
    if (effect.kind === 'firstTowerBoost') {
      checkCardEffect(effect.effect, `${path}.effect`);
    } else if (effect.kind === 'trigger') {
      effect.effects.forEach((sub, j) => checkCardEffect(sub, `${path}.effects[${j}]`));
    } else if (effect.kind === 'onPickup' && effect.addCurse !== undefined) {
      const curse = cardById.get(effect.addCurse);
      if (!curse || curse.type !== 'curse') {
        errors.push(`${path}.addCurse: unknown curse card "${effect.addCurse}"`);
      }
    } else if (effect.kind === 'startCurse') {
      const curse = cardById.get(effect.card);
      if (!curse || curse.type !== 'curse') {
        errors.push(`${path}.card: unknown curse card "${effect.card}"`);
      }
    } else if (effect.kind === 'resonanceCoil' && effect.grantCard !== undefined) {
      if (!cardById.has(effect.grantCard)) {
        errors.push(`${path}.grantCard: unknown card "${effect.grantCard}"`);
      }
    }
  };

  // 1. Cards
  const cardFrames = new Set<number>();
  data.cards.forEach((card, i) => {
    if (card.name.trim().length === 0 || card.name.length > 24) {
      errors.push(`cards[${i}].name: "${card.name}" must be 1..24 characters`);
    }
    if (card.iconFrame < 0 || card.iconFrame >= data.cards.length) {
      errors.push(`cards[${i}].iconFrame: ${card.iconFrame} out of range 0..${data.cards.length - 1}`);
    } else if (cardFrames.has(card.iconFrame)) {
      errors.push(`cards[${i}].iconFrame: duplicate iconFrame ${card.iconFrame}`);
    }
    cardFrames.add(card.iconFrame);

    if (card.pool !== 'neutral' && card.pool !== 'curse' && !keeperIds.has(card.pool)) {
      errors.push(`cards[${i}].pool: unknown keeper "${card.pool}"`);
    }
    card.effects.forEach((eff, j) => checkCardEffect(eff, `cards[${i}].effects[${j}]`));
    card.upgraded.effects?.forEach((eff, j) =>
      checkCardEffect(eff, `cards[${i}].upgraded.effects[${j}]`),
    );
  });

  // 2. Keepers
  const portraitFrames = new Set<number>();
  data.keepers.forEach((keeper, i) => {
    if (portraitFrames.has(keeper.portraitFrame) || keeper.portraitFrame >= data.keepers.length) {
      errors.push(`keepers[${i}].portraitFrame: invalid or duplicate ${keeper.portraitFrame}`);
    }
    portraitFrames.add(keeper.portraitFrame);

    let deckCount = 0;
    keeper.starterDeck.forEach((entry, j) => {
      deckCount += entry.count;
      if (!cardById.has(entry.card)) {
        errors.push(`keepers[${i}].starterDeck[${j}].card: unknown card "${entry.card}"`);
      }
    });
    if (deckCount !== 10) {
      errors.push(`keepers[${i}].starterDeck: expected 10 cards, got ${deckCount}`);
    }

    if (!relicById.has(keeper.starterRelic)) {
      errors.push(`keepers[${i}].starterRelic: unknown relic "${keeper.starterRelic}"`);
    }
    if (!relicById.has(keeper.altStarterRelic)) {
      errors.push(`keepers[${i}].altStarterRelic: unknown relic "${keeper.altStarterRelic}"`);
    }

    for (let lvl = 2; lvl <= 7; lvl++) {
      const matches = data.cards.filter(
        (c) => c.pool === keeper.id && c.unlock.type === 'mastery' && c.unlock.level === lvl,
      );
      if (matches.length !== 1) {
        errors.push(
          `keepers[${i}]: expected exactly 1 mastery level ${lvl} card for "${keeper.id}", found ${matches.length}`,
        );
      }
    }
  });

  // 3. Enemies & Affixes
  const checkAbility = (ability: EnemyAbility, path: string): void => {
    switch (ability.kind) {
      case 'onDeathSpawn':
      case 'summon':
      case 'splitAtHp':
        if (!enemyById.has(ability.enemy)) {
          errors.push(`${path}.enemy: unknown enemy "${ability.enemy}"`);
        }
        break;
      case 'phaseImmune':
        if (ability.summon && !enemyById.has(ability.summon.enemy)) {
          errors.push(`${path}.summon.enemy: unknown enemy "${ability.summon.enemy}"`);
        }
        break;
      case 'bossPhases':
        ability.phases.forEach((phase, pIdx) => {
          if (phase.summonNow && !enemyById.has(phase.summonNow.enemy)) {
            errors.push(`${path}.phases[${pIdx}].summonNow.enemy: unknown enemy "${phase.summonNow.enemy}"`);
          }
          phase.addAbilities.forEach((sub, sIdx) =>
            checkAbility(sub, `${path}.phases[${pIdx}].addAbilities[${sIdx}]`),
          );
        });
        break;
      default:
        break;
    }
  };

  data.enemies.forEach((enemy, i) => {
    enemy.abilities.forEach((ab, j) => checkAbility(ab, `enemies[${i}].abilities[${j}]`));
  });
  data.affixes.forEach((affix, i) => {
    affix.addAbilities.forEach((ab, j) => checkAbility(ab, `affixes[${i}].addAbilities[${j}]`));
  });

  // 4. Maps
  data.maps.forEach((map, i) => {
    const allPathTiles = new Set<string>();
    const core = map.paths[0]?.[map.paths[0].length - 1];
    map.paths.forEach((path, pIdx) => {
      const singlePathTiles = new Set<string>();
      for (let w = 0; w < path.length; w++) {
        const pt = path[w]!;
        if (!inMapBounds(pt.col, pt.row)) {
          errors.push(`maps[${i}].paths[${pIdx}][${w}]: (${pt.col},${pt.row}) out of bounds`);
        }
        if (w > 0) {
          const prev = path[w - 1]!;
          const dc = pt.col - prev.col;
          const dr = pt.row - prev.row;
          const isOrtho = (dc === 0 && dr !== 0) || (dr === 0 && dc !== 0);
          if (!isOrtho) {
            errors.push(
              `maps[${i}].paths[${pIdx}][${w}]: non-orthogonal segment (${prev.col},${prev.row})->(${pt.col},${pt.row})`,
            );
            continue;
          }
          const stepC = Math.sign(dc);
          const stepR = Math.sign(dr);
          let c = prev.col + (w === 1 ? 0 : stepC);
          let r = prev.row + (w === 1 ? 0 : stepR);
          if (w === 1) {
            const firstKey = tileKey({ col: prev.col, row: prev.row });
            singlePathTiles.add(firstKey);
            allPathTiles.add(firstKey);
            c = prev.col + stepC;
            r = prev.row + stepR;
          }
          while (true) {
            const k = tileKey({ col: c, row: r });
            if (singlePathTiles.has(k)) {
              errors.push(`maps[${i}].paths[${pIdx}]: path self-overlaps at (${c},${r})`);
            }
            singlePathTiles.add(k);
            allPathTiles.add(k);
            if (c === pt.col && r === pt.row) {
              break;
            }
            c += stepC;
            r += stepR;
          }
        }
      }
      const end = path[path.length - 1];
      if (core && end && (end.col !== core.col || end.row !== core.row)) {
        errors.push(
          `maps[${i}].paths[${pIdx}]: endpoint (${end.col},${end.row}) differs from path 0 endpoint (${core.col},${core.row})`,
        );
      }
    });

    const rockKeys = new Set<string>();
    map.blocked.forEach((rock, rIdx) => {
      if (!inMapBounds(rock.col, rock.row)) {
        errors.push(`maps[${i}].blocked[${rIdx}]: (${rock.col},${rock.row}) out of bounds`);
      }
      const k = tileKey(rock);
      if (rockKeys.has(k)) {
        errors.push(`maps[${i}].blocked[${rIdx}]: duplicate rock at (${rock.col},${rock.row})`);
      }
      rockKeys.add(k);
      if (allPathTiles.has(k)) {
        errors.push(`maps[${i}].blocked[${rIdx}]: rock overlaps path tile (${rock.col},${rock.row})`);
      }
    });

    const specialKeys = new Set<string>();
    (map.specialTiles ?? []).forEach((st, sIdx) => {
      if (!inMapBounds(st.col, st.row)) {
        errors.push(`maps[${i}].specialTiles[${sIdx}]: (${st.col},${st.row}) out of bounds`);
      }
      const k = tileKey(st);
      if (specialKeys.has(k)) {
        errors.push(`maps[${i}].specialTiles[${sIdx}]: duplicate special tile at (${st.col},${st.row})`);
      }
      specialKeys.add(k);
      if (st.kind === 'mire') {
        if (!allPathTiles.has(k)) {
          errors.push(`maps[${i}].specialTiles[${sIdx}]: mire must be on path (${st.col},${st.row})`);
        }
      } else {
        if (allPathTiles.has(k) || rockKeys.has(k)) {
          errors.push(
            `maps[${i}].specialTiles[${sIdx}]: ${st.kind} must be on buildable ground (${st.col},${st.row})`,
          );
        }
      }
    });
  });

  // 5. Acts
  const actIndices = data.acts.map((a) => a.index);
  if (
    data.acts.length !== 4 ||
    actIndices[0] !== 1 ||
    actIndices[1] !== 2 ||
    actIndices[2] !== 3 ||
    actIndices[3] !== 4
  ) {
    errors.push(`acts: expected 4 acts with indices 1,2,3,4, got [${actIndices.join(',')}]`);
  }
  data.acts.forEach((act, i) => {
    act.pool.forEach((entry, j) => {
      if (!enemyById.has(entry.enemy)) {
        errors.push(`acts[${i}].pool[${j}].enemy: unknown enemy "${entry.enemy}"`);
      }
    });
    act.elitePool.forEach((entry, j) => {
      if (!enemyById.has(entry.enemy)) {
        errors.push(`acts[${i}].elitePool[${j}].enemy: unknown enemy "${entry.enemy}"`);
      }
    });
    act.bosses.forEach((bossId, j) => {
      if (!enemyById.has(bossId)) {
        errors.push(`acts[${i}].bosses[${j}]: unknown enemy "${bossId}"`);
      }
    });
    act.normalMaps.forEach((mapId, j) => {
      if (!mapById.has(mapId)) {
        errors.push(`acts[${i}].normalMaps[${j}]: unknown map "${mapId}"`);
      }
    });
    if (!mapById.has(act.bossMap)) {
      errors.push(`acts[${i}].bossMap: unknown map "${act.bossMap}"`);
    }
    act.events.forEach((evId, j) => {
      if (!eventById.has(evId)) {
        errors.push(`acts[${i}].events[${j}]: unknown event "${evId}"`);
      }
    });
  });

  // 6. Relics, Powers, Consumables, Ascension, Modifiers
  const relicFrames = new Set<number>();
  data.relics.forEach((relic, i) => {
    if (relic.pool !== 'neutral' && !keeperIds.has(relic.pool)) {
      errors.push(`relics[${i}].pool: unknown keeper "${relic.pool}"`);
    }
    if (relic.iconFrame < 0 || relic.iconFrame >= data.relics.length || relicFrames.has(relic.iconFrame)) {
      errors.push(`relics[${i}].iconFrame: invalid or duplicate ${relic.iconFrame}`);
    }
    relicFrames.add(relic.iconFrame);
    relic.effects.forEach((eff, j) => checkHookEffect(eff, `relics[${i}].effects[${j}]`));
  });

  data.powers.forEach((power, i) => {
    power.effects.forEach((eff, j) => checkHookEffect(eff, `powers[${i}].effects[${j}]`));
  });

  const consumableFrames = new Set<number>();
  data.consumables.forEach((cons, i) => {
    if (
      cons.iconFrame < 0 ||
      cons.iconFrame >= data.consumables.length ||
      consumableFrames.has(cons.iconFrame)
    ) {
      errors.push(`consumables[${i}].iconFrame: invalid or duplicate ${cons.iconFrame}`);
    }
    consumableFrames.add(cons.iconFrame);
    cons.effects.forEach((eff, j) => checkCardEffect(eff, `consumables[${i}].effects[${j}]`));
  });

  data.ascension.forEach((asc, i) => {
    if (asc.level !== i + 1) {
      errors.push(`ascension[${i}].level: expected ${i + 1}, got ${asc.level}`);
    }
    asc.effects.forEach((eff, j) => checkHookEffect(eff, `ascension[${i}].effects[${j}]`));
  });

  const modIds = new Set<string>();
  data.modifiers.forEach((mod, i) => {
    if (modIds.has(mod.id)) {
      errors.push(`modifiers[${i}].id: duplicate id "${mod.id}"`);
    }
    modIds.add(mod.id);
    mod.effects.forEach((eff, j) => checkHookEffect(eff, `modifiers[${i}].effects[${j}]`));
  });

  // 7. Events
  const checkOutcome = (out: EventOutcome, path: string): void => {
    switch (out.kind) {
      case 'card':
        if (
          out.card !== 'randomCommon' &&
          out.card !== 'randomUncommon' &&
          out.card !== 'randomRare' &&
          !cardById.has(out.card)
        ) {
          errors.push(`${path}.card: unknown card "${out.card}"`);
        }
        break;
      case 'relic':
        if (
          out.relic !== 'randomCommon' &&
          out.relic !== 'randomUncommon' &&
          out.relic !== 'randomRare' &&
          !relicById.has(out.relic)
        ) {
          errors.push(`${path}.relic: unknown relic "${out.relic}"`);
        }
        break;
      case 'consumable':
        if (out.consumable !== 'random' && !consumableById.has(out.consumable)) {
          errors.push(`${path}.consumable: unknown consumable "${out.consumable}"`);
        }
        break;
      case 'curse': {
        const curse = cardById.get(out.card);
        if (!curse || curse.type !== 'curse') {
          errors.push(`${path}.card: unknown curse card "${out.card}"`);
        }
        break;
      }
      case 'chance':
        out.success.forEach((s, j) => checkOutcome(s, `${path}.success[${j}]`));
        out.failure.forEach((f, j) => checkOutcome(f, `${path}.failure[${j}]`));
        break;
      default:
        break;
    }
  };

  data.events.forEach((ev, i) => {
    ev.choices.forEach((ch, cIdx) => {
      ch.outcomes.forEach((out, oIdx) => checkOutcome(out, `events[${i}].choices[${cIdx}].outcomes[${oIdx}]`));
    });
  });

  // 8. Unlocks bidirectional consistency
  const expectedTokenLevel = new Map<string, number>();
  const registerAccountRule = (token: string, rule: UnlockRule, path: string): void => {
    if (rule.type === 'account') {
      if (expectedTokenLevel.has(token)) {
        errors.push(`${path}: duplicate account unlock token "${token}"`);
      }
      expectedTokenLevel.set(token, rule.level);
    }
  };

  data.keepers.forEach((k, i) => registerAccountRule(`keeper:${k.id}`, k.unlock, `keepers[${i}].unlock`));
  data.cards.forEach((c, i) => registerAccountRule(`card:${c.id}`, c.unlock, `cards[${i}].unlock`));
  data.relics.forEach((r, i) => registerAccountRule(`relic:${r.id}`, r.unlock, `relics[${i}].unlock`));
  data.consumables.forEach((c, i) =>
    registerAccountRule(`consumable:${c.id}`, c.unlock, `consumables[${i}].unlock`),
  );
  data.events.forEach((e, i) => registerAccountRule(`event:${e.id}`, e.unlock, `events[${i}].unlock`));

  const seenUnlockTokens = new Map<string, number>();
  data.unlocks.forEach((entry, i) => {
    const expectedLevel = i + 2;
    if (entry.level !== expectedLevel) {
      errors.push(`unlocks[${i}].level: expected ${expectedLevel}, got ${entry.level}`);
    }
    entry.tokens.forEach((token, tIdx) => {
      if (seenUnlockTokens.has(token)) {
        errors.push(`unlocks[${i}].tokens[${tIdx}]: duplicate unlock token "${token}"`);
      }
      seenUnlockTokens.set(token, entry.level);

      if (token.startsWith('mode:') || token.startsWith('cosmetic:')) {
        return;
      }

      const colonIdx = token.indexOf(':');
      const kind = token.slice(0, colonIdx);
      const id = token.slice(colonIdx + 1);
      let entityUnlock: UnlockRule | undefined;
      if (kind === 'keeper') entityUnlock = data.keepers.find((k) => k.id === id)?.unlock;
      else if (kind === 'card') entityUnlock = cardById.get(id)?.unlock;
      else if (kind === 'relic') entityUnlock = relicById.get(id)?.unlock;
      else if (kind === 'consumable') entityUnlock = consumableById.get(id)?.unlock;
      else if (kind === 'event') entityUnlock = eventById.get(id)?.unlock;

      if (!entityUnlock) {
        errors.push(`unlocks[${i}].tokens[${tIdx}]: unknown entity for token "${token}"`);
      } else if (entityUnlock.type !== 'account' || entityUnlock.level !== entry.level) {
        const actual =
          entityUnlock.type === 'account' ? `account:${entityUnlock.level}` : entityUnlock.type;
        errors.push(
          `unlocks[${i}].tokens[${tIdx}]: token "${token}" at level ${entry.level} mismatches entity unlock (${actual})`,
        );
      }
    });
  });

  for (const [token, lvl] of expectedTokenLevel.entries()) {
    const actualLvl = seenUnlockTokens.get(token);
    if (actualLvl !== lvl) {
      errors.push(
        `unlocks: entity token "${token}" requires account level ${lvl} in unlocks.json (found ${actualLvl ?? 'none'})`,
      );
    }
  }

  // 9. Achievements
  const achIds = new Set<string>();
  const achFrames = new Set<number>();
  data.achievements.forEach((ach, i) => {
    if (achIds.has(ach.id)) {
      errors.push(`achievements[${i}].id: duplicate id "${ach.id}"`);
    }
    achIds.add(ach.id);
    if (ach.iconFrame < 0 || ach.iconFrame >= data.achievements.length || achFrames.has(ach.iconFrame)) {
      errors.push(`achievements[${i}].iconFrame: invalid or duplicate ${ach.iconFrame}`);
    }
    achFrames.add(ach.iconFrame);

    const cond = ach.condition;
    if (cond.kind === 'defeatBoss') {
      const boss = enemyById.get(cond.boss);
      if (!boss || boss.role !== 'boss') {
        errors.push(`achievements[${i}].condition.boss: unknown boss "${cond.boss}"`);
      }
    } else if (
      (cond.kind === 'winWithKeeper' || cond.kind === 'winAscension' || cond.kind === 'masteryLevel') &&
      cond.keeper !== 'any' &&
      !keeperIds.has(cond.keeper)
    ) {
      errors.push(`achievements[${i}].condition.keeper: unknown keeper "${cond.keeper}"`);
    }
  });

  // 10. Prologue
  data.prologue.battles.forEach((battle, bIdx) => {
    const map = mapById.get(battle.map);
    if (!map) {
      errors.push(`prologue.battles[${bIdx}].map: unknown map "${battle.map}"`);
    }
    battle.deck.forEach((inst, cIdx) => {
      const baseId = inst.endsWith('+') ? inst.slice(0, -1) : inst;
      if (!cardById.has(baseId)) {
        errors.push(`prologue.battles[${bIdx}].deck[${cIdx}]: unknown card "${inst}"`);
      }
    });
    battle.waves.forEach((wave, wIdx) => {
      wave.groups.forEach((group, gIdx) => {
        if (!enemyById.has(group.enemy)) {
          errors.push(`prologue.battles[${bIdx}].waves[${wIdx}].groups[${gIdx}].enemy: unknown enemy "${group.enemy}"`);
        }
        if (map && group.spawn >= map.paths.length) {
          errors.push(
            `prologue.battles[${bIdx}].waves[${wIdx}].groups[${gIdx}].spawn: spawn ${group.spawn} >= map path count ${map.paths.length}`,
          );
        }
        group.elite?.affixes.forEach((affId, aIdx) => {
          if (!affixIds.has(affId)) {
            errors.push(
              `prologue.battles[${bIdx}].waves[${wIdx}].groups[${gIdx}].elite.affixes[${aIdx}]: unknown affix "${affId}"`,
            );
          }
        });
      });
    });
  });

  return errors;
}
