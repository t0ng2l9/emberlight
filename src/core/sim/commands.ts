import { type GameConfig, resolveCard } from '../config/loadConfig';
import type { Rng } from '../rng';
import type {
  BattleCommand,
  BattleModifiers,
  BattleState,
  CardTarget,
  CommandResult,
  PowerId,
  SimEvent,
  TowerState,
  Vec2,
} from '../types';
import type { BattleMap } from './battleMap';
import {
  computeEffectiveCardCost,
  consumeCostReductionsForType,
  validateCardPlay,
} from './cards';
import { validateConsumableUse } from './consumables';
import { drawOneCard } from './deck';
import { type EffectKillRecord, executeCardEffects, notifyChargeSpent } from './effects';
import { emitResourceChanged } from './events';
import { normalizeDeg10, recomputeLightGrid } from './light';
import { triggerSpellTowerPulse } from './reactions';
import { recordMaxCharge, recordSuppliesGain } from './stats';
import { applyTowerLevelUpgrade, computeTowerStats } from './towers';

export interface CommandExecutionHooks {
  config: GameConfig;
  state: BattleState;
  map: BattleMap;
  modifiers: BattleModifiers;
  rng: Rng;
  allocUid: () => number;
  onStartWave: (events: SimEvent[]) => void;
  onCallNextWaveEarly?: (events: SimEvent[]) => boolean;
  onTowerBuilt: (tower: TowerState, events: SimEvent[], kills: EffectKillRecord[]) => void;
  onCardPlayed: (
    cardType: ReturnType<typeof resolveCard>['type'],
    events: SimEvent[],
    kills: EffectKillRecord[],
    spellMeta?: { pos: Vec2 | null; overloadVolley: boolean },
  ) => void;
  onAddPower: (powerId: PowerId) => void;
  onKills: (kills: EffectKillRecord[], events: SimEvent[]) => void;
}

function getSpellCastPosAndRadius(
  effects: ReturnType<typeof resolveCard>['effects'],
  target?: CardTarget,
): { pos: { x: number; y: number } | null; radius: number; element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' } {
  const pos = target?.kind === 'point' ? { x: target.x, y: target.y } : null;
  let radius = 0;
  let element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none' = 'none';
  for (const eff of effects) {
    if ('radius' in eff && typeof eff.radius === 'number' && eff.radius > radius) {
      radius = eff.radius;
    }
    if ('element' in eff && eff.element !== undefined && element === 'none') {
      element = eff.element;
    }
  }
  return { pos, radius, element };
}

export function executeBattleCommand(
  cmd: BattleCommand,
  ctx: CommandExecutionHooks,
): CommandResult {
  const { config, state, map, modifiers, rng, allocUid } = ctx;

  switch (cmd.type) {
    case 'startWave': {
      if (state.phase !== 'build') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      const events: SimEvent[] = [];
      ctx.onStartWave(events);
      return { ok: true, events };
    }

    case 'callNextWaveEarly': {
      if (state.phase !== 'wave') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      const events: SimEvent[] = [];
      const ok = ctx.onCallNextWaveEarly?.(events) ?? false;
      if (!ok) {
        return { ok: false, error: 'CANNOT_CALL_EARLY' };
      }
      return { ok: true, events };
    }

    case 'cycleCard': {
      if (state.phase !== 'build' && state.phase !== 'wave') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      if (cmd.handIndex < 0 || cmd.handIndex >= state.deck.hand.length) {
        return { ok: false, error: 'INVALID_HAND_INDEX' };
      }
      if (state.energy < 1) {
        return { ok: false, error: 'NOT_ENOUGH_ENERGY' };
      }
      if (state.deck.drawPile.length + state.deck.discardPile.length === 0) {
        return { ok: false, error: 'NO_CARDS_TO_CYCLE' };
      }
      const events: SimEvent[] = [];
      state.energy -= 1;
      state.stats.energySpent += 1;
      emitResourceChanged(events, 'energy', state.energy, -1);

      const cycled = state.deck.hand.splice(cmd.handIndex, 1)[0]!;
      drawOneCard(state, config, modifiers, rng, events);
      state.deck.discardPile.push(cycled);
      return { ok: true, events };
    }

    case 'playCard': {
      const err = validateCardPlay(cmd.handIndex, cmd.target, state, map, config, modifiers);
      if (err !== null) {
        return { ok: false, error: err };
      }

      const events: SimEvent[] = [];
      const kills: EffectKillRecord[] = [];
      const inst = state.deck.hand.splice(cmd.handIndex, 1)[0]!;
      const def = resolveCard(config, inst);
      const cost = computeEffectiveCardCost(def, state, modifiers);

      if (cost.energy > 0) {
        state.energy -= cost.energy;
        state.stats.energySpent += cost.energy;
        emitResourceChanged(events, 'energy', state.energy, -cost.energy);
      }
      if (cost.supplies > 0) {
        state.supplies -= cost.supplies;
        emitResourceChanged(events, 'supplies', state.supplies, -cost.supplies);
      }
      consumeCostReductionsForType(state, def.type);

      state.stats.cardsPlayed += 1;
      if (def.type === 'spell') {
        state.stats.spellsPlayed += 1;
      } else if (def.type === 'tower') {
        state.stats.towerCardsPlayed += 1;
        state.towerCardsThisWave += 1;
      }

      events.push({
        type: 'cardPlayed',
        card: inst,
        ...(cmd.target !== undefined ? { target: cmd.target } : {}),
      });

      const isSpell = def.type === 'spell';
      const castCharge = state.charge;
      const repeatCount = isSpell ? state.pendingSpellRepeats : 0;
      if (isSpell && repeatCount > 0) {
        state.pendingSpellRepeats = 0;
      }

      let spellPos: Vec2 | null = null;
      let overloadTriggered = false;
      const hasOwnChargeSpend =
        isSpell &&
        def.effects.some(
          (e) => e.kind === 'consumeChargeDamage' || e.kind === 'convertCharge',
        );
      if (isSpell) {
        const visual = getSpellCastPosAndRadius(def.effects, cmd.target);
        spellPos = visual.pos;
        if (state.overloadedReady) {
          overloadTriggered = true;
          state.overloadedReady = false;
          if (!hasOwnChargeSpend && state.charge > 0) {
            const spent = state.charge;
            state.charge = 0;
            emitResourceChanged(events, 'charge', 0, -spent);
            notifyChargeSpent(state, modifiers, events, spent);
          }
          events.push({
            type: 'comboReaction',
            kind: 'overloadVolley',
            pos: visual.pos ?? { x: 10, y: 6 },
            comboChain: 3,
          });
        }
        events.push({
          type: 'spellCast',
          card: inst,
          pos: visual.pos,
          radius: visual.radius,
          element: visual.element,
        });
      }

      const totalExecutions = 1 + repeatCount;
      for (let i = 0; i < totalExecutions; i++) {
        executeCardEffects(def.effects, {
          config,
          state,
          map,
          modifiers,
          rng,
          allocUid,
          cardInst: inst,
          target: cmd.target,
          spellCharge: castCharge,
          ...(overloadTriggered ? { spellDamageMul: 2 } : {}),
          events,
          kills,
          onTowerBuilt: (tower) => ctx.onTowerBuilt(tower, events, kills),
          onAddPower: (powerId) => ctx.onAddPower(powerId),
        });
      }

      // If overload activated on a spell with its own charge spend (e.g. convertCharge),
      // drain any leftover charge so post-cast +1 cannot immediately re-arm overload.
      if (overloadTriggered && hasOwnChargeSpend && state.charge > 0) {
        const remaining = state.charge;
        state.charge = 0;
        emitResourceChanged(events, 'charge', 0, -remaining);
        notifyChargeSpent(state, modifiers, events, remaining);
        state.overloadedReady = false;
      }

      // Post-resolution charge gain & global Spell-Tower Resonance Pulse
      if (isSpell) {
        triggerSpellTowerPulse(state, config, spellPos, events);
        const beforeCharge = state.charge;
        state.charge = Math.min(state.maxCharge, state.charge + 1);
        recordMaxCharge(state.stats, state.charge);
        emitResourceChanged(events, 'charge', state.charge, state.charge - beforeCharge);
        if (state.charge >= state.maxCharge && state.maxCharge > 0) {
          state.overloadedReady = true;
        }
        state.lastSpellPlayed = inst;
      }

      if (def.exhaust) {
        state.deck.exhausted.push(inst);
      } else {
        state.deck.discardPile.push(inst);
      }

      if (kills.length > 0) {
        ctx.onKills(kills, events);
      }

      const hookKills: EffectKillRecord[] = [];
      ctx.onCardPlayed(
        def.type,
        events,
        hookKills,
        isSpell ? { pos: spellPos, overloadVolley: overloadTriggered } : undefined,
      );
      if (hookKills.length > 0) {
        ctx.onKills(hookKills, events);
      }

      return { ok: true, events };
    }

    case 'useConsumable': {
      const check = validateConsumableUse(cmd.slot, cmd.target, state, map, config);
      if (check.error !== null) {
        return { ok: false, error: check.error };
      }

      const events: SimEvent[] = [];
      const kills: EffectKillRecord[] = [];
      const def = check.def;
      state.consumables[cmd.slot] = null;

      events.push({
        type: 'consumableUsed',
        id: def.id,
        slot: cmd.slot,
      });

      executeCardEffects(def.effects, {
        config,
        state,
        map,
        modifiers,
        rng,
        allocUid,
        target: cmd.target,
        spellCharge: state.charge,
        events,
        kills,
        onTowerBuilt: (tower) => ctx.onTowerBuilt(tower, events, kills),
        onAddPower: (powerId) => ctx.onAddPower(powerId),
      });

      if (kills.length > 0) {
        ctx.onKills(kills, events);
      }

      return { ok: true, events };
    }

    case 'upgradeTower': {
      if (state.phase !== 'build' && state.phase !== 'wave') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      const tower = state.towers.find((t) => t.uid === cmd.uid);
      if (!tower) {
        return { ok: false, error: 'TOWER_NOT_FOUND' };
      }
      if (tower.level >= 3) {
        return { ok: false, error: 'MAX_LEVEL' };
      }
      const stats = computeTowerStats(tower, state.towers, config, modifiers, {
        freeUpgrades: state.freeUpgrades,
        upgradeCostBattleMul: state.upgradeCostBattleMul,
        specialTile: map.getSpecialTile(tower.tile),
      });
      const cost = stats.upgradeCost ?? 0;
      if (state.supplies < cost) {
        return { ok: false, error: 'NOT_ENOUGH_SUPPLIES' };
      }

      const events: SimEvent[] = [];
      if (state.freeUpgrades > 0) {
        state.freeUpgrades -= 1;
      } else {
        state.supplies -= cost;
        tower.suppliesInvested += cost;
        emitResourceChanged(events, 'supplies', state.supplies, -cost);
      }
      applyTowerLevelUpgrade(tower, (tower.level + 1) as 2 | 3, {
        state,
        map,
        config,
        modifiers,
        events,
        ...(cmd.branch ? { branch: cmd.branch } : {}),
      });
      return { ok: true, events };
    }

    case 'sellTower': {
      if (state.phase !== 'build' && state.phase !== 'wave') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      const idx = state.towers.findIndex((t) => t.uid === cmd.uid);
      if (idx < 0) {
        return { ok: false, error: 'TOWER_NOT_FOUND' };
      }
      const tower = state.towers.splice(idx, 1)[0]!;
      const refund = Math.floor(tower.suppliesInvested * modifiers.sellRefundRate);
      const events: SimEvent[] = [];

      if (refund > 0) {
        state.supplies += refund;
        recordSuppliesGain(state.stats, refund, state.supplies);
        emitResourceChanged(events, 'supplies', state.supplies, refund);
      }

      const beforeEnergy = state.energy;
      state.energy = Math.min(state.energyCap, state.energy + config.balance.battle.sellEnergyRefund);
      emitResourceChanged(events, 'energy', state.energy, state.energy - beforeEnergy);

      events.push({ type: 'towerSold', uid: tower.uid, refund });
      recomputeLightGrid(state, map, config);
      return { ok: true, events };
    }

    case 'aimBeam': {
      if (state.phase !== 'build' && state.phase !== 'wave') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      const targetAngle = normalizeDeg10(cmd.targetAngleDeg10);
      state.light.beamTargetDeg10 = targetAngle;
      const events: SimEvent[] = [];
      if (state.phase === 'build') {
        state.light.beamAngleDeg10 = targetAngle;
        recomputeLightGrid(state, map, config);
        events.push({
          type: 'lightChanged',
          beamAngleDeg10: state.light.beamAngleDeg10,
          fogTideLevel: state.light.fogTideLevel,
        });
      }
      return { ok: true, events };
    }

    case 'setTowerTargetMode': {
      if (state.phase !== 'build' && state.phase !== 'wave') {
        return { ok: false, error: 'WRONG_PHASE' };
      }
      const tower = state.towers.find((t) => t.uid === cmd.uid);
      if (!tower) {
        return { ok: false, error: 'TOWER_NOT_FOUND' };
      }
      tower.targetMode = cmd.mode;
      return { ok: true, events: [] };
    }
  }
}
