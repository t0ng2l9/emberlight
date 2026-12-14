import type { GameConfig } from '../config/loadConfig';
import { dist } from '../math';
import type { Rng } from '../rng';
import type {
  BattleModifiers,
  BattleState,
  EnemyDef,
  EnemyState,
  SimEvent,
  StructureDef,
  StructureState,
  TileCoord,
  TowerState,
} from '../types';
import type { BattleMap } from './battleMap';
import { applyDamage } from './damage';
import { tryBreakChargeRam, tryInterruptChanneling } from './enemyAbilities';
import { getPosLight, getTileLight } from './light';
import {
  type ReactionContext,
  triggerCombustExplosion,
  triggerThermalShockSplash,
} from './reactions';
import { applyBurnWithOverflow, applyStatus } from './statuses';

export interface StructureKillRecord {
  enemy: EnemyState;
  enemyDef: EnemyDef;
  supplies: number;
}

export interface StructureStepContext {
  config: GameConfig;
  structures: StructureState[];
  enemies: EnemyState[];
  map: BattleMap;
  modifiers: BattleModifiers;
  coreHp: number;
  maxCoreHp: number;
  tempKillSupplies?: number;
  rng?: Rng;
  state?: BattleState;
  towers?: TowerState[];
}

export interface StructureStepResult {
  events: SimEvent[];
  kills: StructureKillRecord[];
  barricadeDamageTaken: number;
  damageByStructure: number;
  maxHit: number;
}

export function createStructure(
  uid: number,
  def: StructureDef,
  tile: TileCoord,
  modifiers: BattleModifiers,
  attackIntervalTicks = 20,
): StructureState {
  if (def.kind === 'barricade') {
    const maxHp = Math.max(1, Math.round((def.hp ?? 0) * modifiers.barricadeHpMul));
    return {
      uid,
      defId: def.id,
      tile: { col: tile.col, row: tile.row },
      charges: 0,
      remainingTicks: 0,
      intervalIn: def.blockedDamage ? def.blockedDamage.intervalTicks : attackIntervalTicks,
      hp: maxHp,
      maxHp,
      invulnTicks: 0,
      triggeredUids: [],
    };
  }

  if (def.kind === 'lantern') {
    return {
      uid,
      defId: def.id,
      tile: { col: tile.col, row: tile.row },
      charges: 0,
      remainingTicks: def.durationWaves ?? 2,
      intervalIn: 0,
      hp: 0,
      maxHp: 0,
      invulnTicks: 0,
      triggeredUids: [],
    };
  }

  if (def.persistent) {
    return {
      uid,
      defId: def.id,
      tile: { col: tile.col, row: tile.row },
      charges: 0,
      remainingTicks: def.persistent.durationTicks,
      intervalIn: def.persistent.intervalTicks,
      hp: 0,
      maxHp: 0,
      invulnTicks: 0,
      triggeredUids: [],
    };
  }

  return {
    uid,
    defId: def.id,
    tile: { col: tile.col, row: tile.row },
    charges: (def.charges ?? 1) + modifiers.trapChargesAdd,
    remainingTicks: 0,
    intervalIn: 0,
    hp: 0,
    maxHp: 0,
    invulnTicks: 0,
    triggeredUids: [],
  };
}

export function rechargeTraps(
  structures: readonly StructureState[],
  config: GameConfig,
  amount: number,
  state?: BattleState,
): number {
  let count = 0;
  for (const s of structures) {
    const def = config.structures.get(s.defId);
    if (!def || def.kind !== 'trap' || def.persistent) continue;
    const isDormantLit =
      s.charges <= 0 &&
      state !== undefined &&
      getTileLight(state, s.tile.col, s.tile.row) >= 1;
    if (s.charges <= 0 && !isDormantLit) continue;
    s.charges += amount;
    count += 1;
  }
  return count;
}

export function healBarricades(structures: readonly StructureState[], amount: number): number {
  let count = 0;
  for (const s of structures) {
    if (s.maxHp <= 0 || s.hp <= 0) continue;
    s.hp = Math.min(s.maxHp, s.hp + amount);
    count += 1;
  }
  return count;
}

export function invulnBarricades(structures: readonly StructureState[], durationTicks: number): void {
  for (const s of structures) {
    if (s.maxHp <= 0 || s.hp <= 0) continue;
    s.invulnTicks = Math.max(s.invulnTicks, durationTicks);
  }
}

function makeStructureReactionCtx(
  ctx: StructureStepContext,
  events: SimEvent[],
  kills: StructureKillRecord[],
): ReactionContext {
  return {
    config: ctx.config,
    ...(ctx.state ? { state: ctx.state } : {}),
    enemies: ctx.enemies,
    towers: ctx.towers ?? ctx.state?.towers ?? [],
    modifiers: ctx.modifiers,
    coreHp: ctx.coreHp,
    maxCoreHp: ctx.maxCoreHp,
    events,
    kills,
    ...(ctx.tempKillSupplies !== undefined ? { tempKillSupplies: ctx.tempKillSupplies } : {}),
  };
}

function applyTrapTriggerToEnemy(
  structure: StructureState,
  def: StructureDef,
  enemy: EnemyState,
  ctx: StructureStepContext,
  events: SimEvent[],
  kills: StructureKillRecord[],
  damageCounter: { total: number; maxHit: number },
  damageMul = 1,
  isChainTrigger = false,
): void {
  if (!def.trigger || !enemy.alive || enemy.flying || enemy.burrowedTicks > 0) {
    return;
  }
  const enemyDef = ctx.config.enemies.get(enemy.defId);
  if (!enemyDef) {
    return;
  }

  events.push({
    type: 'structureTriggered',
    uid: structure.uid,
    targetUid: enemy.uid,
  });

  const rCtx = makeStructureReactionCtx(ctx, events, kills);
  const posLight = ctx.state ? getPosLight(ctx.state, enemy.pos.x, enemy.pos.y) : 1;

  if (def.trigger.damage > 0) {
    const cwChance = ctx.modifiers.clockworkTrapCritChance;
    const darkChance = posLight === 0 ? ctx.modifiers.darkCritAdd : 0;
    const totalCritChance = cwChance + darkChance;
    let isCrit = false;
    let critMult = 1;
    if (totalCritChance > 0 && ctx.rng !== undefined) {
      const roll = ctx.rng.next();
      if (roll < cwChance) {
        isCrit = true;
        critMult = ctx.modifiers.clockworkTrapCritMult;
      } else if (roll < totalCritChance) {
        isCrit = true;
        critMult = 1.5;
      }
    }
    const dmg = applyDamage({
      base: def.trigger.damage * damageMul,
      element: def.trigger.element,
      source: 'structure',
      target: enemy,
      targetDef: enemyDef,
      balance: ctx.config.balance,
      modifiers: ctx.modifiers,
      coreHp: ctx.coreHp,
      maxCoreHp: ctx.maxCoreHp,
      isCrit,
      critMult,
    });
    damageCounter.total += dmg.total;
    if (dmg.total > damageCounter.maxHit) {
      damageCounter.maxHit = dmg.total;
    }

    if (dmg.immune) {
      events.push({
        type: 'enemyImmune',
        uid: enemy.uid,
        element: def.trigger.element,
        pos: { x: enemy.pos.x, y: enemy.pos.y },
      });
      return;
    }

    if (dmg.total > 0 || dmg.shieldAbsorbed > 0) {
      const react = dmg.thermalShock
        ? ('thermalShock' as const)
        : dmg.hexCollapse
          ? ('hexCollapse' as const)
          : isChainTrigger
            ? ('trapChain' as const)
            : undefined;
      events.push({
        type: 'enemyDamaged',
        uid: enemy.uid,
        amount: dmg.total,
        shieldAbsorbed: dmg.shieldAbsorbed,
        element: def.trigger.element,
        crit: isCrit,
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        source: 'structure',
        ...(react ? { reaction: react } : {}),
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
      const supplies =
        enemyDef.supplies + ctx.modifiers.killSupplies + (ctx.tempKillSupplies ?? 0);
      kills.push({ enemy, enemyDef, supplies });
      events.push({
        type: 'enemyKilled',
        uid: enemy.uid,
        defId: enemy.defId,
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        supplies,
      });
    }

    if (dmg.thermalShock) {
      tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
      const tsMax = triggerThermalShockSplash(rCtx, enemy, dmg.total, { source: 'structure' });
      if (tsMax > damageCounter.maxHit) {
        damageCounter.maxHit = tsMax;
      }
    }
    if (dmg.hexCollapse && enemy.alive) {
      tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
    }

    if (dmg.killed) {
      return;
    }
  }

  const hasRootOrPush =
    Boolean(def.trigger.pushBack) || def.trigger.applyStatus.some((st) => st.type === 'root');
  if (enemy.alive) {
    tryBreakChargeRam(enemy, events);
    if (hasRootOrPush) {
      tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
    }
  }

  for (const st of def.trigger.applyStatus) {
    if (st.type === 'burn') {
      const burnRes = applyBurnWithOverflow(
        enemy,
        st.stacks,
        ctx.config.balance,
        ctx.modifiers.burnMaxStacks,
        null,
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
          source: 'structure',
        });
        if (cMax > damageCounter.maxHit) {
          damageCounter.maxHit = cMax;
        }
      }
    } else {
      const applied = applyStatus(enemy, st, {
        balance: ctx.config.balance,
        isBoss: enemyDef.role === 'boss',
        chillDurationMul: ctx.modifiers.chillDurationMul,
        burnMaxStacksAdd: ctx.modifiers.burnMaxStacks,
        unlimitedBurn: ctx.modifiers.unlimitedBurn,
      });
      if (applied) {
        events.push({
          type: 'statusApplied',
          uid: enemy.uid,
          status: st.type,
        });
      }
    }
  }

  if (def.trigger.pushBack) {
    const pushDist =
      def.trigger.pushBack.distance *
      (enemyDef.role === 'boss' ? def.trigger.pushBack.bossMul : 1);
    enemy.progress = Math.max(0, enemy.progress - pushDist);
    enemy.blockedBy = null;
    enemy.pos = ctx.map.positionAt(enemy.pathIndex, enemy.progress);
  }

  // Adjacent Trap Chain: when a chilled or hexed enemy triggers a trap, an adjacent trap within
  // 1.55 tiles fires at 50% power for FREE (no charge consumed).
  if (
    !isChainTrigger &&
    enemy.alive &&
    (enemy.chill !== null || (enemy.hex?.stacks ?? 0) > 0)
  ) {
    const srcPos = { x: structure.tile.col + 0.5, y: structure.tile.row + 0.5 };
    for (const neighbor of ctx.structures) {
      if (neighbor.uid === structure.uid) continue;
      const nDef = ctx.config.structures.get(neighbor.defId);
      if (!nDef || nDef.kind !== 'trap' || !nDef.trigger) continue;
      const nAlive = nDef.persistent ? neighbor.remainingTicks > 0 : neighbor.charges > 0;
      if (!nAlive) continue;
      const nPos = { x: neighbor.tile.col + 0.5, y: neighbor.tile.row + 0.5 };
      if (dist(srcPos, nPos) <= 1.55) {
        events.push({
          type: 'comboReaction',
          kind: 'trapChain',
          fromPos: srcPos,
          pos: nPos,
          comboChain: 2,
        });
        applyTrapTriggerToEnemy(neighbor, nDef, enemy, ctx, events, kills, damageCounter, 0.5, true);
        break;
      }
    }
  }
}

export function stepPersistentTraps(ctx: StructureStepContext): StructureStepResult {
  const events: SimEvent[] = [];
  const kills: StructureKillRecord[] = [];
  const damageCounter = { total: 0, maxHit: 0 };

  for (const structure of ctx.structures) {
    const def = ctx.config.structures.get(structure.defId);
    if (!def || def.kind !== 'trap' || !def.persistent || structure.remainingTicks <= 0) {
      continue;
    }

    structure.remainingTicks -= 1;
    structure.intervalIn -= 1;

    if (structure.intervalIn <= 0) {
      structure.intervalIn = def.persistent.intervalTicks;
      for (const enemy of ctx.enemies) {
        if (!enemy.alive || enemy.flying || enemy.burrowedTicks > 0) continue;
        const col = Math.floor(enemy.pos.x);
        const row = Math.floor(enemy.pos.y);
        if (col === structure.tile.col && row === structure.tile.row) {
          applyTrapTriggerToEnemy(structure, def, enemy, ctx, events, kills, damageCounter);
        }
      }
    }

    if (structure.remainingTicks <= 0) {
      events.push({
        type: 'structureRemoved',
        uid: structure.uid,
        reason: 'expired',
      });
    }
  }

  return {
    events,
    kills,
    barricadeDamageTaken: 0,
    damageByStructure: damageCounter.total,
    maxHit: damageCounter.maxHit,
  };
}

export function stepTrapsAndBarricades(ctx: StructureStepContext): StructureStepResult {
  const events: SimEvent[] = [];
  const kills: StructureKillRecord[] = [];
  const damageCounter = { total: 0, maxHit: 0 };
  let barricadeDamageTaken = 0;

  // 1. Trigger non-persistent traps on ground non-burrowed enemies in tile
  for (const structure of ctx.structures) {
    const def = ctx.config.structures.get(structure.defId);
    if (!def || def.kind !== 'trap' || def.persistent || structure.charges <= 0) {
      continue;
    }

    for (const enemy of ctx.enemies) {
      if (structure.charges <= 0) break;
      if (!enemy.alive || enemy.flying || enemy.burrowedTicks > 0) continue;
      if (structure.triggeredUids.includes(enemy.uid)) continue;

      const col = Math.floor(enemy.pos.x);
      const row = Math.floor(enemy.pos.y);
      if (col !== structure.tile.col || row !== structure.tile.row) continue;

      structure.triggeredUids.push(enemy.uid);
      applyTrapTriggerToEnemy(structure, def, enemy, ctx, events, kills, damageCounter);
      structure.charges -= 1;

      if (structure.charges <= 0) {
        const isLit =
          ctx.state !== undefined &&
          getTileLight(ctx.state, structure.tile.col, structure.tile.row) >= 1;
        if (!isLit) {
          events.push({
            type: 'structureRemoved',
            uid: structure.uid,
            reason: 'depleted',
          });
        }
      }
    }
  }

  // 2. Barricade attacks, thorns, blockedDamage, destruction & invuln timer
  const attackInterval = ctx.config.balance.battle.barricadeAttackIntervalTicks;
  for (const structure of ctx.structures) {
    const def = ctx.config.structures.get(structure.defId);
    if (!def || def.kind !== 'barricade' || structure.hp <= 0) {
      continue;
    }

    const isInvuln = structure.invulnTicks > 0;
    const blocked = ctx.enemies
      .filter((e) => e.alive && !e.flying && e.burrowedTicks <= 0 && e.blockedBy === structure.uid)
      .sort((a, b) => a.uid - b.uid);

    if (blocked.length > 0) {
      structure.intervalIn -= 1;
      if (structure.intervalIn <= 0) {
        structure.intervalIn = def.blockedDamage ? def.blockedDamage.intervalTicks : attackInterval;

        let anyEnemyAttacked = false;
        const rCtx = makeStructureReactionCtx(ctx, events, kills);

        for (const enemy of blocked) {
          if (!enemy.alive || (enemy.staggerTicks ?? 0) > 0) continue;
          const enemyDef = ctx.config.enemies.get(enemy.defId);
          if (!enemyDef) continue;

          if (enemyDef.attack > 0) {
            anyEnemyAttacked = true;
            if (!isInvuln) {
              const ramAb = !enemy.ramBroken
                ? enemy.abilities.find((a) => a.kind === 'chargeRam')
                : undefined;
              const ramMul = ramAb && ramAb.kind === 'chargeRam' ? ramAb.barricadeDmgMul : 1;
              const atkDmg = Math.round(enemyDef.attack * ramMul);
              structure.hp = Math.max(0, structure.hp - atkDmg);
              barricadeDamageTaken += atkDmg;
              events.push({
                type: 'structureDamaged',
                uid: structure.uid,
                hp: structure.hp,
              });
            }

            if ((def.thorns ?? 0) > 0) {
              const thornsDmg = applyDamage({
                base: def.thorns!,
                element: 'physical',
                source: 'thorns',
                target: enemy,
                targetDef: enemyDef,
                balance: ctx.config.balance,
                modifiers: ctx.modifiers,
                coreHp: ctx.coreHp,
                maxCoreHp: ctx.maxCoreHp,
              });
              damageCounter.total += thornsDmg.total;
              if (thornsDmg.total > damageCounter.maxHit) {
                damageCounter.maxHit = thornsDmg.total;
              }
              if (thornsDmg.total > 0 || thornsDmg.shieldAbsorbed > 0) {
                events.push({
                  type: 'enemyDamaged',
                  uid: enemy.uid,
                  amount: thornsDmg.total,
                  shieldAbsorbed: thornsDmg.shieldAbsorbed,
                  element: 'physical',
                  crit: false,
                  pos: { x: enemy.pos.x, y: enemy.pos.y },
                  source: 'thorns',
                });
              }
              if (thornsDmg.killed) {
                const supplies =
                  enemyDef.supplies + ctx.modifiers.killSupplies + (ctx.tempKillSupplies ?? 0);
                kills.push({ enemy, enemyDef, supplies });
                events.push({
                  type: 'enemyKilled',
                  uid: enemy.uid,
                  defId: enemy.defId,
                  pos: { x: enemy.pos.x, y: enemy.pos.y },
                  supplies,
                });
              }
            }
          }

          if (def.blockedDamage && enemy.alive) {
            const burnDmg = applyDamage({
              base: def.blockedDamage.damage,
              element: 'fire',
              source: 'structure',
              target: enemy,
              targetDef: enemyDef,
              balance: ctx.config.balance,
              modifiers: ctx.modifiers,
              coreHp: ctx.coreHp,
              maxCoreHp: ctx.maxCoreHp,
            });
            damageCounter.total += burnDmg.total;
            if (burnDmg.total > damageCounter.maxHit) {
              damageCounter.maxHit = burnDmg.total;
            }
            if (burnDmg.total > 0 || burnDmg.shieldAbsorbed > 0) {
              events.push({
                type: 'enemyDamaged',
                uid: enemy.uid,
                amount: burnDmg.total,
                shieldAbsorbed: burnDmg.shieldAbsorbed,
                element: 'fire',
                crit: false,
                pos: { x: enemy.pos.x, y: enemy.pos.y },
                source: 'structure',
                ...(burnDmg.thermalShock ? { reaction: 'thermalShock' as const } : {}),
              });
            }
            if (burnDmg.killed) {
              const supplies =
                enemyDef.supplies + ctx.modifiers.killSupplies + (ctx.tempKillSupplies ?? 0);
              kills.push({ enemy, enemyDef, supplies });
              events.push({
                type: 'enemyKilled',
                uid: enemy.uid,
                defId: enemy.defId,
                pos: { x: enemy.pos.x, y: enemy.pos.y },
                supplies,
              });
            }
            if (burnDmg.thermalShock) {
              tryInterruptChanneling(enemy, events, enemyDef.role === 'boss');
              const tsMax = triggerThermalShockSplash(rCtx, enemy, burnDmg.total, {
                source: 'structure',
              });
              if (tsMax > damageCounter.maxHit) {
                damageCounter.maxHit = tsMax;
              }
            }
          }
        }

        // Recoil Winch relic: triggers once per barricade attack cycle (works on ALL barricades,
        // including wood_barricade without thorns), firing up to 2 nearest alive traps within
        // recoilWinchRadius at 0.75x power against the front blocked enemy.
        if (anyEnemyAttacked && ctx.modifiers.recoilWinchRadius > 0) {
          const aliveBlocked = blocked
            .filter((e) => e.alive && (e.staggerTicks ?? 0) <= 0)
            .sort((a, b) => b.progress - a.progress || a.uid - b.uid);
          const frontTarget = aliveBlocked[0] ?? blocked.find((e) => e.alive) ?? null;
          if (frontTarget) {
            const bPos = { x: structure.tile.col + 0.5, y: structure.tile.row + 0.5 };
            const nearbyTraps = ctx.structures
              .map((tr) => {
                if (tr.uid === structure.uid) return null;
                const trDef = ctx.config.structures.get(tr.defId);
                if (!trDef || trDef.kind !== 'trap' || !trDef.trigger) return null;
                const trAlive = trDef.persistent ? tr.remainingTicks > 0 : tr.charges > 0;
                if (!trAlive) return null;
                const trPos = { x: tr.tile.col + 0.5, y: tr.tile.row + 0.5 };
                const d = dist(bPos, trPos);
                if (d > ctx.modifiers.recoilWinchRadius) return null;
                return { tr, trDef, trPos, d };
              })
              .filter((x): x is NonNullable<typeof x> => x !== null)
              .sort((a, b) => a.d - b.d || a.tr.uid - b.tr.uid)
              .slice(0, 2);

            for (const { tr, trDef, trPos } of nearbyTraps) {
              if (!frontTarget.alive) break;
              events.push({
                type: 'comboReaction',
                kind: 'trapChain',
                fromPos: bPos,
                pos: trPos,
                comboChain: 2,
              });
              applyTrapTriggerToEnemy(
                tr,
                trDef,
                frontTarget,
                ctx,
                events,
                kills,
                damageCounter,
                0.75,
                true,
              );
            }
          }
        }

        if (structure.hp <= 0) {
          for (const e of ctx.enemies) {
            if (e.blockedBy === structure.uid) {
              e.blockedBy = null;
            }
          }
          events.push({
            type: 'structureRemoved',
            uid: structure.uid,
            reason: 'destroyed',
          });
        }
      }
    } else {
      structure.intervalIn = def.blockedDamage ? def.blockedDamage.intervalTicks : attackInterval;
    }

    if (structure.invulnTicks > 0) {
      structure.invulnTicks -= 1;
    }
  }

  return {
    events,
    kills,
    barricadeDamageTaken,
    damageByStructure: damageCounter.total,
    maxHit: damageCounter.maxHit,
  };
}

export function isStructureAlive(
  s: StructureState,
  def: StructureDef,
  state?: BattleState,
): boolean {
  if (def.kind === 'barricade') {
    return s.hp > 0;
  }
  if (def.kind === 'lantern') {
    return s.remainingTicks > 0;
  }
  if (def.persistent) {
    return s.remainingTicks > 0;
  }
  if (s.charges > 0) {
    return true;
  }
  return state !== undefined && getTileLight(state, s.tile.col, s.tile.row) >= 1;
}
