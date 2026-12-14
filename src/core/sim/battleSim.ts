import { type GameConfig, resolveCard } from '../config/loadConfig';
import { DATA_VERSION } from '../constants';
import { Rng } from '../rng';
import type {
  AffixId,
  BattleCheckpoint,
  BattleCommand,
  BattleInit,
  BattleModifiers,
  BattleOutcome,
  BattleState,
  CardTarget,
  CommandErrorCode,
  CommandResult,
  EnemyId,
  SimEvent,
  TileCoord,
  WaveDef,
} from '../types';
import { BattleMap } from './battleMap';
import { computeEffectiveCardCost, validateCardPlay } from './cards';
import { cloneCheckpointState, cloneJson, createCheckpoint } from './checkpoint';
import { executeBattleCommand } from './commands';
import { applyDamage } from './damage';
import {
  computeCurseGreedPenalty,
  computeCurseRustPenalty,
  createDeckState,
  drawCards,
  drawOneCard,
  drawOpeningHand,
  sortHandInPlace,
} from './deck';
import { createEnemy, isEnemyTargetable, moveEnemy } from './enemies';
import {
  type SpawnRequest,
  tickEnemyAbilities,
  tickTowerDebuffs,
  triggerEnemyDeathAbilities,
} from './enemyAbilities';
import { emitResourceChanged } from './events';
import {
  BattleHooks,
  computeBossHpMul,
  countStartRandomTraps,
  type HookFireContext,
} from './hooks';
import {
  addTransientLight,
  BEAM_ENEMY_SPEED_MUL,
  BEAM_HALF_ANGLE_DEG10,
  BEAM_TURN_SPEED_DEG10,
  createInitialLightState,
  getPosLight,
  getTileLight,
  igniteBrazierIfPresent,
  recomputeLightGrid,
  stepBeamAndLights,
} from './light';
import { rechargeWaveTraps, triggerHexDeathPlague } from './reactions';
import { WaveSpawner } from './spawner';
import {
  createEmptyBattleStats,
  recordMaxCharge,
  recordMaxHex,
  recordMaxHit,
  recordSuppliesGain,
  recordTowerDamage,
} from './stats';
import { applyStatus, tickEnemyStatuses } from './statuses';
import {
  createStructure,
  isStructureAlive,
  stepPersistentTraps,
  stepTrapsAndBarricades,
} from './structures';
import { type ActiveTowerLink, computeTowerLinks } from './synergy';
import {
  computeTowerStats,
  getTowerKillSuppliesBonus,
  recordTowerKillCredit,
  stepTowers,
  triggerArcCircuitAndOverloadVolley,
  triggerArcPylonsOnSpell,
} from './towers';

const MAP_COLS = 20;
const MAP_ROWS = 12;

export class BattleSim {
  private readonly config: GameConfig;
  private readonly init: BattleInit;
  private readonly _map: BattleMap;
  private readonly rng: Rng;
  private readonly hooks: BattleHooks;
  private readonly bossHpMul: number;

  private _state: BattleState;
  private nextUid = 1;
  private spawner: WaveSpawner | null = null;
  private enemiesSeen = new Set<EnemyId>();
  private killedBy: EnemyId | null = null;
  private cachedTowerLinksSig: string | null = null;
  private cachedTowerLinks: ActiveTowerLink[] = [];

  constructor(config: GameConfig, init: BattleInit, checkpoint?: BattleCheckpoint) {
    this.config = config;
    this.init = init;
    this._map = new BattleMap(init.map, init.mirrored);
    this.rng = new Rng(init.seed);

    const combinedHooks = [...init.hooks];
    if (init.battleModifierId) {
      const bm = config.battleModifiers.get(init.battleModifierId);
      if (bm) {
        combinedHooks.push({ sourceId: `battleMod:${bm.id}`, effects: bm.effects });
      }
    }
    this.hooks = new BattleHooks(config.balance, combinedHooks);
    this.bossHpMul = computeBossHpMul(combinedHooks);

    if (checkpoint && (checkpoint.dataVersion === undefined || checkpoint.dataVersion === DATA_VERSION)) {
      this._state = cloneCheckpointState(checkpoint);
      this.rng.setState(checkpoint.rngState);
      this.nextUid = checkpoint.nextUid;
      if (checkpoint.enemiesSeen) {
        for (const id of checkpoint.enemiesSeen) {
          this.enemiesSeen.add(id);
        }
      }
      for (const powerId of this._state.powers) {
        this.hooks.addPower(powerId, config);
      }
      return;
    }

    const mods = this.hooks.modifiers;
    const startEnergy = Math.min(mods.energyCap, Math.max(0, mods.startEnergy));
    const startSupplies = Math.max(0, mods.startSupplies);
    const startCharge = Math.min(mods.maxCharge, Math.max(0, mods.startCharge));
    const startShield = Math.max(0, mods.startShield);

    const stats = createEmptyBattleStats();
    stats.maxSupplies = startSupplies;
    stats.maxChargeReached = startCharge;

    this._state = {
      phase: 'build',
      waveIndex: 0,
      totalWaves: init.waves.length,
      tick: 0,
      coreHp: init.coreHp,
      maxCoreHp: init.maxCoreHp,
      shield: startShield,
      supplies: startSupplies,
      energy: startEnergy,
      energyCap: mods.energyCap,
      charge: startCharge,
      maxCharge: mods.maxCharge,
      deck: createDeckState(init.deck, this.rng, init.nodeType !== 'prologue'),
      consumables: [...init.consumables],
      towers: [],
      structures: [],
      enemies: [],
      temps: [],
      strikes: [],
      powers: [],
      pendingSpellRepeats: 0,
      costReductions: [],
      freeUpgrades: 0,
      upgradeCostBattleMul: 1,
      firstTowerBuilt: false,
      towerCardsThisWave: 0,
      hookCounters: {},
      energyTimer: 0,
      drawTimer: 0,
      phoenixAvailable: init.phoenixAvailable,
      phoenixUsed: false,
      light: createInitialLightState(this._map),
      beamFocusTicks: 0,
      beamFocusDamageMul: 1.25,
      darkKillEnergyRefundsThisWave: 0,
      battleModifierId: init.battleModifierId ?? null,
      pendingWaveClearWaves: [],
      tacticalPausesRemainingThisWave: null,
      resonanceCoilProcsThisWave: 0,
      lastSpellPlayed: null,
      stats,
    };

    this._state.light.fogTideLevel =
      mods.fogTideStartAdd + (init.nodeType === 'boss' ? mods.bossFogTideAdd : 0);
    this._state.light.beamTurnSpeedDeg10 = Math.max(
      10,
      Math.round(BEAM_TURN_SPEED_DEG10 * mods.beamTurnMul),
    );
    this._state.light.beamHalfAngleDeg10 = Math.max(
      80,
      Math.min(450, Math.round(BEAM_HALF_ANGLE_DEG10 * mods.beamWidthMul)),
    );
    this._state.light.fogTideStepMul = mods.fogTideStepMul;
    this._state.tacticalPausesRemainingThisWave = this.maxTacticalPausesPerWave;
    if (mods.startLitBraziers) {
      for (const st of this._map.specialTiles) {
        if (st.kind === 'brazier_slot') {
          igniteBrazierIfPresent(this._state, this._map, st.col, st.row);
        }
      }
    }

    recomputeLightGrid(this._state, this._map, this.config);

    const bootEvents: SimEvent[] = [];
    // Initial draw: handSize + startDraw (guaranteed >= 1 tower card on non-prologue battles)
    drawOpeningHand(
      this._state,
      mods.handSize + mods.startDraw,
      this.config,
      mods,
      this.rng,
      bootEvents,
      init.nodeType !== 'prologue',
    );

    // startRandomTraps (e.g. trap_kit relic)
    const trapCount = countStartRandomTraps(init.hooks);
    if (trapCount > 0) {
      this.placeRandomStartTraps(trapCount, bootEvents);
    }

    // battleStart hooks
    const bootKills: Array<{ enemy: BattleState['enemies'][number]; enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>; supplies: number }> = [];
    this.hooks.fire('battleStart', this.makeHookCtx(bootEvents, bootKills));
  }

  static fromCheckpoint(
    config: GameConfig,
    init: BattleInit,
    cp: BattleCheckpoint,
  ): BattleSim {
    return new BattleSim(config, init, cp);
  }

  get state(): Readonly<BattleState> {
    return this._state;
  }

  get map(): BattleMap {
    return this._map;
  }

  get modifiers(): Readonly<BattleModifiers> {
    return this.hooks.modifiers;
  }

  private resolveEffectiveWaveDef(waveIndex: number): WaveDef | null {
    const base = this.init.waves[waveIndex];
    if (!base) return null;
    if (
      this.hooks.modifiers.tideShiftSpawn &&
      waveIndex >= 1 &&
      this._map.spawns.length > 1
    ) {
      return {
        groups: base.groups.map((g) => ({
          ...g,
          spawn: (g.spawn + waveIndex) % this._map.spawns.length,
        })),
      };
    }
    return base;
  }

  getWaveDef(waveIndex: number): Readonly<WaveDef> | null {
    return this.resolveEffectiveWaveDef(waveIndex);
  }

  canCallNextWaveEarly(): boolean {
    return (
      this._state.phase === 'wave' &&
      this.spawner !== null &&
      this.spawner.done &&
      this._state.waveIndex + 1 < this._state.totalWaves
    );
  }

  get gameConfig(): GameConfig {
    return this.config;
  }

  get maxTacticalPausesPerWave(): number | null {
    if (this.init.nodeType === 'prologue') return null;
    if (this.hooks.modifiers.noTacticalPause) return 0;
    return this.hooks.modifiers.tacticalPausePerWave;
  }

  get tacticalPausesRemaining(): number | null {
    const cap = this.maxTacticalPausesPerWave;
    if (cap === null) return null;
    if (this._state.tacticalPausesRemainingThisWave === undefined) {
      return cap;
    }
    return this._state.tacticalPausesRemainingThisWave;
  }

  consumeTacticalPause(): boolean {
    const cap = this.maxTacticalPausesPerWave;
    if (cap === 0) return false;
    if (cap === null) {
      this.recordTacticalPause();
      return true;
    }
    const cur = this._state.tacticalPausesRemainingThisWave ?? cap;
    if (cur <= 0) return false;
    this._state.tacticalPausesRemainingThisWave = cur - 1;
    this.recordTacticalPause();
    return true;
  }

  recordTacticalPause(): void {
    this._state.stats.tacticalPauses = (this._state.stats.tacticalPauses ?? 0) + 1;
  }

  private allocUid = (): number => {
    const id = this.nextUid;
    this.nextUid += 1;
    return id;
  };

  private makeHookCtx(
    events: SimEvent[],
    kills: Array<{ enemy: BattleState['enemies'][number]; enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>; supplies: number }>,
  ): HookFireContext {
    return {
      config: this.config,
      state: this._state,
      map: this._map,
      rng: this.rng,
      allocUid: this.allocUid,
      events,
      kills,
      onTowerBuilt: (_tower) => {
        this.hooks.fire('towerBuilt', this.makeHookCtx(events, kills));
      },
      onAddPower: (powerId) => {
        this.hooks.addPower(powerId, this.config, this._state);
      },
    };
  }

  private placeRandomStartTraps(count: number, events: SimEvent[]): void {
    const spikeDef = this.config.structures.get('spike_trap');
    if (!spikeDef) return;

    const candidates: TileCoord[] = [];
    for (let row = 0; row < MAP_ROWS; row++) {
      for (let col = 0; col < MAP_COLS; col++) {
        const tile = { col, row };
        if (
          this._map.isPlaceablePath(tile) &&
          !this._state.structures.some((s) => s.tile.col === col && s.tile.row === row)
        ) {
          candidates.push(tile);
        }
      }
    }

    this.rng.shuffle(candidates);
    const toPlace = Math.min(count, candidates.length);
    for (let i = 0; i < toPlace; i++) {
      const tile = candidates[i]!;
      const structure = createStructure(
        this.allocUid(),
        spikeDef,
        tile,
        this.hooks.modifiers,
        this.config.balance.battle.barricadeAttackIntervalTicks,
      );
      this._state.structures.push(structure);
      events.push({
        type: 'structurePlaced',
        uid: structure.uid,
        defId: structure.defId,
        tile: { col: tile.col, row: tile.row },
      });
    }
  }

  private spawnEnemy(
    enemyId: EnemyId,
    pathIndex: number,
    elite: boolean,
    affixes: readonly AffixId[],
    hpMul: number,
    progress: number,
    events: SimEvent[],
    originWave?: number,
  ): void {
    const def = this.config.enemies.get(enemyId);
    if (!def) return;

    const waveForEnemy = originWave ?? this._state.waveIndex;
    const enemy = createEnemy({
      uid: this.allocUid(),
      def,
      config: this.config,
      map: this._map,
      actIndex: this.init.act,
      floor: this.init.floor,
      waveIndex: waveForEnemy,
      pathIndex,
      elite,
      affixes,
      enemyHpMul: this.hooks.modifiers.enemyHpMul,
      bossHpMul: this.bossHpMul,
      hpMul,
      progress,
    });
    enemy.spawnWave = waveForEnemy;

    // Dark fog shroud shield (e.g. Ascension A11) when spawning in darkness
    if (
      this.hooks.modifiers.darkEnemyShieldPct > 0 &&
      getPosLight(this._state, enemy.pos.x, enemy.pos.y) === 0
    ) {
      enemy.shield += Math.max(1, Math.round(enemy.maxHp * this.hooks.modifiers.darkEnemyShieldPct));
    }

    for (const st of this.hooks.modifiers.enemySpawnStatus) {
      const applied = applyStatus(enemy, st, {
        balance: this.config.balance,
        isBoss: def.role === 'boss',
        chillDurationMul: this.hooks.modifiers.chillDurationMul,
        burnMaxStacksAdd: this.hooks.modifiers.burnMaxStacks,
        unlimitedBurn: this.hooks.modifiers.unlimitedBurn,
      });
      if (applied) {
        recordMaxHex(this._state.stats, enemy);
        events.push({ type: 'statusApplied', uid: enemy.uid, status: st.type });
      }
    }

    this._state.enemies.push(enemy);
    this.enemiesSeen.add(def.id);
    events.push({
      type: 'enemySpawned',
      uid: enemy.uid,
      defId: def.id,
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      boss: def.role === 'boss',
      elite: enemy.elite,
      flying: enemy.flying,
      affixes: [...enemy.affixes],
    });
  }

  private materializeSpawns(requests: readonly SpawnRequest[], events: SimEvent[]): void {
    for (const req of requests) {
      for (let i = 0; i < req.count; i++) {
        this.spawnEnemy(
          req.enemyId,
          req.pathIndex,
          false,
          [],
          1,
          req.progress,
          events,
          req.spawnWave,
        );
      }
    }
  }

  private handleEnemyKills(
    kills: Array<{ enemy: BattleState['enemies'][number]; supplies: number }>,
    suppliesAlreadyAdded: boolean,
    events: SimEvent[],
  ): void {
    for (const k of kills) {
      this._state.stats.kills += 1;
      if (!suppliesAlreadyAdded && k.supplies > 0) {
        this._state.supplies += k.supplies;
        recordSuppliesGain(this._state.stats, k.supplies, this._state.supplies);
        emitResourceChanged(events, 'supplies', this._state.supplies, k.supplies);
      }

      const deathRes = triggerEnemyDeathAbilities(k.enemy, this._state.towers);
      events.push(...deathRes.events);
      if (deathRes.spawns.length > 0) {
        this.materializeSpawns(deathRes.spawns, events);
      }

      if (
        this.hooks.modifiers.darkKillRefundEnergyMax > 0 &&
        (this._state.darkKillEnergyRefundsThisWave ?? 0) < this.hooks.modifiers.darkKillRefundEnergyMax &&
        getPosLight(this._state, k.enemy.pos.x, k.enemy.pos.y) === 0
      ) {
        this._state.darkKillEnergyRefundsThisWave = (this._state.darkKillEnergyRefundsThisWave ?? 0) + 1;
        const prevE = this._state.energy;
        this._state.energy = Math.min(this._state.energyCap, this._state.energy + 1);
        emitResourceChanged(events, 'energy', this._state.energy, this._state.energy - prevE);
      }

      const hookKills: Array<{ enemy: BattleState['enemies'][number]; enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>; supplies: number }> = [];
      this.hooks.fire('enemyKilled', this.makeHookCtx(events, hookKills), {
        enemyHexStacks: k.enemy.hex?.stacks ?? 0,
      });
      if (hookKills.length > 0) {
        this.handleEnemyKills(hookKills, true, events);
      }

      if (k.enemy.hex && k.enemy.hex.stacks > 0) {
        const plagueKills: Array<{
          enemy: BattleState['enemies'][number];
          enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>;
          supplies: number;
        }> = [];
        const plagueMaxHit = triggerHexDeathPlague(
          {
            config: this.config,
            state: this._state,
            enemies: this._state.enemies,
            towers: this._state.towers,
            modifiers: this.hooks.modifiers,
            coreHp: this._state.coreHp,
            maxCoreHp: this._state.maxCoreHp,
            tempKillSupplies: this.getTempKillSupplies(),
            events,
            kills: plagueKills,
          },
          k.enemy,
        );
        recordMaxHit(this._state.stats, plagueMaxHit);
        if (plagueKills.length > 0) {
          this.handleEnemyKills(plagueKills, false, events);
        }
      }
    }
  }

  private getTempEnemySpeedMul(): number {
    let mul = 1;
    for (const t of this._state.temps) {
      if (t.stat === 'enemySpeedMul') mul *= t.value;
    }
    return mul;
  }

  private getTempKillSupplies(): number {
    let sum = 0;
    for (const t of this._state.temps) {
      if (t.stat === 'killSupplies') sum += t.value;
    }
    return sum;
  }

  private grantWaveClearReward(clearedWave: number, events: SimEvent[]): void {
    const bonusSupplies =
      this.config.balance.battle.waveClearSuppliesBase +
      this.config.balance.battle.waveClearSuppliesPerWave * (clearedWave + 1) +
      this.hooks.modifiers.waveClearSuppliesAdd;
    this._state.supplies += bonusSupplies;
    recordSuppliesGain(this._state.stats, bonusSupplies, this._state.supplies);
    this._state.stats.wavesCleared += 1;
    events.push({ type: 'waveCleared', waveIndex: clearedWave, bonusSupplies });
    emitResourceChanged(events, 'supplies', this._state.supplies, bonusSupplies);

    const clearKills: Array<{
      enemy: BattleState['enemies'][number];
      enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>;
      supplies: number;
    }> = [];
    this.hooks.fire('waveClear', this.makeHookCtx(events, clearKills));
    if (clearKills.length > 0) {
      this.handleEnemyKills(clearKills, true, events);
    }
  }

  private flushPendingWaveClears(events: SimEvent[]): void {
    const pending = this._state.pendingWaveClearWaves;
    if (!pending || pending.length === 0) return;
    const remaining: number[] = [];
    for (const w of pending) {
      const hasResidual = this._state.enemies.some(
        (e) => e.alive && (e.spawnWave ?? 0) <= w,
      );
      if (hasResidual) {
        remaining.push(w);
      } else {
        this.grantWaveClearReward(w, events);
      }
    }
    this._state.pendingWaveClearWaves = remaining;
  }

  private beginWave(events: SimEvent[], fromPhase: 'build' | 'wave' = 'build'): void {
    const wave = this.resolveEffectiveWaveDef(this._state.waveIndex);
    if (!wave) {
      throw new Error(`Missing wave definition for waveIndex ${this._state.waveIndex}`);
    }
    this._state.phase = 'wave';
    this._state.towerCardsThisWave = 0;
    this._state.darkKillEnergyRefundsThisWave = 0;
    this._state.resonanceCoilProcsThisWave = 0;
    this._state.tacticalPausesRemainingThisWave = this.maxTacticalPausesPerWave;
    this._state.energyTimer = 0;
    this._state.drawTimer = 0;
    for (const t of this._state.towers) {
      t.awakeningSuppliesEarned = 0;
      t.awakeningDrawsUsed = 0;
    }
    if (this.hooks.modifiers.waveStartCoreHpLoss > 0 && this._state.coreHp > 1) {
      const loss = Math.min(this._state.coreHp - 1, this.hooks.modifiers.waveStartCoreHpLoss);
      this._state.coreHp -= loss;
      this._state.stats.coreDamageTaken += loss;
      events.push({ type: 'coreDamaged', hp: this._state.coreHp, amount: loss, absorbed: 0 });
    }
    if (this.hooks.modifiers.waveStartBeamSweepTicks > 0) {
      addTransientLight(this._state, {
        x: 10,
        y: 6,
        radius: 16,
        level: 2,
        remainingTicks: this.hooks.modifiers.waveStartBeamSweepTicks,
      });
      recomputeLightGrid(this._state, this._map, this.config);
    }
    this.spawner = new WaveSpawner(wave);
    if (fromPhase === 'build') {
      events.push({ type: 'phaseChanged', from: 'build', to: 'wave' });
    }
    events.push({
      type: 'waveStarted',
      waveIndex: this._state.waveIndex,
      total: this._state.totalWaves,
    });

    const waveKills: Array<{
      enemy: BattleState['enemies'][number];
      enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>;
      supplies: number;
    }> = [];
    this.hooks.fire('waveStart', this.makeHookCtx(events, waveKills));
    if (waveKills.length > 0) {
      this.handleEnemyKills(waveKills, true, events);
    }
  }

  private settleWaveTransition(events: SimEvent[], opts: { early: boolean }): void {
    const clearedWave = this._state.waveIndex;

    if (opts.early) {
      const earlySupplies = 6;
      this._state.supplies += earlySupplies;
      recordSuppliesGain(this._state.stats, earlySupplies, this._state.supplies);
      emitResourceChanged(events, 'supplies', this._state.supplies, earlySupplies);

      const beforeEnergy = this._state.energy;
      this._state.energy = Math.min(this._state.energyCap, this._state.energy + 1);
      emitResourceChanged(events, 'energy', this._state.energy, this._state.energy - beforeEnergy);

      if (this._state.enemies.some((e) => e.alive)) {
        if (!this._state.pendingWaveClearWaves) {
          this._state.pendingWaveClearWaves = [];
        }
        this._state.pendingWaveClearWaves.push(clearedWave);
      } else {
        this.grantWaveClearReward(clearedWave, events);
      }
    } else {
      this.grantWaveClearReward(clearedWave, events);
    }

    // Remove 'wave' duration temps
    this._state.temps = this._state.temps.filter((t) => t.ticks !== 'wave');

    if (!opts.early && clearedWave + 1 >= this._state.totalWaves) {
      this._state.phase = 'won';
      this.spawner = null;
      events.push({ type: 'phaseChanged', from: 'wave', to: 'won' });
      events.push({ type: 'battleEnded', outcome: this.outcome()! });
      return;
    }

    this._state.waveIndex = clearedWave + 1;
    this._state.energyTimer = 0;
    this._state.drawTimer = 0;

    rechargeWaveTraps(this._state, this.config, this.hooks.modifiers);

    for (const s of this._state.structures) {
      const sDef = this.config.structures.get(s.defId);
      if (sDef?.kind === 'lantern') {
        s.remainingTicks -= 1;
      }
    }
    this._state.structures = this._state.structures.filter((s) => {
      const sDef = this.config.structures.get(s.defId);
      return sDef ? isStructureAlive(s, sDef, this._state) : false;
    });

    if (clearedWave + 1 > this.hooks.modifiers.fogTideImmuneWaves) {
      this._state.light.fogTideLevel += 1;
    }
    recomputeLightGrid(this._state, this._map, this.config);
    events.push({
      type: 'lightChanged',
      beamAngleDeg10: this._state.light.beamAngleDeg10,
      fogTideLevel: this._state.light.fogTideLevel,
    });

    if (!opts.early) {
      this._state.phase = 'build';
      this.spawner = null;
      events.push({ type: 'phaseChanged', from: 'wave', to: 'build' });

      // Build phase entry energy
      const beforeEnergy = this._state.energy;
      this._state.energy = Math.min(
        this._state.energyCap,
        this._state.energy + this.config.balance.battle.buildPhaseEnergyGain,
      );
      emitResourceChanged(events, 'energy', this._state.energy, this._state.energy - beforeEnergy);
    }

    // Refill hand to handSize
    const needDraw = Math.max(0, this.hooks.modifiers.handSize - this._state.deck.hand.length);
    if (needDraw > 0) {
      drawCards(this._state, needDraw, this.config, this.hooks.modifiers, this.rng, events);
    }
  }

  dispatch(cmd: BattleCommand): CommandResult {
    return executeBattleCommand(cmd, {
      config: this.config,
      state: this._state,
      map: this._map,
      modifiers: this.hooks.modifiers,
      rng: this.rng,
      allocUid: this.allocUid,
      onStartWave: (events) => {
        this.beginWave(events, 'build');
      },
      onCallNextWaveEarly: (events) => {
        if (!this.canCallNextWaveEarly()) return false;
        const nextWave = this.init.waves[this._state.waveIndex + 1];
        if (!nextWave) return false;
        this.settleWaveTransition(events, { early: true });
        this.beginWave(events, 'wave');
        return true;
      },
      onTowerBuilt: (tower, events, kills) => {
        if (
          this.hooks.modifiers.lightBurstOnBuildEveryN > 0 &&
          this._state.towers.length % this.hooks.modifiers.lightBurstOnBuildEveryN === 0
        ) {
          addTransientLight(this._state, {
            x: tower.tile.col + 0.5,
            y: tower.tile.row + 0.5,
            radius: this.hooks.modifiers.lightBurstOnBuildRadius,
            level: 2,
            remainingTicks: 160,
          });
          recomputeLightGrid(this._state, this._map, this.config);
        }
        this.hooks.fire('towerBuilt', this.makeHookCtx(events, kills));
      },
      onCardPlayed: (cardType, events, kills, spellMeta) => {
        this.hooks.fire('cardPlayed', this.makeHookCtx(events, kills), { cardType });
        if (cardType === 'spell') {
          this.hooks.fire('spellPlayed', this.makeHookCtx(events, kills), { cardType });
          const spellTowerCtx = {
            config: this.config,
            towers: this._state.towers,
            enemies: this._state.enemies,
            modifiers: this.hooks.modifiers,
            temps: this._state.temps,
            charge: this._state.charge,
            coreHp: this._state.coreHp,
            maxCoreHp: this._state.maxCoreHp,
            towerPenaltyMul: computeCurseRustPenalty(this._state, this.config),
            map: this._map,
            state: this._state,
            rng: this.rng,
          };
          const pylonRes = triggerArcPylonsOnSpell(spellTowerCtx);
          events.push(...pylonRes.events);
          recordMaxHit(this._state.stats, pylonRes.maxHit);
          for (const ev of pylonRes.events) {
            if (ev.type === 'enemyDamaged' && ev.source === 'tower') {
              recordTowerDamage(this._state.stats, 'arc_pylon', ev.amount);
            }
          }
          if (pylonRes.kills.length > 0) {
            this.handleEnemyKills(pylonRes.kills, false, events);
          }

          const prevDmg = new Map<number, number>();
          for (const t of this._state.towers) {
            prevDmg.set(t.uid, t.stats.damage);
          }
          const volleyRes = triggerArcCircuitAndOverloadVolley(spellTowerCtx, {
            spellPos: spellMeta?.pos ?? null,
            overloadVolley: Boolean(spellMeta?.overloadVolley),
          });
          events.push(...volleyRes.events);
          recordMaxHit(this._state.stats, volleyRes.maxHit);
          for (const t of this._state.towers) {
            const delta = t.stats.damage - (prevDmg.get(t.uid) ?? 0);
            if (delta > 0) {
              recordTowerDamage(this._state.stats, t.defId, delta);
            }
          }
          if (volleyRes.kills.length > 0) {
            this.handleEnemyKills(volleyRes.kills, false, events);
          }
        }
      },
      onAddPower: (powerId) => {
        this.hooks.addPower(powerId, this.config, this._state);
      },
      onKills: (kills, events) => {
        this.handleEnemyKills(kills, true, events);
      },
    });
  }

  step(): SimEvent[] {
    if (this._state.phase !== 'wave') {
      return [];
    }

    const events: SimEvent[] = [];
    this._state.tick += 1;
    this._state.stats.ticks += 1;

    // ------------------------------------------------------------------------
    // Step 1: WaveSpawner advances and spawns enemies
    // ------------------------------------------------------------------------
    if (this.spawner) {
      const entries = this.spawner.step();
      for (const entry of entries) {
        this.spawnEnemy(
          entry.enemyId,
          entry.pathIndex,
          entry.elite,
          entry.affixes,
          entry.hpMul,
          0,
          events,
        );
      }
    }

    // ------------------------------------------------------------------------
    // Step 2: Enemy statuses (burn -> timers) & enemy abilities
    // ------------------------------------------------------------------------
    const existingEnemyCount = this._state.enemies.length;
    for (let i = 0; i < existingEnemyCount; i++) {
      const enemy = this._state.enemies[i]!;
      if (!enemy.alive) continue;
      const def = this.config.enemies.get(enemy.defId);
      if (!def) continue;

      const statusRes = tickEnemyStatuses(enemy, def, {
        balance: this.config.balance,
        modifiers: this.hooks.modifiers,
        coreHp: this._state.coreHp,
        maxCoreHp: this._state.maxCoreHp,
      });
      events.push(...statusRes.events);
      recordMaxHit(this._state.stats, statusRes.burnDamageDealt);

      if (statusRes.burnDamageDealt > 0 && statusRes.burnSourceTowerUid !== null) {
        const burnTower = this._state.towers.find((t) => t.uid === statusRes.burnSourceTowerUid);
        if (burnTower) {
          burnTower.stats.damage += statusRes.burnDamageDealt;
          recordTowerDamage(this._state.stats, burnTower.defId, statusRes.burnDamageDealt);
        }
      }

      if (statusRes.killedByBurn) {
        const credit = getTowerKillSuppliesBonus(
          statusRes.burnSourceTowerUid,
          this._state.towers,
          this.config,
          this.hooks.modifiers,
          this._state.temps,
        );
        if (credit.tower) {
          const tDef = this.config.towers.get(credit.tower.defId);
          if (tDef) {
            recordTowerKillCredit(credit.tower, tDef);
          }
          let boostShieldOnKill = 0;
          for (const b of credit.tower.boosts) {
            if (b.effect.kind === 'towerArmorPierce') {
              boostShieldOnKill += b.effect.shieldOnKill;
            }
          }
          if (boostShieldOnKill > 0) {
            this._state.shield += boostShieldOnKill;
            emitResourceChanged(events, 'shield', this._state.shield, boostShieldOnKill);
          }
        }
        const supplies =
          def.supplies +
          this.hooks.modifiers.killSupplies +
          this.getTempKillSupplies() +
          credit.auraGoldPerKill +
          credit.towerKillSupplies;
        events.push({
          type: 'enemyKilled',
          uid: enemy.uid,
          defId: enemy.defId,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          supplies,
        });
        this.handleEnemyKills([{ enemy, supplies }], false, events);
        continue;
      }

      if (!enemy.alive) continue;

      const abRes = tickEnemyAbilities(enemy, {
        enemies: this._state.enemies,
        towers: this._state.towers,
        map: this._map,
        rng: this.rng,
        posLight: getPosLight(this._state, enemy.pos.x, enemy.pos.y),
        isBoss: def.role === 'boss',
      });
      events.push(...abRes.events);
      if (abRes.spawns.length > 0) {
        this.materializeSpawns(abRes.spawns, events);
      }
    }

    // ------------------------------------------------------------------------
    // Step 2.5 (SPEC v3.0 §2.2.10 #3): Deterministic light field & beam update
    // ------------------------------------------------------------------------
    stepBeamAndLights(this._state, this._map, this.config, events);

    // ------------------------------------------------------------------------
    // Step 3: Tower debuff timers, tower focus/pulse, clockwork reloader, persistent traps
    // ------------------------------------------------------------------------
    tickTowerDebuffs(this._state.towers);
    for (const t of this._state.towers) {
      if ((t.spellPulseTicks ?? 0) > 0) {
        t.spellPulseTicks = (t.spellPulseTicks ?? 1) - 1;
      }
      const litNow = getTileLight(this._state, t.tile.col, t.tile.row) === 2;
      if (litNow) {
        t.litFocusTicks = Math.min(80, (t.litFocusTicks ?? 0) + 1);
      } else if ((t.litFocusTicks ?? 0) > 0) {
        t.litFocusTicks = Math.max(0, (t.litFocusTicks ?? 0) - 2);
      }
    }

    if (this.hooks.modifiers.clockworkReloaderTicks > 0) {
      this._state.clockworkTimer = (this._state.clockworkTimer ?? 0) + 1;
      if (this._state.clockworkTimer >= this.hooks.modifiers.clockworkReloaderTicks) {
        this._state.clockworkTimer = 0;
        let reloaded = false;
        for (const s of this._state.structures) {
          const def = this.config.structures.get(s.defId);
          if (!def || def.kind !== 'trap' || def.persistent) continue;
          const cap = (def.charges ?? 1) + this.hooks.modifiers.trapChargesAdd;
          const isLit = getTileLight(this._state, s.tile.col, s.tile.row) >= 1;
          if ((s.charges > 0 || isLit) && s.charges < cap) {
            s.charges += 1;
            reloaded = true;
          }
        }
        if (reloaded) {
          events.push({ type: 'hookTriggered', sourceId: 'relic:clockwork_reloader' });
        }
      }
    }

    const persistRes = stepPersistentTraps({
      config: this.config,
      structures: this._state.structures,
      enemies: this._state.enemies,
      map: this._map,
      modifiers: this.hooks.modifiers,
      coreHp: this._state.coreHp,
      maxCoreHp: this._state.maxCoreHp,
      tempKillSupplies: this.getTempKillSupplies(),
      rng: this.rng,
      state: this._state,
      towers: this._state.towers,
    });
    events.push(...persistRes.events);
    this._state.stats.damageByStructure += persistRes.damageByStructure;
    recordMaxHit(this._state.stats, persistRes.maxHit);
    for (const e of this._state.enemies) {
      recordMaxHex(this._state.stats, e);
    }
    if (persistRes.kills.length > 0) {
      this.handleEnemyKills(persistRes.kills, false, events);
    }

    // ------------------------------------------------------------------------
    // Step 4: Enemy movement, barricades/traps, leak resolution & phoenix
    // ------------------------------------------------------------------------
    const globalSpeedMul =
      this.hooks.modifiers.enemySpeedMul *
      (this._state.waveIndex === 0 ? this.hooks.modifiers.firstWaveEnemySpeedMul : 1) *
      this.getTempEnemySpeedMul();

    const leakedEnemies: BattleState['enemies'] = [];
    for (const enemy of this._state.enemies) {
      if (!enemy.alive) continue;
      const def = this.config.enemies.get(enemy.defId);
      if (!def) continue;
      const posLight = getPosLight(this._state, enemy.pos.x, enemy.pos.y);
      const inBrightBeam = posLight === 2;
      const flyMul = enemy.flying ? this.hooks.modifiers.flyingSpeedMul : 1;
      const moveRes = moveEnemy(
        enemy,
        def,
        this._map,
        this.hooks.modifiers.permanentChill,
        globalSpeedMul * flyMul,
        this._state.structures,
        inBrightBeam ? BEAM_ENEMY_SPEED_MUL : 1,
        posLight,
      );
      if (moveRes.leaked) {
        leakedEnemies.push(enemy);
      }
    }

    const structRes = stepTrapsAndBarricades({
      config: this.config,
      structures: this._state.structures,
      enemies: this._state.enemies,
      map: this._map,
      modifiers: this.hooks.modifiers,
      coreHp: this._state.coreHp,
      maxCoreHp: this._state.maxCoreHp,
      tempKillSupplies: this.getTempKillSupplies(),
      rng: this.rng,
      state: this._state,
      towers: this._state.towers,
    });
    events.push(...structRes.events);
    this._state.stats.barricadeDamageTaken += structRes.barricadeDamageTaken;
    this._state.stats.damageByStructure += structRes.damageByStructure;
    recordMaxHit(this._state.stats, structRes.maxHit);
    for (const e of this._state.enemies) {
      recordMaxHex(this._state.stats, e);
    }
    if (structRes.kills.length > 0) {
      this.handleEnemyKills(structRes.kills, false, events);
    }

    // Resolve leaked enemies (ignoring any that died or were pushed back by a trap)
    for (let li = 0; li < leakedEnemies.length; li++) {
      const enemy = leakedEnemies[li]!;
      if (!enemy.alive) continue;
      const totalLen = enemy.flying
        ? this._map.flightLength(enemy.pathIndex)
        : this._map.pathLength(enemy.pathIndex);
      if (enemy.progress < totalLen) continue;

      const def = this.config.enemies.get(enemy.defId);
      if (!def) continue;
      enemy.alive = false;

      const coreDmg = def.coreDamage + this.hooks.modifiers.coreDamageAdd;
      const absorbed = Math.min(this._state.shield, coreDmg);
      if (absorbed > 0) {
        this._state.shield -= absorbed;
        emitResourceChanged(events, 'shield', this._state.shield, -absorbed);
      }
      const hpDmg = coreDmg - absorbed;
      this._state.coreHp = Math.max(0, this._state.coreHp - hpDmg);
      this._state.stats.leaks += 1;
      this._state.stats.coreDamageTaken += hpDmg;

      events.push({ type: 'enemyLeaked', uid: enemy.uid, coreDamage: coreDmg });
      events.push({
        type: 'coreDamaged',
        hp: this._state.coreHp,
        amount: hpDmg,
        absorbed,
      });

      if (hpDmg > 0) {
        const dmgKills: Array<{ enemy: BattleState['enemies'][number]; enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>; supplies: number }> = [];
        this.hooks.fire('coreDamaged', this.makeHookCtx(events, dmgKills));
        if (dmgKills.length > 0) {
          this.handleEnemyKills(dmgKills, true, events);
        }
      }

      if (this._state.coreHp <= 0) {
        if (this._state.phoenixAvailable && !this._state.phoenixUsed) {
          this._state.phoenixUsed = true;
          this._state.phoenixAvailable = false;
          this._state.coreHp = Math.max(1, Math.round(this._state.maxCoreHp * 0.5));
          events.push({ type: 'phoenixRevive', hp: this._state.coreHp });
          // Clear remaining leaking enemies on this tick without further core damage
          for (let rest = li + 1; rest < leakedEnemies.length; rest++) {
            leakedEnemies[rest]!.alive = false;
          }
          break;
        } else {
          this.killedBy = enemy.defId;
          this._state.phase = 'lost';
          events.push({ type: 'phaseChanged', from: 'wave', to: 'lost' });
          events.push({ type: 'battleEnded', outcome: this.outcome()! });
          return events;
        }
      }
    }

    // ------------------------------------------------------------------------
    // Step 5: Towers fire in ascending uid order
    // ------------------------------------------------------------------------
    const rustPenalty = computeCurseRustPenalty(this._state, this.config);
    const prevTowerDamage = new Map<number, number>();
    for (const t of this._state.towers) {
      prevTowerDamage.set(t.uid, t.stats.damage);
    }

    const towerRes = stepTowers({
      config: this.config,
      towers: this._state.towers,
      enemies: this._state.enemies,
      modifiers: this.hooks.modifiers,
      temps: this._state.temps,
      charge: this._state.charge,
      coreHp: this._state.coreHp,
      maxCoreHp: this._state.maxCoreHp,
      towerPenaltyMul: rustPenalty,
      map: this._map,
      state: this._state,
      rng: this.rng,
    });
    events.push(...towerRes.events);
    recordMaxHit(this._state.stats, towerRes.maxHit);

    for (const t of this._state.towers) {
      const delta = t.stats.damage - (prevTowerDamage.get(t.uid) ?? 0);
      if (delta > 0) {
        recordTowerDamage(this._state.stats, t.defId, delta);
      }
    }
    for (const e of this._state.enemies) {
      recordMaxHex(this._state.stats, e);
    }

    if (towerRes.kills.length > 0) {
      this.handleEnemyKills(towerRes.kills, false, events);
    }

    // ------------------------------------------------------------------------
    // Step 6: Timed strikes, temp buff timers, energy regen, draw timer, interval hooks
    // ------------------------------------------------------------------------
    for (let i = this._state.strikes.length - 1; i >= 0; i--) {
      const strike = this._state.strikes[i]!;
      strike.in -= 1;
      if (strike.in <= 0) {
        strike.in = strike.everyTicks;
        const alive = this._state.enemies.filter((e) => isEnemyTargetable(e));
        if (alive.length > 0) {
          const target = this.rng.pick(alive);
          const def = this.config.enemies.get(target.defId);
          if (def) {
            const dmg = applyDamage({
              base: strike.damage,
              element: strike.element,
              source: 'spell',
              target,
              targetDef: def,
              balance: this.config.balance,
              modifiers: this.hooks.modifiers,
              coreHp: this._state.coreHp,
              maxCoreHp: this._state.maxCoreHp,
              charge: this._state.charge,
            });
            this._state.stats.damageBySpell += dmg.total;
            recordMaxHit(this._state.stats, dmg.total);
            if (dmg.immune) {
              events.push({
                type: 'enemyImmune',
                uid: target.uid,
                element: strike.element,
                pos: { x: target.pos.x, y: target.pos.y },
              });
            } else if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
              events.push({
                type: 'enemyDamaged',
                uid: target.uid,
                amount: dmg.total,
                shieldAbsorbed: dmg.shieldAbsorbed,
                element: strike.element,
                crit: false,
                pos: { x: target.pos.x, y: target.pos.y },
                source: 'spell',
              });
            }
            if (dmg.killed) {
              const supplies =
                def.supplies + this.hooks.modifiers.killSupplies + this.getTempKillSupplies();
              events.push({
                type: 'enemyKilled',
                uid: target.uid,
                defId: target.defId,
                pos: { x: target.pos.x, y: target.pos.y },
                supplies,
              });
              this.handleEnemyKills([{ enemy: target, supplies }], false, events);
            }
          }
        }
      }
      strike.ticks -= 1;
      if (strike.ticks <= 0) {
        this._state.strikes.splice(i, 1);
      }
    }

    if ((this._state.beamFocusTicks ?? 0) > 0) {
      this._state.beamFocusTicks = (this._state.beamFocusTicks ?? 1) - 1;
    }

    for (let i = this._state.temps.length - 1; i >= 0; i--) {
      const temp = this._state.temps[i]!;
      if (temp.ticks !== 'wave') {
        temp.ticks -= 1;
        if (temp.ticks <= 0) {
          this._state.temps.splice(i, 1);
        }
      }
    }

    this._state.energyTimer += 1;
    if (this._state.energyTimer >= this.hooks.modifiers.energyRegenTicks) {
      this._state.energyTimer = 0;
      if (this._state.energy < this._state.energyCap) {
        this._state.energy += 1;
        emitResourceChanged(events, 'energy', this._state.energy, 1);
      }
    }

    if (this.config.balance.battle.waveDrawTicks > 0) {
      this._state.drawTimer += 1;
      if (this._state.drawTimer >= this.config.balance.battle.waveDrawTicks) {
        this._state.drawTimer = 0;
        drawOneCard(this._state, this.config, this.hooks.modifiers, this.rng, events);
      }
    }

    const intervalKills: Array<{ enemy: BattleState['enemies'][number]; enemyDef: NonNullable<ReturnType<GameConfig['enemies']['get']>>; supplies: number }> = [];
    this.hooks.fire('interval', this.makeHookCtx(events, intervalKills));
    if (intervalKills.length > 0) {
      this.handleEnemyKills(intervalKills, true, events);
    }

    // ------------------------------------------------------------------------
    // Step 7: Cleanup dead enemies / structures; check wave clear
    // ------------------------------------------------------------------------
    this._state.enemies = this._state.enemies.filter((e) => e.alive);
    this._state.structures = this._state.structures.filter((s) => {
      const def = this.config.structures.get(s.defId);
      if (!def) return false;
      const alive = isStructureAlive(s, def, this._state);
      if (
        !alive &&
        def.kind === 'trap' &&
        !def.persistent &&
        s.charges <= 0 &&
        !events.some((ev) => ev.type === 'structureRemoved' && ev.uid === s.uid)
      ) {
        events.push({ type: 'structureRemoved', uid: s.uid, reason: 'depleted' });
      }
      return alive;
    });

    this.flushPendingWaveClears(events);
    this._state.enemies = this._state.enemies.filter((e) => e.alive);

    if ((this.spawner === null || this.spawner.done) && this._state.enemies.length === 0) {
      this.settleWaveTransition(events, { early: false });
    }

    recordMaxCharge(this._state.stats, this._state.charge);
    return events;
  }

  toCheckpoint(): BattleCheckpoint {
    return createCheckpoint(
      this._state,
      this.rng.getState(),
      this.nextUid,
      0,
      Array.from(this.enemiesSeen),
    );
  }

  outcome(): BattleOutcome | null {
    if (this._state.phase !== 'won' && this._state.phase !== 'lost') {
      return null;
    }
    return {
      result: this._state.phase,
      coreHp: this._state.coreHp,
      consumables: [...this._state.consumables],
      phoenixUsed: this._state.phoenixUsed,
      stats: cloneJson(this._state.stats),
      enemiesSeen: Array.from(this.enemiesSeen),
      killedBy: this.killedBy,
      embersPenalty: computeCurseGreedPenalty(this._state, this.config),
    };
  }

  getTowerStats(uid: number): {
    damage: number;
    range: number;
    cooldownTicks: number;
    upgradeCost: number | null;
    auraBonus: number;
    disabled: boolean;
  } {
    const tower = this._state.towers.find((t) => t.uid === uid);
    if (!tower) {
      throw new Error(`Tower ${uid} not found`);
    }
    const stats = computeTowerStats(tower, this._state.towers, this.config, this.hooks.modifiers, {
      charge: this._state.charge,
      temps: this._state.temps,
      freeUpgrades: this._state.freeUpgrades,
      upgradeCostBattleMul: this._state.upgradeCostBattleMul,
      towerPenaltyMul: computeCurseRustPenalty(this._state, this.config),
      specialTile: this._map.getSpecialTile(tower.tile),
      structures: this._state.structures,
      towerLit: getTileLight(this._state, tower.tile.col, tower.tile.row) === 2,
      precomputedLinks: this.getActiveTowerLinks(),
    });
    return {
      damage: stats.damage,
      range: stats.range,
      cooldownTicks: stats.cooldownTicks,
      upgradeCost: stats.upgradeCost,
      auraBonus: stats.auraBonus,
      disabled: stats.disabled,
    };
  }

  private buildTowerLinksSignature(): string {
    const parts: string[] = [];
    for (const t of this._state.towers) {
      parts.push(`t:${t.uid}:${t.defId}:${t.tile.col},${t.tile.row}`);
    }
    for (const s of this._state.structures) {
      const def = this.config.structures.get(s.defId);
      if (!def || (def.kind !== 'trap' && def.kind !== 'barricade')) continue;
      const active =
        def.kind === 'barricade'
          ? s.hp > 0
          : def.persistent
            ? s.remainingTicks > 0
            : s.charges > 0;
      if (!active) continue;
      parts.push(`s:${s.uid}:${s.defId}:${s.tile.col},${s.tile.row}`);
    }
    return parts.join('|');
  }

  getActiveTowerLinks(): ActiveTowerLink[] {
    const sig = this.buildTowerLinksSignature();
    if (sig !== this.cachedTowerLinksSig) {
      this.cachedTowerLinksSig = sig;
      this.cachedTowerLinks = computeTowerLinks(
        this._state.towers,
        this._state.structures,
        this.config,
      );
    }
    return this.cachedTowerLinks;
  }

  sortHand(): boolean {
    return sortHandInPlace(this._state.deck.hand, this.config);
  }

  validatePlay(handIndex: number, target?: CardTarget): CommandErrorCode | null {
    return validateCardPlay(
      handIndex,
      target,
      this._state,
      this._map,
      this.config,
      this.hooks.modifiers,
    );
  }

  effectiveCardCost(handIndex: number): { energy: number; supplies: number } {
    const inst = this._state.deck.hand[handIndex];
    if (inst === undefined) {
      throw new RangeError(`Invalid hand index ${handIndex}`);
    }
    const def = resolveCard(this.config, inst);
    return computeEffectiveCardCost(def, this._state, this.hooks.modifiers);
  }
}
