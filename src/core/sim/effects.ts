import type { GameConfig } from '../config/loadConfig';
import { dist, tileCenter } from '../math';
import type { Rng } from '../rng';
import type {
  BattleModifiers,
  BattleState,
  CardEffect,
  CardInstance,
  CardTarget,
  EnemyDef,
  EnemyState,
  PowerId,
  SimEvent,
  StatusApply,
  StatusKind,
  TowerState,
  Vec2,
} from '../types';
import type { BattleMap } from './battleMap';
import { applyDamage } from './damage';
import { drawByType, drawCards, returnFromDiscard, returnLastSpell } from './deck';
import { isEnemyTargetable } from './enemies';
import { tryBreakChargeRam, tryInterruptChanneling } from './enemyAbilities';
import { emitResourceChanged } from './events';
import {
  addTransientLight,
  BEAM_DAMAGE_MUL,
  FOG_DAMAGE_REDUCTION,
  getPosLight,
  igniteBrazierIfPresent,
  recomputeLightGrid,
} from './light';
import { recordMaxCharge, recordMaxHex, recordMaxHit, recordSuppliesGain } from './stats';
import { applyBurnWithOverflow, applyRoot, applyStatus } from './statuses';
import { createStructure, healBarricades, invulnBarricades, rechargeTraps } from './structures';
import {
  type ReactionContext,
  triggerCombustExplosion,
  triggerShockArc,
  triggerThermalShockSplash,
} from './reactions';
import { applyTowerLevelUpgrade, createTower } from './towers';

export interface EffectKillRecord {
  enemy: EnemyState;
  enemyDef: EnemyDef;
  supplies: number;
}

export interface EffectContext {
  config: GameConfig;
  state: BattleState;
  map: BattleMap;
  modifiers: BattleModifiers;
  rng: Rng;
  allocUid: () => number;
  cardInst?: CardInstance;
  target?: CardTarget;
  spellCharge: number;
  spellDamageMul?: number;
  events: SimEvent[];
  kills: EffectKillRecord[];
  onTowerBuilt?: (tower: TowerState) => void;
  onAddPower?: (powerId: PowerId) => void;
}

function hasStatus(enemy: EnemyState, status: StatusKind): boolean {
  switch (status) {
    case 'chill':
      return enemy.chill !== null;
    case 'burn':
      return enemy.burn !== null && enemy.burn.stacks > 0;
    case 'shock':
      return enemy.shockTicks > 0;
    case 'hex':
      return enemy.hex !== null && enemy.hex.stacks > 0;
    case 'root':
      return enemy.rootTicks > 0;
  }
}

function getTempKillSupplies(state: BattleState): number {
  let sum = 0;
  for (const t of state.temps) {
    if (t.stat === 'killSupplies') sum += t.value;
  }
  return sum;
}

function resolveEffectPoint(ctx: EffectContext): Vec2 | null {
  if (ctx.target?.kind === 'point') {
    return { x: ctx.target.x, y: ctx.target.y };
  }
  // Fallback for hook-triggered effects: highest-progress targetable enemy (SPEC §3.4)
  let best: EnemyState | null = null;
  for (const e of ctx.state.enemies) {
    if (!isEnemyTargetable(e)) continue;
    if (
      best === null ||
      e.progress > best.progress ||
      (e.progress === best.progress && e.uid < best.uid)
    ) {
      best = e;
    }
  }
  return best ? { x: best.pos.x, y: best.pos.y } : null;
}

function resolveEffectTower(ctx: EffectContext): TowerState | null {
  if (ctx.target?.kind === 'tower') {
    const uid = ctx.target.uid;
    return ctx.state.towers.find((t) => t.uid === uid) ?? null;
  }
  // Fallback for hook-triggered effects: highest cumulative damage non-aura tower (SPEC §3.4)
  let best: TowerState | null = null;
  for (const t of ctx.state.towers) {
    const def = ctx.config.towers.get(t.defId);
    if (!def || def.attack === 'aura') continue;
    if (
      best === null ||
      t.stats.damage > best.stats.damage ||
      (t.stats.damage === best.stats.damage && t.uid < best.uid)
    ) {
      best = t;
    }
  }
  return best;
}

function makeReactionCtx(ctx: EffectContext): ReactionContext {
  return {
    config: ctx.config,
    state: ctx.state,
    enemies: ctx.state.enemies,
    towers: ctx.state.towers,
    modifiers: ctx.modifiers,
    coreHp: ctx.state.coreHp,
    maxCoreHp: ctx.state.maxCoreHp,
    events: ctx.events,
    kills: ctx.kills,
    tempKillSupplies: getTempKillSupplies(ctx.state),
    grantSuppliesDirectly: true,
  };
}

const MAX_RESONANCE_COIL_PROCS_PER_WAVE = 3;

export function notifyChargeSpent(
  state: BattleState,
  modifiers: BattleModifiers,
  events: SimEvent[],
  spent: number,
): void {
  if (spent <= 0 || modifiers.resonanceCoilThreshold <= 0) return;
  const threshold = modifiers.resonanceCoilThreshold;
  let acc = (state.resonanceChargeSpent ?? 0) + spent;
  let procs = state.resonanceCoilProcsThisWave ?? 0;
  while (acc >= threshold && procs < MAX_RESONANCE_COIL_PROCS_PER_WAVE) {
    acc -= threshold;
    procs += 1;
    if (modifiers.resonanceCoilEnergyGain > 0) {
      const before = state.energy;
      state.energy = Math.min(state.energyCap, state.energy + modifiers.resonanceCoilEnergyGain);
      emitResourceChanged(events, 'energy', state.energy, state.energy - before);
    }
    if (modifiers.resonanceCoilGrantCard && state.deck.hand.length < modifiers.maxHand) {
      state.deck.hand.push(modifiers.resonanceCoilGrantCard);
      events.push({ type: 'cardDrawn', card: modifiers.resonanceCoilGrantCard });
    }
    events.push({ type: 'hookTriggered', sourceId: 'relic:resonance_coil' });
  }
  if (procs >= MAX_RESONANCE_COIL_PROCS_PER_WAVE) {
    acc = Math.min(acc, threshold - 1);
  }
  state.resonanceChargeSpent = acc;
  state.resonanceCoilProcsThisWave = procs;
}

function onChargeSpent(ctx: EffectContext, spent: number): void {
  notifyChargeSpent(ctx.state, ctx.modifiers, ctx.events, spent);
}

function dealSpellDamage(
  ctx: EffectContext,
  enemy: EnemyState,
  baseDamage: number,
  element: 'physical' | 'fire' | 'frost' | 'lightning' | 'none',
  applySt?: StatusApply,
): boolean {
  if (!isEnemyTargetable(enemy)) return false;
  const enemyDef = ctx.config.enemies.get(enemy.defId);
  if (!enemyDef) return false;

  const posLight = getPosLight(ctx.state, enemy.pos.x, enemy.pos.y);
  const revealedByHex = enemy.hex !== null && enemy.hex.stacks > 0;
  const litMul = posLight === 2 ? BEAM_DAMAGE_MUL : 1;
  const fogDR = posLight === 0 && !revealedByHex ? FOG_DAMAGE_REDUCTION : 1;
  const wasShocked = enemy.shockTicks > 0;
  const scaledBase = baseDamage * (ctx.spellDamageMul ?? 1);
  const isDarkCrit =
    posLight === 0 &&
    ctx.modifiers.darkCritAdd > 0 &&
    ctx.rng.next() < ctx.modifiers.darkCritAdd;

  const dmg = applyDamage({
    base: scaledBase,
    element,
    source: 'spell',
    target: enemy,
    targetDef: enemyDef,
    balance: ctx.config.balance,
    modifiers: ctx.modifiers,
    coreHp: ctx.state.coreHp,
    maxCoreHp: ctx.state.maxCoreHp,
    charge: ctx.spellCharge,
    isCrit: isDarkCrit,
    critMult: isDarkCrit ? 1.5 : 1,
    litMul,
    fogDR,
  });

  if (element === 'lightning' || element === 'fire') {
    addTransientLight(ctx.state, {
      x: enemy.pos.x,
      y: enemy.pos.y,
      radius: element === 'lightning' ? 2.2 : 1.8,
      level: 2,
      remainingTicks: 50,
    });
  }

  ctx.state.stats.damageBySpell += dmg.total;
  recordMaxHit(ctx.state.stats, dmg.total);

  if (dmg.immune) {
    ctx.events.push({
      type: 'enemyImmune',
      uid: enemy.uid,
      element,
      pos: { x: enemy.pos.x, y: enemy.pos.y },
    });
    return false;
  }

  if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
    const react = dmg.thermalShock
      ? ('thermalShock' as const)
      : dmg.hexCollapse
        ? ('hexCollapse' as const)
        : (ctx.spellDamageMul ?? 1) > 1
          ? ('overload' as const)
          : undefined;
    ctx.events.push({
      type: 'enemyDamaged',
      uid: enemy.uid,
      amount: dmg.total,
      shieldAbsorbed: dmg.shieldAbsorbed,
      element,
      crit: isDarkCrit,
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      source: 'spell',
      ...(react ? { reaction: react } : {}),
    });
  }

  if (dmg.hitShieldBroken) {
    ctx.events.push({
      type: 'comboReaction',
      kind: 'hitShieldBreak',
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      comboChain: 1,
    });
  }

  if (dmg.killed) {
    const supplies =
      enemyDef.supplies + ctx.modifiers.killSupplies + getTempKillSupplies(ctx.state);
    ctx.state.supplies += supplies;
    recordSuppliesGain(ctx.state.stats, supplies, ctx.state.supplies);
    emitResourceChanged(ctx.events, 'supplies', ctx.state.supplies, supplies);
    ctx.kills.push({ enemy, enemyDef, supplies });
    ctx.events.push({
      type: 'enemyKilled',
      uid: enemy.uid,
      defId: enemy.defId,
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      supplies,
    });
  }

  const rCtx = makeReactionCtx(ctx);
  if (dmg.thermalShock) {
    const splashMax = triggerThermalShockSplash(rCtx, enemy, dmg.total, { source: 'spell' });
    recordMaxHit(ctx.state.stats, splashMax);
  }
  if (wasShocked && dmg.total > 0) {
    const arcMax = triggerShockArc(rCtx, enemy, dmg.total, { source: 'spell' });
    recordMaxHit(ctx.state.stats, arcMax);
  }

  if (dmg.killed) return true;

  const triggersCombo = dmg.thermalShock || Boolean(dmg.hexCollapse) || (wasShocked && dmg.total > 0);
  const appliesControl = applySt?.type === 'root' || applySt?.type === 'shock';
  if (baseDamage >= 15 || appliesControl || triggersCombo) {
    tryInterruptChanneling(enemy, ctx.events, enemyDef.role === 'boss');
  }

  if (applySt) {
    if (applySt.type === 'burn') {
      const burnRes = applyBurnWithOverflow(
        enemy,
        applySt.stacks,
        ctx.config.balance,
        ctx.modifiers.burnMaxStacks,
        null,
        ctx.modifiers.unlimitedBurn,
      );
      if (burnRes.applied) {
        ctx.events.push({ type: 'statusApplied', uid: enemy.uid, status: 'burn' });
      }
      if (burnRes.overflowStacks > 0) {
        const cMax = triggerCombustExplosion(rCtx, enemy, burnRes.overflowStacks, {
          source: 'spell',
        });
        recordMaxHit(ctx.state.stats, cMax);
      }
    } else {
      const applied = applyStatus(enemy, applySt, {
        balance: ctx.config.balance,
        isBoss: enemyDef.role === 'boss',
        chillDurationMul: ctx.modifiers.chillDurationMul,
        burnMaxStacksAdd: ctx.modifiers.burnMaxStacks,
        unlimitedBurn: ctx.modifiers.unlimitedBurn,
      });
      if (applied) {
        recordMaxHex(ctx.state.stats, enemy);
        ctx.events.push({
          type: 'statusApplied',
          uid: enemy.uid,
          status: applySt.type,
        });
        if (applySt.type === 'chill' || applySt.type === 'root') {
          tryBreakChargeRam(enemy, ctx.events);
        }
      }
    }
  }
  return false;
}

export function executeCardEffects(
  effects: readonly CardEffect[],
  ctx: EffectContext,
): void {
  for (const eff of effects) {
    executeSingleEffect(eff, ctx);
  }
}

function executeSingleEffect(eff: CardEffect, ctx: EffectContext): void {
  const { state, config, map, modifiers, rng, events } = ctx;

  switch (eff.kind) {
    case 'buildTower': {
      if (ctx.target?.kind !== 'tile') return;
      const uid = ctx.allocUid();
      const tower = createTower(uid, eff.towerId, ctx.target, eff.level ?? 1, 0);
      if (!state.firstTowerBuilt) {
        state.firstTowerBuilt = true;
        for (const boostEff of modifiers.firstTowerBoost) {
          tower.boosts.push({ cardId: 'firstTowerBoost', effect: boostEff });
        }
      }
      state.towers.push(tower);
      igniteBrazierIfPresent(state, map, tower.tile.col, tower.tile.row);
      recomputeLightGrid(state, map, config);
      events.push({
        type: 'towerBuilt',
        uid: tower.uid,
        defId: tower.defId,
        tile: { col: tower.tile.col, row: tower.tile.row },
      });
      ctx.onTowerBuilt?.(tower);
      break;
    }

    case 'buildStructure': {
      if (ctx.target?.kind !== 'pathTile') return;
      const def = config.structures.get(eff.structureId);
      if (!def) return;
      const uid = ctx.allocUid();
      const structure = createStructure(
        uid,
        def,
        ctx.target,
        modifiers,
        config.balance.battle.barricadeAttackIntervalTicks,
      );
      state.structures.push(structure);
      events.push({
        type: 'structurePlaced',
        uid: structure.uid,
        defId: structure.defId,
        tile: { col: structure.tile.col, row: structure.tile.row },
      });
      break;
    }

    case 'areaDamage': {
      const pt = resolveEffectPoint(ctx);
      if (!pt) return;
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        if (dist(pt, enemy.pos) <= eff.radius) {
          dealSpellDamage(ctx, enemy, eff.damage, eff.element, eff.applyStatus);
        }
      }
      break;
    }

    case 'damageAll': {
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        dealSpellDamage(ctx, enemy, eff.damage, eff.element, eff.applyStatus);
      }
      break;
    }

    case 'singleTarget': {
      const pt = resolveEffectPoint(ctx);
      if (!pt) return;
      let best: EnemyState | null = null;
      let bestDist = Infinity;
      for (const e of state.enemies) {
        if (!isEnemyTargetable(e)) continue;
        const d = dist(pt, e.pos);
        if (
          d <= eff.searchRadius &&
          (d < bestDist ||
            (d === bestDist && best !== null && (e.progress > best.progress || (e.progress === best.progress && e.uid < best.uid))))
        ) {
          best = e;
          bestDist = d;
        }
      }
      if (best) {
        dealSpellDamage(ctx, best, eff.damage, eff.element, eff.applyStatus);
      }
      break;
    }

    case 'chainDamage': {
      const pt = resolveEffectPoint(ctx);
      if (!pt) return;
      let primary: EnemyState | null = null;
      let bestDist = Infinity;
      for (const e of state.enemies) {
        if (!isEnemyTargetable(e)) continue;
        const d = dist(pt, e.pos);
        if (d <= eff.searchRadius && (d < bestDist || (d === bestDist && primary !== null && e.uid < primary.uid))) {
          primary = e;
          bestDist = d;
        }
      }
      if (!primary) return;

      const visited = new Set<number>([primary.uid]);
      const chain: EnemyState[] = [primary];
      while (chain.length < eff.chains) {
        const prev = chain[chain.length - 1]!;
        let nextBest: EnemyState | null = null;
        let nextDist = Infinity;
        for (const e of state.enemies) {
          if (visited.has(e.uid) || !isEnemyTargetable(e)) continue;
          const d = dist(prev.pos, e.pos);
          if (d <= eff.searchRadius && (d < nextDist || (d === nextDist && nextBest !== null && e.uid < nextBest.uid))) {
            nextBest = e;
            nextDist = d;
          }
        }
        if (!nextBest) break;
        visited.add(nextBest.uid);
        chain.push(nextBest);
      }

      for (let k = 0; k < chain.length; k++) {
        dealSpellDamage(ctx, chain[k]!, eff.damage * Math.pow(eff.falloff, k), eff.element, eff.applyStatus);
      }
      break;
    }

    case 'randomHits': {
      for (let i = 0; i < eff.hits; i++) {
        const alive = state.enemies.filter((e) => isEnemyTargetable(e));
        if (alive.length === 0) break;
        const picked = rng.pick(alive);
        dealSpellDamage(ctx, picked, eff.damage, eff.element);
      }
      break;
    }

    case 'consumeChargeDamage': {
      const consumed = state.charge;
      if (consumed <= 0) return;
      state.charge = 0;
      emitResourceChanged(events, 'charge', 0, -consumed);
      onChargeSpent(ctx, consumed);

      const candidates = state.enemies.filter((e) => isEnemyTargetable(e));
      if (candidates.length === 0) return;
      candidates.sort(
        (a, b) => b.hp + b.shield - (a.hp + a.shield) || b.progress - a.progress || a.uid - b.uid,
      );
      const primary = candidates[0]!;
      const visited = new Set<number>([primary.uid]);
      const chain: EnemyState[] = [primary];
      const searchR = 1.5;
      const falloff = 0.8;

      while (chain.length < eff.chains) {
        const prev = chain[chain.length - 1]!;
        let nextBest: EnemyState | null = null;
        let nextDist = Infinity;
        for (const e of state.enemies) {
          if (visited.has(e.uid) || !isEnemyTargetable(e)) continue;
          const d = dist(prev.pos, e.pos);
          if (d <= searchR && (d < nextDist || (d === nextDist && nextBest !== null && e.uid < nextBest.uid))) {
            nextBest = e;
            nextDist = d;
          }
        }
        if (!nextBest) break;
        visited.add(nextBest.uid);
        chain.push(nextBest);
      }

      const totalBase = consumed * eff.perCharge;
      for (let k = 0; k < chain.length; k++) {
        dealSpellDamage(ctx, chain[k]!, totalBase * Math.pow(falloff, k), eff.element);
      }
      break;
    }

    case 'chargeScaledDamageAll': {
      const base = ctx.spellCharge * eff.perCharge;
      if (base <= 0) return;
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        dealSpellDamage(ctx, enemy, base, eff.element);
      }
      break;
    }

    case 'damageStatused': {
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        if (hasStatus(enemy, eff.status)) {
          dealSpellDamage(ctx, enemy, eff.damage, eff.element);
        }
      }
      break;
    }

    case 'detonateHex': {
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        const stacks = enemy.hex?.stacks ?? 0;
        if (stacks <= 0) continue;
        const killed = dealSpellDamage(ctx, enemy, stacks * eff.perStack, 'none');
        if (!killed) {
          enemy.hex = null;
        }
      }
      break;
    }

    case 'combustAll': {
      const rCtx = makeReactionCtx(ctx);
      const targets = state.enemies.filter(
        (e) => isEnemyTargetable(e) && e.burn !== null && e.burn.stacks > 0,
      );
      for (const enemy of targets) {
        if (!enemy.alive || !enemy.burn) continue;
        const stacks = enemy.burn.stacks;
        const cMax = triggerCombustExplosion(rCtx, enemy, 1, {
          source: 'spell',
          bonusDamage: stacks * eff.bonusPerStack,
          radiusOverride: eff.radius,
          chainDepth: 0,
        });
        recordMaxHit(state.stats, cMax);
        if (enemy.alive && enemy.burn) {
          enemy.burn.stacks = Math.max(1, Math.floor(stacks * eff.retainRatio));
        }
      }
      break;
    }

    case 'shatterFrozen': {
      let totalRefundE = 0;
      let totalDraw = 0;
      const targets = state.enemies.filter(
        (e) => isEnemyTargetable(e) && (e.chill !== null || e.rootTicks > 0),
      );
      for (const enemy of targets) {
        if (!enemy.alive) continue;
        // Chilled enemies already get 50% shield/armor shred from fire thermalShock in applyDamage;
        // only apply pre-damage shredPct to non-chilled rooted targets to avoid 75% double-shred.
        if (enemy.chill === null) {
          if (enemy.shield > 0) {
            enemy.shield = Math.floor(enemy.shield * (1 - eff.shredPct));
          }
          if (enemy.armor > 0) {
            enemy.armor = Math.floor(enemy.armor * (1 - eff.shredPct));
          }
        }
        const killed = dealSpellDamage(ctx, enemy, eff.damage, 'fire');
        if (killed) {
          totalRefundE += eff.refundEnergyOnKill;
          totalDraw += eff.drawOnKill;
        }
      }
      const cappedRefundE = Math.min(3, totalRefundE);
      if (cappedRefundE > 0) {
        const before = state.energy;
        state.energy = Math.min(state.energyCap, state.energy + cappedRefundE);
        emitResourceChanged(events, 'energy', state.energy, state.energy - before);
      }
      if (totalDraw > 0) {
        drawCards(state, Math.min(3, totalDraw), config, modifiers, rng, events);
      }
      break;
    }

    case 'detonateAllTraps': {
      const rCtx = makeReactionCtx(ctx);
      for (const st of state.structures) {
        const sDef = config.structures.get(st.defId);
        if (!sDef || sDef.kind !== 'trap' || !sDef.trigger) continue;
        const active = sDef.persistent ? st.remainingTicks > 0 : st.charges > 0;
        if (!active) continue;
        const pos = tileCenter(st.tile);
        events.push({
          type: 'comboReaction',
          kind: 'trapChain',
          pos,
          radius: eff.radius,
          amount: Math.round(sDef.trigger.damage * eff.damageMul),
        });
        for (const enemy of state.enemies) {
          if (!isEnemyTargetable(enemy) || enemy.flying) continue;
          if (dist(pos, enemy.pos) > eff.radius) continue;
          const eDef = config.enemies.get(enemy.defId);
          if (!eDef) continue;
          const posLight = getPosLight(state, enemy.pos.x, enemy.pos.y);
          const litMul = posLight === 2 ? Math.max(BEAM_DAMAGE_MUL, modifiers.beamDamageMul) : 1;
          const cwChance = modifiers.clockworkTrapCritChance;
          const darkChance = posLight === 0 ? modifiers.darkCritAdd : 0;
          const totalCritChance = cwChance + darkChance;
          let isCrit = false;
          let critMult = 1;
          if (totalCritChance > 0) {
            const roll = rng.next();
            if (roll < cwChance) {
              isCrit = true;
              critMult = modifiers.clockworkTrapCritMult;
            } else if (roll < totalCritChance) {
              isCrit = true;
              critMult = 1.5;
            }
          }
          const base = Math.max(8, Math.round(sDef.trigger.damage * eff.damageMul));
          const dmg = applyDamage({
            base,
            element: sDef.trigger.element,
            source: 'structure',
            target: enemy,
            targetDef: eDef,
            balance: config.balance,
            modifiers,
            coreHp: state.coreHp,
            maxCoreHp: state.maxCoreHp,
            litMul,
            isCrit,
            critMult,
          });
          state.stats.damageByStructure += dmg.total;
          recordMaxHit(state.stats, dmg.total);
          if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
            events.push({
              type: 'enemyDamaged',
              uid: enemy.uid,
              amount: dmg.total,
              shieldAbsorbed: dmg.shieldAbsorbed,
              element: sDef.trigger.element,
              crit: isCrit,
              pos: { x: enemy.pos.x, y: enemy.pos.y },
              source: 'structure',
              reaction: dmg.thermalShock ? 'thermalShock' : 'trapChain',
            });
          }
          if (dmg.hitShieldBroken) {
            ctx.events.push({
              type: 'comboReaction',
              kind: 'hitShieldBreak',
              pos: { x: enemy.pos.x, y: enemy.pos.y },
              comboChain: 1,
            });
          }

          if (dmg.killed) {
            const supplies = eDef.supplies + modifiers.killSupplies + getTempKillSupplies(state);
            state.supplies += supplies;
            recordSuppliesGain(state.stats, supplies, state.supplies);
            emitResourceChanged(events, 'supplies', state.supplies, supplies);
            ctx.kills.push({ enemy, enemyDef: eDef, supplies });
            events.push({
              type: 'enemyKilled',
              uid: enemy.uid,
              defId: enemy.defId,
              pos: { x: enemy.pos.x, y: enemy.pos.y },
              supplies,
            });
          }

          if (dmg.thermalShock) {
            const tsMax = triggerThermalShockSplash(rCtx, enemy, dmg.total, {
              source: 'structure',
            });
            recordMaxHit(state.stats, tsMax);
          }

          if (!dmg.killed && !dmg.immune) {
            for (const stApp of sDef.trigger.applyStatus) {
              if (stApp.type === 'burn') {
                const burnRes = applyBurnWithOverflow(
                  enemy,
                  stApp.stacks,
                  config.balance,
                  modifiers.burnMaxStacks,
                  null,
                  modifiers.unlimitedBurn,
                );
                if (burnRes.applied) {
                  events.push({ type: 'statusApplied', uid: enemy.uid, status: 'burn' });
                }
                if (burnRes.overflowStacks > 0) {
                  const cMax = triggerCombustExplosion(rCtx, enemy, burnRes.overflowStacks, {
                    source: 'structure',
                  });
                  recordMaxHit(state.stats, cMax);
                }
              } else if (
                applyStatus(enemy, stApp, {
                  balance: config.balance,
                  isBoss: eDef.role === 'boss',
                  chillDurationMul: modifiers.chillDurationMul,
                  burnMaxStacksAdd: modifiers.burnMaxStacks,
                  unlimitedBurn: modifiers.unlimitedBurn,
                })
              ) {
                recordMaxHex(state.stats, enemy);
                events.push({ type: 'statusApplied', uid: enemy.uid, status: stApp.type });
              }
            }
            if (eff.rootTicks > 0) {
              if (
                applyRoot(
                  enemy,
                  eff.rootTicks,
                  eDef.role === 'boss',
                  config.balance.status.root.bossDurationMul,
                )
              ) {
                events.push({ type: 'statusApplied', uid: enemy.uid, status: 'root' });
              }
            }
            tryBreakChargeRam(enemy, events);
            tryInterruptChanneling(enemy, events, eDef.role === 'boss');
          }
        }
      }
      break;
    }

    case 'shieldBash': {
      const pt = resolveEffectPoint(ctx);
      if (!pt) return;
      const base = state.shield * eff.mul;
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        if (dist(pt, enemy.pos) <= eff.radius) {
          dealSpellDamage(ctx, enemy, base, 'physical');
        }
      }
      break;
    }

    case 'applyStatusAll': {
      const rCtx = makeReactionCtx(ctx);
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        const def = config.enemies.get(enemy.defId);
        if (!def) continue;
        if (eff.status.type === 'burn') {
          const burnRes = applyBurnWithOverflow(
            enemy,
            eff.status.stacks,
            config.balance,
            modifiers.burnMaxStacks,
            null,
            modifiers.unlimitedBurn,
          );
          if (burnRes.applied) {
            events.push({ type: 'statusApplied', uid: enemy.uid, status: 'burn' });
          }
          if (burnRes.overflowStacks > 0) {
            const cMax = triggerCombustExplosion(rCtx, enemy, burnRes.overflowStacks, {
              source: 'spell',
            });
            recordMaxHit(state.stats, cMax);
          }
          continue;
        }
        const applied = applyStatus(enemy, eff.status, {
          balance: config.balance,
          isBoss: def.role === 'boss',
          chillDurationMul: modifiers.chillDurationMul,
          burnMaxStacksAdd: modifiers.burnMaxStacks,
          unlimitedBurn: modifiers.unlimitedBurn,
        });
        if (applied) {
          recordMaxHex(state.stats, enemy);
          events.push({ type: 'statusApplied', uid: enemy.uid, status: eff.status.type });
          if (eff.status.type === 'chill' || eff.status.type === 'root') {
            tryBreakChargeRam(enemy, events);
          }
          if (eff.status.type === 'root' || eff.status.type === 'shock') {
            tryInterruptChanneling(enemy, events, def.role === 'boss');
          }
        }
      }
      break;
    }

    case 'areaStatus': {
      const pt = resolveEffectPoint(ctx);
      if (!pt) return;
      const rCtx = makeReactionCtx(ctx);
      for (const enemy of state.enemies) {
        if (!isEnemyTargetable(enemy)) continue;
        if (dist(pt, enemy.pos) > eff.radius) continue;
        const def = config.enemies.get(enemy.defId);
        if (!def) continue;
        if (eff.status.type === 'burn') {
          const burnRes = applyBurnWithOverflow(
            enemy,
            eff.status.stacks,
            config.balance,
            modifiers.burnMaxStacks,
            null,
            modifiers.unlimitedBurn,
          );
          if (burnRes.applied) {
            events.push({ type: 'statusApplied', uid: enemy.uid, status: 'burn' });
          }
          if (burnRes.overflowStacks > 0) {
            const cMax = triggerCombustExplosion(rCtx, enemy, burnRes.overflowStacks, {
              source: 'spell',
            });
            recordMaxHit(state.stats, cMax);
          }
          continue;
        }
        const applied = applyStatus(enemy, eff.status, {
          balance: config.balance,
          isBoss: def.role === 'boss',
          chillDurationMul: modifiers.chillDurationMul,
          burnMaxStacksAdd: modifiers.burnMaxStacks,
          unlimitedBurn: modifiers.unlimitedBurn,
        });
        if (applied) {
          recordMaxHex(state.stats, enemy);
          events.push({ type: 'statusApplied', uid: enemy.uid, status: eff.status.type });
          if (eff.status.type === 'chill' || eff.status.type === 'root') {
            tryBreakChargeRam(enemy, events);
          }
          if (eff.status.type === 'root' || eff.status.type === 'shock') {
            tryInterruptChanneling(enemy, events, def.role === 'boss');
          }
        }
      }
      break;
    }

    case 'spreadHex': {
      const pt = resolveEffectPoint(ctx);
      if (!pt) return;
      const inRadius = state.enemies.filter(
        (e) => isEnemyTargetable(e) && dist(pt, e.pos) <= eff.radius,
      );
      let maxStacks = 0;
      for (const e of inRadius) {
        const s = e.hex?.stacks ?? 0;
        if (s > maxStacks) maxStacks = s;
      }
      if (maxStacks <= 0) return;
      const cap = config.balance.status.hex.maxStacks;
      const decayTicks = config.balance.status.hex.decayTicks;
      const targetStacks = Math.min(cap, maxStacks);
      for (const e of inRadius) {
        if (e.statusImmune.includes('hex')) continue;
        const prev = e.hex?.stacks ?? 0;
        e.hex = { stacks: targetStacks, decayIn: decayTicks };
        recordMaxHex(state.stats, e);
        if (targetStacks > prev) {
          events.push({ type: 'statusApplied', uid: e.uid, status: 'hex' });
        }
      }
      break;
    }

    case 'pushBack': {
      const pt = eff.radius === 0 ? null : resolveEffectPoint(ctx);
      if (eff.radius > 0 && !pt) return;
      for (const e of state.enemies) {
        if (!isEnemyTargetable(e)) continue;
        if (pt !== null && dist(pt, e.pos) > eff.radius) continue;
        const def = config.enemies.get(e.defId);
        const mul = def?.role === 'boss' ? eff.bossMul : 1;
        e.progress = Math.max(0, e.progress - eff.distance * mul);
        e.blockedBy = null;
        e.pos = e.flying
          ? map.flightPositionAt(e.pathIndex, e.progress)
          : map.positionAt(e.pathIndex, e.progress);
        tryInterruptChanneling(e, events, def?.role === 'boss');
        tryBreakChargeRam(e, events);
      }
      break;
    }

    case 'gainEnergy': {
      const before = state.energy;
      state.energy = Math.min(state.energyCap, Math.max(0, state.energy + eff.amount));
      emitResourceChanged(events, 'energy', state.energy, state.energy - before);
      break;
    }

    case 'gainSupplies': {
      state.supplies += eff.amount;
      recordSuppliesGain(state.stats, eff.amount, state.supplies);
      emitResourceChanged(events, 'supplies', state.supplies, eff.amount);
      break;
    }

    case 'gainSuppliesPct': {
      const gained = Math.min(eff.max, Math.floor(state.supplies * eff.pct));
      state.supplies += gained;
      recordSuppliesGain(state.stats, gained, state.supplies);
      emitResourceChanged(events, 'supplies', state.supplies, gained);
      break;
    }

    case 'suppliesFromHex': {
      let totalHex = 0;
      for (const e of state.enemies) {
        if (e.alive && e.hex) totalHex += e.hex.stacks;
      }
      const gained = totalHex * eff.perStack;
      state.supplies += gained;
      recordSuppliesGain(state.stats, gained, state.supplies);
      emitResourceChanged(events, 'supplies', state.supplies, gained);
      break;
    }

    case 'gainCharge': {
      const before = state.charge;
      state.charge = Math.min(state.maxCharge, Math.max(0, state.charge + eff.amount));
      recordMaxCharge(state.stats, state.charge);
      emitResourceChanged(events, 'charge', state.charge, state.charge - before);
      if (state.charge >= state.maxCharge && state.maxCharge > 0) {
        state.overloadedReady = true;
      }
      break;
    }

    case 'convertCharge': {
      if (state.charge < eff.chargeCost) return;
      state.charge -= eff.chargeCost;
      emitResourceChanged(events, 'charge', state.charge, -eff.chargeCost);
      onChargeSpent(ctx, eff.chargeCost);
      const beforeE = state.energy;
      state.energy = Math.min(state.energyCap, state.energy + eff.energyGain);
      emitResourceChanged(events, 'energy', state.energy, state.energy - beforeE);
      break;
    }

    case 'drawCards': {
      drawCards(state, eff.count, config, modifiers, rng, events);
      break;
    }

    case 'drawByType': {
      drawByType(state, eff.cardType, eff.count, config, modifiers, rng, events);
      break;
    }

    case 'returnFromDiscard': {
      returnFromDiscard(state, eff.count, config, modifiers, rng, events);
      break;
    }

    case 'returnLastSpell': {
      returnLastSpell(state, config, modifiers, events);
      break;
    }

    case 'healCore': {
      const before = state.coreHp;
      state.coreHp = Math.min(state.maxCoreHp, state.coreHp + eff.amount);
      const healed = state.coreHp - before;
      if (healed > 0) {
        events.push({ type: 'coreHealed', hp: state.coreHp, amount: healed });
      }
      break;
    }

    case 'shieldCore': {
      state.shield += eff.amount;
      emitResourceChanged(events, 'shield', state.shield, eff.amount);
      break;
    }

    case 'nextSpellRepeat': {
      state.pendingSpellRepeats += eff.count;
      break;
    }

    case 'nextCardCostReduce': {
      state.costReductions.push({
        cardType: eff.cardType,
        amount: eff.amount,
        count: eff.count,
      });
      break;
    }

    case 'freeUpgrades': {
      state.freeUpgrades += eff.count;
      break;
    }

    case 'upgradeCostBattleMul': {
      state.upgradeCostBattleMul = Math.max(eff.floor, state.upgradeCostBattleMul * eff.mul);
      break;
    }

    case 'upgradeTower': {
      const tower = resolveEffectTower(ctx);
      if (!tower || tower.level >= 3) return;
      applyTowerLevelUpgrade(tower, (tower.level + 1) as 2 | 3, {
        state,
        map,
        config,
        modifiers,
        events,
      });
      break;
    }

    case 'setTowerLevel': {
      const tower = resolveEffectTower(ctx);
      if (!tower || tower.level >= 3) return;
      tower.boosts.push({ cardId: ctx.cardInst ?? 'master_upgrade', effect: eff });
      applyTowerLevelUpgrade(tower, 3, {
        state,
        map,
        config,
        modifiers,
        events,
      });
      break;
    }

    case 'towerDamageMul':
    case 'towerRangeAdd':
    case 'towerCooldownMul':
    case 'towerOnHitStatus':
    case 'towerMultishot':
    case 'towerChargeScaling':
    case 'towerKillSupplies':
    case 'towerFortify':
    case 'towerNetwork':
    case 'towerLitBoost':
    case 'towerDarkSight':
    case 'towerArmorPierce': {
      const tower = resolveEffectTower(ctx);
      if (!tower) return;
      const cardId = ctx.cardInst ?? eff.kind;
      tower.boosts.push({ cardId, effect: eff });
      if (
        (eff.kind === 'towerLitBoost' && eff.lightRadiusAdd > 0) ||
        (eff.kind === 'towerRangeAdd' && eff.add > 0)
      ) {
        recomputeLightGrid(state, map, config);
      }
      events.push({ type: 'towerBoosted', uid: tower.uid, cardId });
      break;
    }

    case 'trapRecharge': {
      rechargeTraps(state.structures, config, eff.amount, state);
      break;
    }

    case 'barricadeHeal': {
      healBarricades(state.structures, eff.amount);
      break;
    }

    case 'barricadeInvuln': {
      invulnBarricades(state.structures, eff.durationTicks);
      break;
    }

    case 'tempBuff': {
      state.temps.push({
        stat: eff.stat,
        value: eff.value,
        ticks: eff.durationTicks,
        ...(eff.element !== undefined ? { element: eff.element } : {}),
      });
      break;
    }

    case 'timedStrike': {
      state.strikes.push({
        everyTicks: eff.everyTicks,
        in: eff.everyTicks,
        ticks: eff.durationTicks,
        damage: eff.damage,
        element: eff.element,
      });
      break;
    }

    case 'battlePower': {
      ctx.onAddPower?.(eff.powerId);
      break;
    }

    case 'illuminateArea': {
      const pt =
        ctx.target?.kind === 'point'
          ? { x: ctx.target.x, y: ctx.target.y }
          : ctx.target?.kind === 'tile' || ctx.target?.kind === 'pathTile'
            ? { x: ctx.target.col + 0.5, y: ctx.target.row + 0.5 }
            : { x: map.core.col + 0.5, y: map.core.row + 0.5 };
      addTransientLight(state, {
        x: pt.x,
        y: pt.y,
        radius: eff.radius,
        level: eff.level,
        remainingTicks: eff.durationTicks,
      });
      igniteBrazierIfPresent(state, map, Math.floor(pt.x), Math.floor(pt.y));
      recomputeLightGrid(state, map, config);
      break;
    }

    case 'focusBeam': {
      state.beamFocusTicks = Math.max(state.beamFocusTicks ?? 0, eff.durationTicks);
      state.beamFocusDamageMul = Math.max(state.beamFocusDamageMul ?? 1.25, eff.damageMul);
      break;
    }

    case 'sweepBeam': {
      // Full-map illumination pulse + sweep damage ignoring fog DR
      addTransientLight(state, {
        x: 10,
        y: 6,
        radius: 16,
        level: 2,
        remainingTicks: 40,
      });
      recomputeLightGrid(state, map, config);
      if (eff.damage > 0) {
        const targets = state.enemies.filter((e) => isEnemyTargetable(e));
        for (const e of targets) {
          dealSpellDamage(ctx, e, eff.damage, eff.element);
        }
      }
      break;
    }

    case 'conditional': {
      if (state.maxCoreHp > 0 && state.coreHp / state.maxCoreHp < eff.coreHpBelowPct) {
        executeCardEffects(eff.then, ctx);
      }
      break;
    }
  }
}
