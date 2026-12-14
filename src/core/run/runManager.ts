import { IS_DEMO_BUILD, maxActForBuild } from '../buildTarget';
import type { GameConfig } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { Rng } from '../rng';
import { BattleMap } from '../sim/battleMap';
import { cloneJson } from '../sim/checkpoint';
import type {
  BattleCheckpoint,
  BattleInit,
  BattleOutcome,
  EnemyId,
  KeeperId,
  MapNode,
  PendingNode,
  ProfileV2,
  RunSave,
  RunSummary,
} from '../types';
import { generateWaves } from '../waves/waveGen';
import { resolveEventChoice } from './eventRunner';
import { generateRunMap } from './mapGen';
import { performRestAction } from './rest';
import { generateBattleReward, rollRewardCardChoices } from './rewards';
import {
  collectAscAndModEffects,
  collectRunHookSources,
  computeRunModifiers,
} from './runHooks';
import {
  addRelicToRun,
  createEmptyRunStats,
  getUnlockedAvailableRelics,
  getUnlockedEventsForAct,
  pickRelicByRarityWithFallback,
} from './runState';
import { computeRunScore } from './score';
import { buyShopItem, generateShop, removeShopCard } from './shop';
import { claimTreasureRelic, generateTreasure } from './treasure';

export interface NewRunParams {
  keeper: KeeperId;
  ascension: number;
  mode: RunSave['mode'];
  modifiers: string[];
  seed: number;
  useAltRelic: boolean;
  now: number;
}

export class RunManager {
  private readonly config: GameConfig;
  private readonly profile: Readonly<ProfileV2>;
  private _run: RunSave;
  private endResult: RunSummary['result'] | null = null;
  private killedBy: EnemyId | null = null;

  constructor(config: GameConfig, profile: Readonly<ProfileV2>, run: RunSave) {
    this.config = config;
    this.profile = profile;
    this._run = cloneJson(run);
    if (this._run.hp <= 0) {
      this.endResult = 'lost';
    }
  }

  static newRun(
    config: GameConfig,
    profile: Readonly<ProfileV2>,
    p: NewRunParams,
  ): RunSave {
    const keeper = config.keepers.get(p.keeper);
    if (!keeper) {
      throw new Error(`Unknown keeper "${p.keeper}"`);
    }

    const deck: string[] = [];
    for (const entry of keeper.starterDeck) {
      for (let i = 0; i < entry.count; i++) {
        deck.push(entry.card);
      }
    }

    const ascAndModEffects = collectAscAndModEffects(config, p.ascension, p.modifiers);
    const act1Map = generateRunMap(config, 1, hashSeed(p.seed, 'map', 1), ascAndModEffects);

    const run: RunSave = {
      seed: p.seed >>> 0,
      keeper: p.keeper,
      ascension: p.ascension,
      mode: p.mode,
      modifiers: [...p.modifiers],
      act: 1,
      map: act1Map,
      position: null,
      visited: [],
      hp: keeper.coreHp,
      maxHp: keeper.coreHp,
      embers: config.balance.run.startEmbers,
      deck,
      relics: [],
      consumables: Array.from({ length: config.balance.battle.maxConsumables }, () => null),
      removeCount: 0,
      seenEvents: [],
      act4Unlocked: profile.act4Unlocked,
      inAct4: false,
      pending: null,
      stats: createEmptyRunStats(),
      startedAt: p.now,
    };

    const startRng = new Rng(hashSeed(run.seed, 'startRelics'));
    const starterRelicId = p.useAltRelic ? keeper.altStarterRelic : keeper.starterRelic;
    addRelicToRun(run, starterRelicId, config, profile, startRng);

    // Apply ascension & modifier startup effects (maxCoreHp, startHpPct, startCurse, onPickup)
    let startHpPct = 1;
    let allUnlocked = false;
    for (const eff of ascAndModEffects) {
      if (eff.kind === 'allCardsUnlocked') allUnlocked = true;
    }

    for (const eff of ascAndModEffects) {
      if (eff.kind === 'maxCoreHp') {
        run.maxHp = Math.max(1, run.maxHp + eff.value);
        run.hp = Math.min(run.hp, run.maxHp);
      } else if (eff.kind === 'startHpPct') {
        startHpPct *= eff.value;
      } else if (eff.kind === 'startCurse') {
        run.deck.push(eff.card);
      } else if (eff.kind === 'onPickup' && eff.randomRelics !== undefined) {
        for (let i = 0; i < eff.randomRelics; i++) {
          const owned = new Set(run.relics.map((r) => r.id));
          const pool = getUnlockedAvailableRelics(
            profile,
            config,
            run.keeper,
            run.mode,
            owned,
            allUnlocked,
          );
          const picked = pickRelicByRarityWithFallback('common', pool, owned, startRng);
          if (picked) {
            addRelicToRun(run, picked.id, config, profile, startRng, allUnlocked);
          } else {
            run.embers += 50;
          }
        }
      }
    }

    if (startHpPct < 1) {
      run.hp = Math.max(1, Math.round(run.maxHp * startHpPct));
    }

    return run;
  }

  get run(): Readonly<RunSave> {
    return this._run;
  }

  availableNodes(): MapNode[] {
    if (this.isOver().over || this._run.pending !== null) {
      return [];
    }
    if (this._run.position === null) {
      return this._run.map.nodes.filter((n) => n.floor === 0);
    }
    const cur = this._run.map.nodes.find((n) => n.id === this._run.position);
    if (!cur) return [];

    const runMods = computeRunModifiers(this.config, this._run);
    if (runMods.freeMapMove) {
      return this._run.map.nodes.filter((n) => n.floor === cur.floor + 1);
    }
    const nextSet = new Set(cur.next);
    return this._run.map.nodes.filter((n) => nextSet.has(n.id));
  }

  enterNode(
    nodeId: string,
  ): { ok: true; pending: PendingNode } | { ok: false; error: 'NOT_REACHABLE' | 'NODE_PENDING' } {
    if (this._run.pending !== null) {
      return { ok: false, error: 'NODE_PENDING' };
    }
    const available = this.availableNodes();
    const node = available.find((n) => n.id === nodeId);
    if (!node) {
      return { ok: false, error: 'NOT_REACHABLE' };
    }

    this._run.position = node.id;
    this._run.visited.push(node.id);
    this._run.stats.floorsClimbed += 1;

    const runMods = computeRunModifiers(this.config, this._run);
    let pending: PendingNode;

    switch (node.type) {
      case 'battle':
      case 'elite':
      case 'boss':
        pending = {
          kind: 'battle',
          nodeId: node.id,
          nodeType: node.type,
          checkpoint: null,
          fromEvent: null,
        };
        break;

      case 'event': {
        const eventPool = getUnlockedEventsForAct(
          this.profile,
          this.config,
          this._run.act,
          this._run.seenEvents,
          this._run.keeper,
          this._run.mode,
          runMods.allCardsUnlocked,
        );
        if (eventPool.length === 0) {
          pending = {
            kind: 'battle',
            nodeId: node.id,
            nodeType: 'battle',
            checkpoint: null,
            fromEvent: null,
          };
        } else {
          const rng = new Rng(hashSeed(this._run.seed, 'event', node.id));
          const ev = rng.pick(eventPool);
          this._run.seenEvents.push(ev.id);
          pending = {
            kind: 'event',
            nodeId: node.id,
            eventId: ev.id,
            resolved: false,
            resultText: null,
          };
        }
        break;
      }

      case 'shop':
        pending = generateShop(this.config, this.profile, this._run, runMods, node.id);
        break;

      case 'rest':
        pending = { kind: 'rest', nodeId: node.id, done: false };
        break;

      case 'treasure':
        pending = generateTreasure(this.config, this.profile, this._run, runMods, node.id);
        break;
    }

    this._run.pending = pending;
    return { ok: true, pending: cloneJson(pending) };
  }

  buildBattleInit(): BattleInit {
    const pending = this._run.pending;
    if (!pending || pending.kind !== 'battle') {
      throw new Error('buildBattleInit() requires an active battle pending node');
    }

    const actDef = this.config.acts.find((a) => a.index === this._run.act);
    if (!actDef) {
      throw new Error(`Unknown act ${this._run.act}`);
    }

    const node = this._run.map.nodes.find((n) => n.id === pending.nodeId);
    const floor = node?.floor ?? 0;
    const ascAndModEffects = collectAscAndModEffects(
      this.config,
      this._run.ascension,
      this._run.modifiers,
    );
    const runMods = computeRunModifiers(this.config, this._run);

    let mapId: string;
    let mirrored = false;
    if (this._run.act === 4) {
      mapId = pending.nodeType === 'boss' ? 'a4_boss' : 'a4_elite';
      mirrored = false;
    } else if (pending.nodeType === 'boss') {
      mapId = actDef.bossMap;
      mirrored = false;
    } else {
      const mapRng = new Rng(hashSeed(this._run.seed, 'battleMap', pending.nodeId));
      mapId = mapRng.pick(actDef.normalMaps);
      mirrored = mapRng.next() < 0.5;
    }

    const mapDef = this.config.maps.get(mapId);
    if (!mapDef) {
      throw new Error(`Unknown map "${mapId}"`);
    }

    let bossIds: EnemyId[];
    if (this._run.act === 3 && runMods.doubleBossAct3) {
      bossIds = [...actDef.bosses];
    } else if (this._run.act === 4) {
      bossIds = ['extinguisher'];
    } else {
      const bossRng = new Rng(hashSeed(this._run.seed, 'boss', this._run.act));
      bossIds = [bossRng.pick(actDef.bosses)];
    }

    const battleMap = new BattleMap(mapDef, mirrored);
    const waves = generateWaves({
      config: this.config,
      act: actDef,
      floor,
      nodeType: pending.nodeType,
      map: battleMap,
      bossIds,
      ascEffects: ascAndModEffects,
      seed: hashSeed(this._run.seed, 'waves', pending.nodeId),
    });

    const phoenixAvailable = this._run.relics.some(
      (r) => r.id === 'phoenix_feather' && !r.used,
    );

    return {
      seed: hashSeed(this._run.seed, 'battle', pending.nodeId),
      map: mapDef,
      mirrored,
      waves,
      nodeType: pending.nodeType,
      act: this._run.act,
      floor,
      coreHp: this._run.hp,
      maxCoreHp: this._run.maxHp,
      deck: [...this._run.deck],
      consumables: [...this._run.consumables],
      hooks: collectRunHookSources(this.config, this._run),
      phoenixAvailable,
      battleModifierId: node?.battleModifierId ?? null,
    };
  }

  saveBattleCheckpoint(cp: BattleCheckpoint): void {
    if (this._run.pending?.kind !== 'battle') {
      throw new Error('saveBattleCheckpoint() requires an active battle pending node');
    }
    this._run.pending.checkpoint = cloneJson(cp);
  }

  applyBattleOutcome(o: BattleOutcome): { runOver: boolean } {
    const pending = this._run.pending;
    if (!pending || pending.kind !== 'battle') {
      throw new Error('applyBattleOutcome() requires an active battle pending node');
    }

    this._run.hp = o.coreHp;
    this._run.consumables = [...o.consumables];
    if (o.phoenixUsed) {
      const ph = this._run.relics.find((r) => r.id === 'phoenix_feather');
      if (ph) ph.used = true;
    }
    if (o.embersPenalty > 0) {
      this._run.embers = Math.max(0, this._run.embers - o.embersPenalty);
    }

    const rs = this._run.stats;
    rs.battles += 1;
    rs.kills += o.stats.kills;
    rs.playTicks += o.stats.ticks;
    rs.towerCardsPlayed += o.stats.towerCardsPlayed;
    if (o.stats.maxHit > rs.maxHit) rs.maxHit = o.stats.maxHit;
    if (o.stats.maxChargeReached > rs.maxCharge) rs.maxCharge = o.stats.maxChargeReached;
    if (o.stats.maxHexOnEnemy > rs.maxHex) rs.maxHex = o.stats.maxHexOnEnemy;
    if (o.stats.barricadeDamageTaken > rs.barricadeDamage) {
      rs.barricadeDamage = o.stats.barricadeDamageTaken;
    }
    if (o.stats.suppliesEarned > rs.maxSuppliesInBattle) {
      rs.maxSuppliesInBattle = o.stats.suppliesEarned;
    }
    if (o.stats.kills > rs.maxKillsInBattle) {
      rs.maxKillsInBattle = o.stats.kills;
    }
    if (o.stats.coreDamageTaken > 0) {
      rs.tookDamage = true;
    }

    if (o.result === 'lost') {
      this.killedBy = o.killedBy;
      this.endResult = 'lost';
      this._run.pending = null;
      return { runOver: true };
    }

    if (pending.nodeType === 'elite') {
      rs.elitesKilled += 1;
    } else if (pending.nodeType === 'boss') {
      for (const enemyId of o.enemiesSeen) {
        const def = this.config.enemies.get(enemyId);
        if (def?.role === 'boss' && !rs.bossesKilled.includes(enemyId)) {
          rs.bossesKilled.push(enemyId);
        }
      }
    }

    const runMods = computeRunModifiers(this.config, this._run);
    this._run.pending = generateBattleReward(
      this.config,
      this.profile,
      this._run,
      runMods,
      pending.nodeId,
      pending.nodeType,
    );
    return { runOver: false };
  }

  claimReward(
    part: 'embers' | 'consumable' | { card: number | 'skip' } | { relic: number },
  ): { ok: boolean; error?: 'ALREADY_CLAIMED' | 'SLOTS_FULL' } {
    const pending = this._run.pending;
    if (!pending || pending.kind !== 'reward') {
      return { ok: false, error: 'ALREADY_CLAIMED' };
    }

    if (part === 'embers') {
      if (pending.claimed.embers) return { ok: false, error: 'ALREADY_CLAIMED' };
      this._run.embers += pending.embers;
      pending.claimed.embers = true;
      return { ok: true };
    }

    if (part === 'consumable') {
      if (pending.claimed.consumable || !pending.consumable) {
        return { ok: false, error: 'ALREADY_CLAIMED' };
      }
      const slot = this._run.consumables.findIndex((c) => c === null);
      if (slot < 0) return { ok: false, error: 'SLOTS_FULL' };
      this._run.consumables[slot] = pending.consumable;
      pending.claimed.consumable = true;
      return { ok: true };
    }

    if ('card' in part) {
      if (pending.claimed.card) return { ok: false, error: 'ALREADY_CLAIMED' };
      if (part.card === 'skip') {
        pending.claimed.card = true;
        return { ok: true };
      }
      const chosen = pending.cards[part.card];
      if (!chosen) return { ok: false, error: 'ALREADY_CLAIMED' };
      this._run.deck.push(chosen);
      this._run.stats.cardsAdded += 1;
      pending.claimed.card = true;
      return { ok: true };
    }

    if (pending.claimed.relic) return { ok: false, error: 'ALREADY_CLAIMED' };
    const relicId = pending.relics[part.relic];
    if (!relicId) return { ok: false, error: 'ALREADY_CLAIMED' };
    const runMods = computeRunModifiers(this.config, this._run);
    const rng = new Rng(hashSeed(this._run.seed, 'rewardRelicPickup', pending.nodeId, part.relic));
    addRelicToRun(this._run, relicId, this.config, this.profile, rng, runMods.allCardsUnlocked);
    pending.claimed.relic = true;
    return { ok: true };
  }

  getRewardRerollCost(): number | null {
    const pending = this._run.pending;
    if (!pending || pending.kind !== 'reward' || pending.claimed.card) return null;
    const used = pending.rerollsUsed ?? 0;
    if (used >= 2) return null;
    return used === 0 ? 0 : 15;
  }

  rerollRewardCards(): {
    ok: boolean;
    error?: 'ALREADY_CLAIMED' | 'MAX_REROLLS' | 'NOT_ENOUGH_EMBERS';
  } {
    const pending = this._run.pending;
    if (!pending || pending.kind !== 'reward' || pending.claimed.card) {
      return { ok: false, error: 'ALREADY_CLAIMED' };
    }
    const cost = this.getRewardRerollCost();
    if (cost === null) {
      return { ok: false, error: 'MAX_REROLLS' };
    }
    if (this._run.embers < cost) {
      return { ok: false, error: 'NOT_ENOUGH_EMBERS' };
    }
    this._run.embers -= cost;
    const nextIdx = (pending.rerollsUsed ?? 0) + 1;
    const runMods = computeRunModifiers(this.config, this._run);
    const rolled = rollRewardCardChoices(
      this.config,
      this.profile,
      this._run,
      runMods,
      pending.nodeId,
      pending.sourceNodeType ?? 'battle',
      nextIdx,
      pending.cards,
    );
    pending.cards = rolled.cards;
    pending.rerollsUsed = nextIdx;
    pending.isAnchorReward = false;
    return { ok: true };
  }

  shopBuy(
    item: { card: number } | { relic: number } | { consumable: number },
  ): { ok: boolean; error?: 'NOT_ENOUGH_EMBERS' | 'SOLD' | 'SLOTS_FULL' } {
    if (this._run.pending?.kind !== 'shop') {
      return { ok: false, error: 'SOLD' };
    }
    const runMods = computeRunModifiers(this.config, this._run);
    return buyShopItem(this._run, this._run.pending, item, this.config, this.profile, runMods);
  }

  shopRemove(
    deckIndex: number,
  ): { ok: boolean; error?: 'NOT_ENOUGH_EMBERS' | 'USED' | 'INVALID' } {
    if (this._run.pending?.kind !== 'shop') {
      return { ok: false, error: 'USED' };
    }
    const runMods = computeRunModifiers(this.config, this._run);
    return removeShopCard(this._run, this._run.pending, deckIndex, this.config, runMods);
  }

  rest(
    choice: 'heal' | { forge: number[] },
  ): { ok: boolean; error?: 'DONE' | 'HEAL_DISABLED' | 'INVALID' } {
    if (this._run.pending?.kind !== 'rest') {
      return { ok: false, error: 'DONE' };
    }
    const runMods = computeRunModifiers(this.config, this._run);
    return performRestAction(this._run, this._run.pending, choice, this.config, runMods);
  }

  claimTreasure(choiceIndex = 0): void {
    if (this._run.pending?.kind !== 'treasure') return;
    const runMods = computeRunModifiers(this.config, this._run);
    claimTreasureRelic(
      this._run,
      this._run.pending,
      this.config,
      this.profile,
      runMods,
      choiceIndex,
    );
  }

  resolveEvent(
    choiceIndex: number,
    picks?: number[],
  ): { ok: boolean; error?: 'REQUIREMENT_NOT_MET' | 'RESOLVED'; startsBattle: boolean; text: string } {
    if (this._run.pending?.kind !== 'event') {
      return { ok: false, error: 'RESOLVED', startsBattle: false, text: '' };
    }
    const eventPending = this._run.pending;
    const runMods = computeRunModifiers(this.config, this._run);
    const res = resolveEventChoice(
      this._run,
      eventPending,
      choiceIndex,
      picks,
      this.config,
      this.profile,
      runMods,
    );

    if (res.ok) {
      if (this._run.hp <= 0) {
        this.endResult = 'lost';
        this._run.pending = null;
      } else if (res.startsBattle && res.battleNodeType) {
        this._run.pending = {
          kind: 'battle',
          nodeId: eventPending.nodeId,
          nodeType: res.battleNodeType,
          checkpoint: null,
          fromEvent: eventPending.eventId,
        };
      }
    }

    return {
      ok: res.ok,
      ...(res.error !== undefined ? { error: res.error } : {}),
      startsBattle: res.startsBattle,
      text: res.text,
    };
  }

  discardConsumable(slot: number): void {
    if (Number.isInteger(slot) && slot >= 0 && slot < this._run.consumables.length) {
      this._run.consumables[slot] = null;
    }
  }

  private transitionToNextAct(nextAct: number): void {
    const healPct = this.config.balance.run.actTransitionHealPct;
    const missing = Math.max(0, this._run.maxHp - this._run.hp);
    this._run.hp = Math.min(this._run.maxHp, this._run.hp + Math.round(missing * healPct));

    this._run.act = nextAct;
    if (nextAct === 4) {
      this._run.inAct4 = true;
    }
    const ascAndModEffects = collectAscAndModEffects(
      this.config,
      this._run.ascension,
      this._run.modifiers,
    );
    this._run.map = generateRunMap(
      this.config,
      nextAct,
      hashSeed(this._run.seed, 'map', nextAct),
      ascAndModEffects,
    );
    this._run.position = null;
    this._run.pending = null;
  }

  leaveNode(): { next: 'map' | 'act4Choice' | 'runWon' | 'trueEnding' } {
    const pending = this._run.pending;
    if (!pending) {
      return { next: 'map' };
    }

    if (pending.kind === 'reward') {
      const node = this._run.map.nodes.find((n) => n.id === pending.nodeId);
      if (node?.type === 'boss') {
        if (IS_DEMO_BUILD && this._run.act >= maxActForBuild()) {
          this.endResult = 'won';
          this._run.pending = null;
          return { next: 'runWon' };
        }
        if (this._run.act === 4) {
          this.endResult = 'trueEnding';
          this._run.pending = null;
          return { next: 'trueEnding' };
        }
        if (this._run.act === 3) {
          if (this._run.act4Unlocked) {
            this._run.pending = { kind: 'act4Choice' };
            return { next: 'act4Choice' };
          }
          this.endResult = 'won';
          this._run.pending = null;
          return { next: 'runWon' };
        }
        this.transitionToNextAct(this._run.act + 1);
        return { next: 'map' };
      }
    }

    this._run.pending = null;
    return { next: 'map' };
  }

  chooseAct4(enter: boolean): void {
    if (this._run.pending?.kind !== 'act4Choice') {
      return;
    }
    if (enter) {
      this.transitionToNextAct(4);
    } else {
      this.endResult = 'won';
      this._run.pending = null;
    }
  }

  abandon(): void {
    this.endResult = 'abandoned';
    this._run.pending = null;
  }

  isOver(): { over: false } | { over: true; result: RunSummary['result'] } {
    if (this.endResult !== null) {
      return { over: true, result: this.endResult };
    }
    if (this._run.hp <= 0) {
      return { over: true, result: 'lost' };
    }
    return { over: false };
  }

  summary(now: number): RunSummary {
    const over = this.isOver();
    const result: RunSummary['result'] = over.over ? over.result : 'abandoned';
    const curNode = this._run.position
      ? this._run.map.nodes.find((n) => n.id === this._run.position)
      : undefined;

    return {
      seed: this._run.seed,
      keeper: this._run.keeper,
      ascension: this._run.ascension,
      mode: this._run.mode,
      result,
      act: this._run.act,
      floor: curNode?.floor ?? 0,
      score: computeRunScore(this._run, result, this.config.balance),
      deck: [...this._run.deck],
      relics: this._run.relics.map((r) => r.id),
      endedAt: now,
      killedBy: this.killedBy,
      stats: cloneJson(this._run.stats),
    };
  }
}
