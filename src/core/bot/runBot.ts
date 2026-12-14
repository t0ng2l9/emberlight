import { type GameConfig, resolveCard } from '../config/loadConfig';
import {
  CORE_ENGINE_RELIC_IDS,
  getTopDeckArchetypes,
  inferRelicArchetypes,
} from '../run/archetypes';
import { RunManager } from '../run/runManager';
import { BattleSim } from '../sim/battleSim';
import type {
  CardInstance,
  EventChoice,
  KeeperId,
  MapNode,
  ProfileV2,
  RunSave,
  RunSummary,
} from '../types';
import { playBattle } from './battleBot';

export interface BattleTelemetryRecord {
  nodeType: string;
  ticks: number;
  result: string;
  towerDamage: number;
  spellDamage: number;
  structureDamage: number;
  openingHandHasTower: boolean;
}

export interface PlayRunResult {
  summary: RunSummary;
  battleTicks: number;
  nodes: number;
  battles: BattleTelemetryRecord[];
}

function scoreCardForDeck(
  config: GameConfig,
  inst: CardInstance,
  keeper: KeeperId,
  deckSize: number,
): number {
  const card = resolveCard(config, inst);
  if (card.type === 'curse' || card.unplayable) return -100;
  let score = 16;
  if (card.rarity === 'rare') score += 36;
  else if (card.rarity === 'uncommon') score += 20;
  if (card.isUpgraded) score += 20;
  if (card.pool === keeper) score += 12;
  if (card.effects.some((e) => e.kind === 'battlePower')) score += 30;
  if (card.effects.some((e) => e.kind === 'healCore' || e.kind === 'shieldCore')) score += 18;
  if (card.type === 'tower') {
    score += 18;
    const bt = card.effects.find((e) => e.kind === 'buildTower');
    if (bt && bt.kind === 'buildTower') {
      const tDef = config.towers.get(bt.towerId);
      if (tDef?.hitsAir) score += 12;
    }
  }
  if (keeper === 'stormcaller' && card.type === 'spell') score += 12;
  if (keeper === 'mistweaver' && (card.type === 'trap' || card.type === 'tower')) score += 12;
  if (keeper === 'ironwarden' && card.type === 'barricade') score += 12;
  if (deckSize >= 17) score -= 24;
  if (deckSize >= 21) score -= 22;
  return score;
}

function chooseNextNode(rm: RunManager, nodes: MapNode[]): MapNode {
  const run = rm.run;
  const hpRatio = run.hp / Math.max(1, run.maxHp);
  const lowHp = hpRatio < 0.78;

  let best = nodes[0]!;
  let bestScore = -1e9;

  for (const n of nodes) {
    let score = 0;
    switch (n.type) {
      case 'boss':
        score = 100;
        break;
      case 'treasure':
        score = 92;
        break;
      case 'rest':
        score = lowHp ? 95 : 58;
        break;
      case 'shop':
        score = run.embers >= 80 ? 84 : 38;
        break;
      case 'elite':
        score = lowHp ? 5 : hpRatio >= 0.85 && run.deck.length >= 12 ? 70 : 32;
        break;
      case 'battle':
        score = lowHp ? 32 : 58;
        break;
      case 'event':
        score = lowHp ? 54 : 56;
        break;
    }
    if (score > bestScore) {
      bestScore = score;
      best = n;
    }
  }
  return best;
}

function scoreEventChoice(
  choice: EventChoice,
  run: Readonly<RunSave>,
): number {
  let score = 20;
  const req = choice.requires;
  if (req) {
    if (req.embersAtLeast !== undefined && run.embers < req.embersAtLeast) return -1e9;
    if (req.hpAbove !== undefined && run.hp <= req.hpAbove) return -1e9;
    if (req.hasCardType !== undefined) return -1e9; // Checked outside with config
  }

  for (const out of choice.outcomes) {
    switch (out.kind) {
      case 'relic':
        score += 45;
        break;
      case 'embers':
        score += out.amount * 0.4;
        break;
      case 'heal':
        score += run.hp < run.maxHp ? 30 : 5;
        break;
      case 'maxHp':
        score += out.amount * 4;
        break;
      case 'upgradeCard':
      case 'duplicateCard':
      case 'card':
      case 'chooseCard':
        score += 22;
        break;
      case 'consumable':
        score += 18;
        break;
      case 'removeCard':
        score += 15;
        break;
      case 'damage':
        if (run.hp <= out.amount + 5) score -= 500;
        else score -= out.amount * 2;
        break;
      case 'curse':
        score -= 40;
        break;
      case 'battle':
        score += run.hp >= run.maxHp * 0.75 ? 10 : -80;
        break;
      default:
        break;
    }
  }
  return score;
}

function pickCardsForEventChoice(
  config: GameConfig,
  run: Readonly<RunSave>,
  choice: EventChoice,
): number[] | undefined {
  for (const out of choice.outcomes) {
    if (out.kind === 'upgradeCard' && !out.random) {
      const idx = run.deck.findIndex((c) => {
        if (c.endsWith('+')) return false;
        const d = resolveCard(config, c);
        return d.type !== 'curse' && !d.unplayable;
      });
      if (idx >= 0) return [idx];
    }
    if (out.kind === 'removeCard') {
      const curseIdx = run.deck.findIndex((c) => resolveCard(config, c).type === 'curse');
      if (curseIdx >= 0) return [curseIdx];
      if (run.deck.length > 0) return [0];
    }
    if (out.kind === 'transformCard') {
      if (run.deck.length > 0) return [0];
    }
    if (out.kind === 'duplicateCard') {
      let bestIdx = 0;
      let bestScore = -1e9;
      for (let i = 0; i < run.deck.length; i++) {
        const sc = scoreCardForDeck(config, run.deck[i]!, run.keeper, 0);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }
      if (run.deck.length > 0) return [bestIdx];
    }
  }
  return undefined;
}

export function pickBestTreasureChoice(
  config: GameConfig,
  run: Readonly<RunSave>,
  relicChoices: readonly string[],
): number {
  if (relicChoices.length <= 1) return 0;
  const topArchetypes = getTopDeckArchetypes(run.deck, run.relics, config);
  let bestIdx = 0;
  let bestScore = -1e9;
  for (let i = 0; i < relicChoices.length; i++) {
    const rid = relicChoices[i]!;
    const def = config.relics.get(rid);
    if (!def) continue;
    let score = 0;
    if (CORE_ENGINE_RELIC_IDS.has(rid)) score += 30;
    if (def.tag === 'rule') score += 15;
    if (def.rarity === 'rare') score += 12;
    else if (def.rarity === 'uncommon') score += 6;
    if (def.pool === run.keeper) score += 18;
    const tags = inferRelicArchetypes(def, config);
    if (tags.length > 0 && topArchetypes.length > 0) {
      if (tags.includes(topArchetypes[0]!)) score += 45;
      else if (tags.some((t) => topArchetypes.includes(t))) score += 28;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function handlePending(
  rm: RunManager,
  config: GameConfig,
  battles: BattleTelemetryRecord[],
): number {
  const pending = rm.run.pending;
  if (!pending) return 0;

  if (pending.kind === 'battle') {
    const init = rm.buildBattleInit();
    const sim = new BattleSim(config, init);
    const openingHandHasTower = sim.state.deck.hand.some(
      (inst) => resolveCard(config, inst).type === 'tower',
    );
    const outcome = playBattle(sim, 'greedy', rm.run.keeper);
    const towerDamage = Object.values(outcome.stats.damageByTower).reduce((a, b) => a + b, 0);
    battles.push({
      nodeType: pending.nodeType,
      ticks: outcome.stats.ticks,
      result: outcome.result,
      towerDamage,
      spellDamage: outcome.stats.damageBySpell,
      structureDamage: outcome.stats.damageByStructure,
      openingHandHasTower,
    });
    rm.applyBattleOutcome(outcome);
    return outcome.stats.ticks;
  }

  if (pending.kind === 'reward') {
    if (!pending.claimed.embers) rm.claimReward('embers');
    if (!pending.claimed.relic && pending.relics.length > 0) {
      rm.claimReward({ relic: 0 });
    }
    if (!pending.claimed.consumable && pending.consumable) {
      rm.claimReward('consumable');
    }
    if (!pending.claimed.card) {
      let bestIdx = -1;
      let bestScore = 30; // threshold to take card vs skip
      for (let i = 0; i < pending.cards.length; i++) {
        const sc = scoreCardForDeck(config, pending.cards[i]!, rm.run.keeper, rm.run.deck.length);
        if (sc > bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }
      rm.claimReward({ card: bestIdx >= 0 ? bestIdx : 'skip' });
    }
    rm.leaveNode();
    return 0;
  }

  if (pending.kind === 'treasure') {
    if (!pending.claimed) {
      const choiceIdx =
        pending.relicChoices && pending.relicChoices.length > 1
          ? pickBestTreasureChoice(config, rm.run, pending.relicChoices)
          : 0;
      rm.claimTreasure(choiceIdx);
    }
    rm.leaveNode();
    return 0;
  }

  if (pending.kind === 'rest') {
    if (!pending.done) {
      const hpRatio = rm.run.hp / Math.max(1, rm.run.maxHp);
      let didHeal = false;
      if (hpRatio < 0.82) {
        const res = rm.rest('heal');
        didHeal = res.ok;
      }
      if (!didHeal) {
        const upgradeables: Array<{ idx: number; score: number }> = [];
        for (let i = 0; i < rm.run.deck.length; i++) {
          const inst = rm.run.deck[i]!;
          if (inst.endsWith('+')) continue;
          const card = resolveCard(config, inst);
          if (card.type === 'curse' || card.unplayable) continue;
          upgradeables.push({
            idx: i,
            score: scoreCardForDeck(config, inst, rm.run.keeper, 0),
          });
        }
        upgradeables.sort((a, b) => b.score - a.score);
        if (upgradeables.length > 0) {
          const res = rm.rest({ forge: [upgradeables[0]!.idx] });
          if (!res.ok) rm.rest('heal');
        } else {
          rm.rest('heal');
        }
      }
    }
    rm.leaveNode();
    return 0;
  }

  if (pending.kind === 'shop') {
    // 1. Remove curse if present
    if (!pending.removeUsed) {
      const curseIdx = rm.run.deck.findIndex((c) => resolveCard(config, c).type === 'curse');
      if (curseIdx >= 0) {
        rm.shopRemove(curseIdx);
      }
    }
    // 2. Buy affordable relics first
    for (let i = 0; i < pending.relics.length; i++) {
      const item = pending.relics[i]!;
      if (!item.sold && rm.run.embers >= item.price) {
        rm.shopBuy({ relic: i });
      }
    }
    // 3. Buy good cards
    for (let i = 0; i < pending.cards.length; i++) {
      const item = pending.cards[i]!;
      if (item.sold || rm.run.embers < item.price) continue;
      const sc = scoreCardForDeck(config, item.card, rm.run.keeper, rm.run.deck.length);
      if (sc >= 32) {
        rm.shopBuy({ card: i });
      }
    }
    // 4. Fill empty consumable slot if cheap
    const hasEmptySlot = rm.run.consumables.some((c) => c === null);
    if (hasEmptySlot) {
      for (let i = 0; i < pending.consumables.length; i++) {
        const item = pending.consumables[i]!;
        if (!item.sold && rm.run.embers >= item.price && item.price <= 65) {
          rm.shopBuy({ consumable: i });
          break;
        }
      }
    }
    rm.leaveNode();
    return 0;
  }

  if (pending.kind === 'event') {
    if (!pending.resolved) {
      const ev = config.events.get(pending.eventId);
      if (ev && ev.choices.length > 0) {
        let bestIdx = 0;
        let bestScore = -1e9;
        for (let i = 0; i < ev.choices.length; i++) {
          const choice = ev.choices[i]!;
          let sc = scoreEventChoice(choice, rm.run);
          if (choice.requires?.hasCardType !== undefined) {
            const hasType = rm.run.deck.some(
              (c) => resolveCard(config, c).type === choice.requires!.hasCardType,
            );
            sc = hasType ? sc + 20 : -1e9;
          }
          if (sc > bestScore) {
            bestScore = sc;
            bestIdx = i;
          }
        }

        const chosen = ev.choices[bestIdx]!;
        const picks = pickCardsForEventChoice(config, rm.run, chosen);
        const res = rm.resolveEvent(bestIdx, picks);
        if (!res.ok) {
          // Fallback: try every choice in order until one succeeds
          for (let i = 0; i < ev.choices.length; i++) {
            const p = pickCardsForEventChoice(config, rm.run, ev.choices[i]!);
            const fallback = rm.resolveEvent(i, p);
            if (fallback.ok) break;
          }
        }
      }
    }
    if (rm.run.pending?.kind === 'event') {
      rm.leaveNode();
    }
    return 0;
  }

  if (pending.kind === 'act4Choice') {
    rm.chooseAct4(true);
    return 0;
  }

  return 0;
}

export function playRun(
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  run: RunSave,
  maxNodes = 60,
): PlayRunResult {
  const rm = new RunManager(config, profile, run);
  const battles: BattleTelemetryRecord[] = [];
  let battleTicks = 0;
  let nodes = 0;
  let guard = 0;

  while (!rm.isOver().over && nodes <= maxNodes && guard < maxNodes * 8) {
    guard += 1;
    if (rm.run.pending !== null) {
      battleTicks += handlePending(rm, config, battles);
      continue;
    }

    const avail = rm.availableNodes();
    if (avail.length === 0) break;
    const nextNode = chooseNextNode(rm, avail);
    const enterRes = rm.enterNode(nextNode.id);
    if (!enterRes.ok) break;
    nodes += 1;
  }

  const now = run.startedAt + Math.round((battleTicks / 20) * 1000);
  return {
    summary: rm.summary(now),
    battleTicks,
    nodes,
    battles,
  };
}
