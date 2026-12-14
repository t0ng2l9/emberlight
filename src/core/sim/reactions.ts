import type { GameConfig } from '../config/loadConfig';
import { dist, tileCenter } from '../math';
import type {
  BattleModifiers,
  BattleState,
  EnemyDef,
  EnemyState,
  SimEvent,
  TowerState,
  Vec2,
} from '../types';
import { applyDamage } from './damage';
import { isEnemyTargetable } from './enemies';
import { tryInterruptChanneling } from './enemyAbilities';
import { emitResourceChanged } from './events';
import { getPosLight, getTileLight } from './light';
import { recordSuppliesGain } from './stats';
import { applyBurnWithOverflow, applyChill, applyHex } from './statuses';
import { getTowerKillSuppliesBonus, recordTowerKillCredit } from './towers';

export interface ReactionKillRecord {
  enemy: EnemyState;
  enemyDef: EnemyDef;
  supplies: number;
  killerTowerUid?: number | null;
}

export interface ReactionContext {
  config: GameConfig;
  state?: BattleState;
  enemies: EnemyState[];
  towers: TowerState[];
  modifiers: BattleModifiers;
  coreHp: number;
  maxCoreHp: number;
  events: SimEvent[];
  kills: ReactionKillRecord[];
  tempKillSupplies?: number;
  grantSuppliesDirectly?: boolean;
}

function recordReactionDamage(
  ctx: ReactionContext,
  source: 'tower' | 'spell' | 'structure' | 'burn',
  sourceTowerUid: number | null | undefined,
  amount: number,
): void {
  if (amount <= 0) return;
  if ((source === 'tower' || source === 'burn') && sourceTowerUid != null) {
    const tw = ctx.towers.find((t) => t.uid === sourceTowerUid);
    if (tw) {
      tw.stats.damage += amount;
    }
  } else if (source === 'spell') {
    if (ctx.state) {
      ctx.state.stats.damageBySpell += amount;
    }
  } else if (source === 'structure') {
    if (ctx.state) {
      ctx.state.stats.damageByStructure += amount;
    }
  }
}

function recordReactionKill(
  ctx: ReactionContext,
  enemy: EnemyState,
  enemyDef: EnemyDef,
  killerTowerUid?: number | null,
): void {
  let auraGoldPerKill = 0;
  let towerKillSupplies = 0;
  if (killerTowerUid != null) {
    const credit = getTowerKillSuppliesBonus(
      killerTowerUid,
      ctx.towers,
      ctx.config,
      ctx.modifiers,
      ctx.state?.temps ?? [],
    );
    auraGoldPerKill = credit.auraGoldPerKill;
    towerKillSupplies = credit.towerKillSupplies;
    if (credit.tower) {
      const tDef = ctx.config.towers.get(credit.tower.defId);
      if (tDef) {
        recordTowerKillCredit(credit.tower, tDef);
      }
      if (ctx.state) {
        let boostShieldOnKill = 0;
        for (const b of credit.tower.boosts) {
          if (b.effect.kind === 'towerArmorPierce') {
            boostShieldOnKill += b.effect.shieldOnKill;
          }
        }
        if (boostShieldOnKill > 0) {
          ctx.state.shield += boostShieldOnKill;
          emitResourceChanged(ctx.events, 'shield', ctx.state.shield, boostShieldOnKill);
        }
      }
    }
  }

  const supplies =
    enemyDef.supplies +
    ctx.modifiers.killSupplies +
    (ctx.tempKillSupplies ?? 0) +
    auraGoldPerKill +
    towerKillSupplies;
  if (ctx.grantSuppliesDirectly && ctx.state && supplies > 0) {
    ctx.state.supplies += supplies;
    recordSuppliesGain(ctx.state.stats, supplies, ctx.state.supplies);
    emitResourceChanged(ctx.events, 'supplies', ctx.state.supplies, supplies);
  }
  ctx.kills.push({
    enemy,
    enemyDef,
    supplies,
    ...(killerTowerUid !== undefined ? { killerTowerUid } : {}),
  });
  ctx.events.push({
    type: 'enemyKilled',
    uid: enemy.uid,
    defId: enemy.defId,
    pos: { x: enemy.pos.x, y: enemy.pos.y },
    supplies,
  });
}

/**
 * Burn Overflow Combust Engine:
 * When Burn exceeds maxStacks (or is explicitly detonated), triggers an AoE fire blast
 * and spreads 1 stack of Burn to nearby enemies. With `ash_fuse`, hitting already-burning
 * targets chains a secondary combust (bounded by chainDepth <= 2) and yields bonus supplies.
 */
export function triggerCombustExplosion(
  ctx: ReactionContext,
  epicenterEnemy: EnemyState,
  overflowCount = 1,
  opts?: {
    source?: 'tower' | 'spell' | 'structure' | 'burn';
    sourceTowerUid?: number | null;
    bonusDamage?: number;
    radiusOverride?: number;
    chainDepth?: number;
    ashFuseTracker?: { granted: number };
  },
): number {
  const chainDepth = opts?.chainDepth ?? 0;
  if (chainDepth > 2) return 0;

  const ashFuseTracker = opts?.ashFuseTracker ?? { granted: 0 };
  const burnCfg = ctx.config.balance.status.burn;
  const radius = opts?.radiusOverride ?? burnCfg.combustRadius ?? 1.4;
  const baseDmg =
    (burnCfg.combustDamage ?? 18) * Math.min(3, Math.max(1, overflowCount)) +
    (opts?.bonusDamage ?? 0);
  const pos: Vec2 = { x: epicenterEnemy.pos.x, y: epicenterEnemy.pos.y };
  const source = opts?.source ?? 'burn';

  ctx.events.push({
    type: 'comboReaction',
    kind: 'combust',
    pos,
    radius,
    amount: Math.round(baseDmg),
    comboChain: chainDepth + 1,
  });

  const secondaryTargets: EnemyState[] = [];
  let maxHit = 0;

  for (const e of ctx.enemies) {
    if (!isEnemyTargetable(e)) continue;
    if (dist(pos, e.pos) > radius) continue;
    const eDef = ctx.config.enemies.get(e.defId);
    if (!eDef) continue;

    const wasAlreadyBurning = e.burn !== null && e.burn.stacks > 0;
    const isLit = ctx.state ? getPosLight(ctx.state, e.pos.x, e.pos.y) === 2 : false;
    const litMul = isLit ? Math.max(1.25, ctx.modifiers.beamDamageMul) : 1;

    const dmg = applyDamage({
      base: baseDmg,
      element: 'fire',
      source,
      target: e,
      targetDef: eDef,
      balance: ctx.config.balance,
      modifiers: ctx.modifiers,
      coreHp: ctx.coreHp,
      maxCoreHp: ctx.maxCoreHp,
      litMul,
    });
    recordReactionDamage(ctx, source, opts?.sourceTowerUid, dmg.total);
    if (dmg.total > maxHit) maxHit = dmg.total;

    if (dmg.total > 0) {
      ctx.events.push({
        type: 'enemyDamaged',
        uid: e.uid,
        amount: dmg.total,
        shieldAbsorbed: dmg.shieldAbsorbed,
        element: 'fire',
        crit: false,
        pos: { x: e.pos.x, y: e.pos.y },
        source,
        reaction: dmg.thermalShock ? 'thermalShock' : 'combust',
      });
    }

    if (dmg.hitShieldBroken) {
      ctx.events.push({
        type: 'comboReaction',
        kind: 'hitShieldBreak',
        pos: { x: e.pos.x, y: e.pos.y },
        comboChain: 1,
      });
    }

    if (dmg.killed) {
      recordReactionKill(ctx, e, eDef, opts?.sourceTowerUid ?? null);
    } else if (!dmg.immune) {
      tryInterruptChanneling(e, ctx.events, eDef.role === 'boss');
      if (e.uid !== epicenterEnemy.uid) {
        const burnRes = applyBurnWithOverflow(
          e,
          1,
          ctx.config.balance,
          ctx.modifiers.burnMaxStacks,
          opts?.sourceTowerUid ?? null,
          ctx.modifiers.unlimitedBurn,
        );
        if (burnRes.applied) {
          ctx.events.push({ type: 'statusApplied', uid: e.uid, status: 'burn' });
        }
        if (
          chainDepth < 2 &&
          (burnRes.overflowStacks > 0 || (wasAlreadyBurning && ctx.modifiers.ashFuseSupplies > 0))
        ) {
          secondaryTargets.push(e);
        }
      }
    }

    if (
      !dmg.immune &&
      e.uid !== epicenterEnemy.uid &&
      wasAlreadyBurning &&
      ctx.modifiers.ashFuseSupplies > 0 &&
      ctx.state &&
      ashFuseTracker.granted < 3
    ) {
      const grant = Math.min(ctx.modifiers.ashFuseSupplies, 3 - ashFuseTracker.granted);
      if (grant > 0) {
        ashFuseTracker.granted += grant;
        ctx.state.supplies += grant;
        recordSuppliesGain(ctx.state.stats, grant, ctx.state.supplies);
        emitResourceChanged(ctx.events, 'supplies', ctx.state.supplies, grant);
      }
    }
  }

  for (const sec of secondaryTargets.slice(0, 2)) {
    if (!sec.alive) continue;
    const subMax = triggerCombustExplosion(ctx, sec, 1, {
      ...opts,
      bonusDamage: 0,
      chainDepth: chainDepth + 1,
      ashFuseTracker,
    });
    if (subMax > maxHit) maxHit = subMax;
  }

  return maxHit;
}

/**
 * Thermal Shock Shatter Splash:
 * Called after fire damage lands on a chilled target. Splashes 40% damage and spreads chill
 * in 1.5 tiles (+0.6 when linked with Thermal Resonance). With `quench_prism`, preserves chill
 * and resets cooldown of fire/frost towers within resetRadius.
 */
export function triggerThermalShockSplash(
  ctx: ReactionContext,
  target: EnemyState,
  triggerDamage: number,
  opts?: {
    source?: 'tower' | 'spell' | 'structure';
    sourceTowerUid?: number | null;
    extraRadius?: number;
  },
): number {
  const radius = 1.5 + (opts?.extraRadius ?? 0);
  const splashBase = Math.max(4, Math.round(triggerDamage * 0.4));
  const pos: Vec2 = { x: target.pos.x, y: target.pos.y };
  const source = opts?.source ?? 'tower';

  ctx.events.push({
    type: 'comboReaction',
    kind: 'thermalShock',
    pos,
    radius,
    amount: triggerDamage,
    comboChain: 1,
  });

  let maxHit = 0;
  for (const e of ctx.enemies) {
    if (e.uid === target.uid || !isEnemyTargetable(e)) continue;
    if (dist(pos, e.pos) > radius) continue;
    const eDef = ctx.config.enemies.get(e.defId);
    if (!eDef) continue;

    const dmg = applyDamage({
      base: splashBase,
      element: 'frost',
      source,
      target: e,
      targetDef: eDef,
      balance: ctx.config.balance,
      modifiers: ctx.modifiers,
      coreHp: ctx.coreHp,
      maxCoreHp: ctx.maxCoreHp,
    });
    recordReactionDamage(ctx, source, opts?.sourceTowerUid, dmg.total);
    if (dmg.total > maxHit) maxHit = dmg.total;
    if (dmg.total > 0) {
      ctx.events.push({
        type: 'enemyDamaged',
        uid: e.uid,
        amount: dmg.total,
        shieldAbsorbed: dmg.shieldAbsorbed,
        element: 'frost',
        crit: false,
        pos: { x: e.pos.x, y: e.pos.y },
        source,
        reaction: 'thermalShock',
      });
    }
    if (dmg.hitShieldBroken) {
      ctx.events.push({
        type: 'comboReaction',
        kind: 'hitShieldBreak',
        pos: { x: e.pos.x, y: e.pos.y },
        comboChain: 1,
      });
    }
    if (dmg.killed) {
      recordReactionKill(ctx, e, eDef, opts?.sourceTowerUid ?? null);
    } else if (!dmg.immune) {
      tryInterruptChanneling(e, ctx.events, eDef.role === 'boss');
      if (applyChill(e, 0.3, 40, ctx.modifiers.chillDurationMul)) {
        ctx.events.push({ type: 'statusApplied', uid: e.uid, status: 'chill' });
      }
    }
  }

  // Quench Prism relic: reset cooldown of OTHER fire/frost towers near the thermal shock
  // gated by a per-tower deterministic 20-tick (1.0s) internal cooldown.
  if (ctx.modifiers.quenchPrismResetRadius > 0) {
    const nowTick = ctx.state?.tick ?? 0;
    for (const tw of ctx.towers) {
      if (opts?.sourceTowerUid != null && tw.uid === opts.sourceTowerUid) continue;
      if (tw.cooldown <= 0) continue;
      const tDef = ctx.config.towers.get(tw.defId);
      if (!tDef || (tDef.element !== 'fire' && tDef.element !== 'frost')) continue;
      if (dist(pos, tileCenter(tw.tile)) > ctx.modifiers.quenchPrismResetRadius) continue;
      if (tw.quenchResetReadyTick !== undefined && nowTick < tw.quenchResetReadyTick) continue;
      tw.cooldown = 0;
      tw.quenchResetReadyTick = nowTick + 20;
    }
  }

  return maxHit;
}

/**
 * Shock Conductive Arc:
 * When spell or lightning damage hits a shocked enemy, bounces 50% lightning damage to
 * 1 (+ staticRingExtraJumps) nearby enemy within 2.5 tiles.
 */
export function triggerShockArc(
  ctx: ReactionContext,
  origin: EnemyState,
  triggerDamage: number,
  opts?: { source?: 'tower' | 'spell'; sourceTowerUid?: number | null },
): number {
  if (triggerDamage <= 0) return 0;
  const maxJumps = 1 + ctx.modifiers.staticRingExtraJumps;
  const bounceDmg = Math.max(3, Math.round(triggerDamage * 0.5));
  const source = opts?.source ?? 'spell';
  const visited = new Set<number>([origin.uid]);
  let curPos: Vec2 = { x: origin.pos.x, y: origin.pos.y };
  let maxHit = 0;

  for (let jump = 0; jump < maxJumps; jump++) {
    let best: EnemyState | null = null;
    let bestDist = Infinity;
    for (const e of ctx.enemies) {
      if (visited.has(e.uid) || !isEnemyTargetable(e)) continue;
      const d = dist(curPos, e.pos);
      if (d <= 2.5 && (d < bestDist || (d === bestDist && best && e.uid < best.uid))) {
        best = e;
        bestDist = d;
      }
    }
    if (!best) break;
    visited.add(best.uid);

    const eDef = ctx.config.enemies.get(best.defId);
    if (!eDef) break;

    ctx.events.push({
      type: 'comboReaction',
      kind: 'shockArc',
      fromPos: { x: curPos.x, y: curPos.y },
      pos: { x: best.pos.x, y: best.pos.y },
      amount: bounceDmg,
      comboChain: jump + 1,
    });

    const dmg = applyDamage({
      base: bounceDmg,
      element: 'lightning',
      source,
      target: best,
      targetDef: eDef,
      balance: ctx.config.balance,
      modifiers: ctx.modifiers,
      coreHp: ctx.coreHp,
      maxCoreHp: ctx.maxCoreHp,
    });
    recordReactionDamage(ctx, source, opts?.sourceTowerUid, dmg.total);
    if (dmg.total > maxHit) maxHit = dmg.total;
    if (dmg.total > 0) {
      ctx.events.push({
        type: 'enemyDamaged',
        uid: best.uid,
        amount: dmg.total,
        shieldAbsorbed: dmg.shieldAbsorbed,
        element: 'lightning',
        crit: false,
        pos: { x: best.pos.x, y: best.pos.y },
        source,
        reaction: 'shockArc',
      });
    }
    if (dmg.hitShieldBroken) {
      ctx.events.push({
        type: 'comboReaction',
        kind: 'hitShieldBreak',
        pos: { x: best.pos.x, y: best.pos.y },
        comboChain: 1,
      });
    }
    if (dmg.killed) {
      recordReactionKill(ctx, best, eDef, opts?.sourceTowerUid ?? null);
    } else if (!dmg.immune && dmg.total > 0) {
      tryInterruptChanneling(best, ctx.events, eDef.role === 'boss');
    }
    curPos = { x: best.pos.x, y: best.pos.y };
  }

  // Static Ring relic: grant nearby towers brief spell-pulse haste
  if (ctx.modifiers.staticRingHasteTicks > 0) {
    for (const tw of ctx.towers) {
      if (dist(origin.pos, tileCenter(tw.tile)) <= 3.0) {
        tw.spellPulseTicks = Math.max(tw.spellPulseTicks ?? 0, ctx.modifiers.staticRingHasteTicks);
        tw.cooldown = Math.floor(tw.cooldown * 0.75);
      }
    }
  }

  return maxHit;
}

/**
 * Hex Death Contagion (Plague):
 * When a hexed enemy dies, transfers 50% of its Hex stacks (rounded up) to up to 2 nearby
 * enemies within 2.0 * plagueLanternRadiusMul tiles. With `plague_lantern`, also fires a
 * shadow shockwave dealing waveDamage.
 */
export function triggerHexDeathPlague(ctx: ReactionContext, deadEnemy: EnemyState): number {
  if (!deadEnemy.hex || deadEnemy.hex.stacks <= 0) return 0;
  const transferStacks = Math.max(1, Math.ceil(deadEnemy.hex.stacks * 0.5));
  const radius = 2.0 * ctx.modifiers.plagueLanternRadiusMul;
  const pos: Vec2 = { x: deadEnemy.pos.x, y: deadEnemy.pos.y };

  const candidates = ctx.enemies
    .filter((e) => e.uid !== deadEnemy.uid && isEnemyTargetable(e) && dist(pos, e.pos) <= radius)
    .sort((a, b) => dist(pos, a.pos) - dist(pos, b.pos) || a.uid - b.uid)
    .slice(0, 2);

  if (candidates.length === 0) return 0;

  ctx.events.push({
    type: 'comboReaction',
    kind: 'hexPlague',
    pos,
    radius,
    amount: transferStacks,
    comboChain: candidates.length,
  });

  let maxHit = 0;
  for (const target of candidates) {
    if (applyHex(target, transferStacks, ctx.config.balance)) {
      ctx.events.push({ type: 'statusApplied', uid: target.uid, status: 'hex' });
      if (ctx.state && target.hex && target.hex.stacks > ctx.state.stats.maxHexOnEnemy) {
        ctx.state.stats.maxHexOnEnemy = target.hex.stacks;
      }
    }
    if (ctx.modifiers.plagueLanternWaveDamage > 0) {
      const eDef = ctx.config.enemies.get(target.defId);
      if (!eDef) continue;
      const dmg = applyDamage({
        base: ctx.modifiers.plagueLanternWaveDamage + transferStacks * 2,
        element: 'none',
        source: 'spell',
        target,
        targetDef: eDef,
        balance: ctx.config.balance,
        modifiers: ctx.modifiers,
        coreHp: ctx.coreHp,
        maxCoreHp: ctx.maxCoreHp,
      });
      recordReactionDamage(ctx, 'spell', null, dmg.total);
      if (dmg.total > maxHit) maxHit = dmg.total;
      if (dmg.total > 0) {
        ctx.events.push({
          type: 'enemyDamaged',
          uid: target.uid,
          amount: dmg.total,
          shieldAbsorbed: dmg.shieldAbsorbed,
          element: 'none',
          crit: false,
          pos: { x: target.pos.x, y: target.pos.y },
          source: 'spell',
          reaction: 'hexCollapse',
        });
      }
      if (dmg.hitShieldBroken) {
        ctx.events.push({
          type: 'comboReaction',
          kind: 'hitShieldBreak',
          pos: { x: target.pos.x, y: target.pos.y },
          comboChain: 1,
        });
      }
      if (dmg.killed) {
        recordReactionKill(ctx, target, eDef, null);
      }
    }
  }
  return maxHit;
}

/**
 * Spell-Tower Resonance Pulse:
 * Playing any spell accelerates the nearest 2 attacking towers (-50% remaining cooldown
 * + 60t +25% damage buff), ensuring spells always fuel towers.
 */
export function triggerSpellTowerPulse(
  state: BattleState,
  config: GameConfig,
  spellPos: Vec2 | null,
  events: SimEvent[],
): TowerState[] {
  const attackingTowers = state.towers.filter((t) => {
    if (t.disabledTicks > 0) return false;
    const def = config.towers.get(t.defId);
    return def !== undefined && def.attack !== 'aura';
  });
  if (attackingTowers.length === 0) return [];

  const refPos = spellPos ?? { x: 10, y: 6 };
  const sorted = [...attackingTowers].sort((a, b) => {
    const da = dist(refPos, tileCenter(a.tile));
    const db = dist(refPos, tileCenter(b.tile));
    if (Math.abs(da - db) > 1e-6) return da - db;
    return a.uid - b.uid;
  });

  const boosted = sorted.slice(0, 2);
  for (const tw of boosted) {
    tw.cooldown = Math.floor(tw.cooldown * 0.5);
    tw.spellPulseTicks = Math.max(tw.spellPulseTicks ?? 0, 60);
    events.push({
      type: 'comboReaction',
      kind: 'spellPulse',
      pos: tileCenter(tw.tile),
      ...(spellPos ? { fromPos: spellPos } : {}),
    });
  }
  return boosted;
}

/**
 * Wave-clear Trap Auto-Reload:
 * Deployed traps with remaining charges or illuminated tiles automatically recover +2 charges
 * (capped at base charges + trapChargesAdd), making Traps a durable archetype.
 */
export function rechargeWaveTraps(
  state: BattleState,
  config: GameConfig,
  modifiers: BattleModifiers,
): number {
  let recharged = 0;
  for (const s of state.structures) {
    const def = config.structures.get(s.defId);
    if (!def || def.kind !== 'trap' || def.persistent) continue;
    const cap = (def.charges ?? 1) + modifiers.trapChargesAdd;
    if (s.charges >= cap) continue;
    const isLit = getTileLight(state, s.tile.col, s.tile.row) >= 1;
    if (s.charges > 0 || isLit) {
      s.charges = Math.min(cap, s.charges + 2);
      recharged += 1;
    }
  }
  return recharged;
}
