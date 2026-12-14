import { clamp } from '../math';
import type {
  BalanceDef,
  BattleModifiers,
  EnemyDef,
  EnemyState,
  SimEvent,
  StatusApply,
} from '../types';
import { applyDamage } from './damage';

export interface ApplyStatusOptions {
  balance: BalanceDef;
  isBoss?: boolean;
  chillDurationMul?: number;
  burnMaxStacksAdd?: number;
  unlimitedBurn?: boolean;
  sourceTowerUid?: number | null;
}

export interface StatusTickContext {
  balance: BalanceDef;
  modifiers: BattleModifiers;
  coreHp: number;
  maxCoreHp: number;
}

export interface StatusTickResult {
  events: SimEvent[];
  burnDamageDealt: number;
  killedByBurn: boolean;
  burnSourceTowerUid: number | null;
}

export function applyChill(
  enemy: EnemyState,
  slowPct: number,
  durationTicks: number,
  chillDurationMul = 1,
): boolean {
  if (
    !enemy.alive ||
    enemy.burrowedTicks > 0 ||
    enemy.statusImmune.includes('chill') ||
    enemy.phaseImmune?.element === 'frost'
  ) {
    return false;
  }
  const dur = Math.max(1, Math.round(durationTicks * chillDurationMul));
  if (enemy.chill === null) {
    enemy.chill = { pct: slowPct, ticks: dur };
  } else {
    enemy.chill = {
      pct: Math.max(enemy.chill.pct, slowPct),
      ticks: Math.max(enemy.chill.ticks, dur),
    };
  }
  return true;
}

export function applyBurnWithOverflow(
  enemy: EnemyState,
  stacks: number,
  balance: BalanceDef,
  burnMaxStacksAdd = 0,
  sourceTowerUid: number | null = null,
  unlimitedBurn = false,
): { applied: boolean; overflowStacks: number } {
  if (
    !enemy.alive ||
    enemy.burrowedTicks > 0 ||
    enemy.statusImmune.includes('burn') ||
    enemy.phaseImmune?.element === 'fire'
  ) {
    return { applied: false, overflowStacks: 0 };
  }
  const burnCfg = balance.status.burn;
  if (unlimitedBurn) {
    const oldStacks = enemy.burn ? enemy.burn.stacks : 0;
    const newStacks = oldStacks + stacks;
    if (enemy.burn === null) {
      enemy.burn = {
        stacks: newStacks,
        ticks: burnCfg.durationTicks,
        nextTickIn: burnCfg.intervalTicks,
        sourceTowerUid,
      };
    } else {
      enemy.burn = {
        stacks: newStacks,
        ticks: burnCfg.durationTicks,
        nextTickIn: enemy.burn.nextTickIn,
        sourceTowerUid: sourceTowerUid ?? enemy.burn.sourceTowerUid,
      };
    }
    const overflowStacks = Math.max(0, Math.floor(newStacks / 5) - Math.floor(oldStacks / 5));
    return { applied: true, overflowStacks };
  }

  const maxStacks = burnCfg.maxStacks + burnMaxStacksAdd;
  if (enemy.burn === null) {
    const clamped = Math.min(maxStacks, stacks);
    enemy.burn = {
      stacks: clamped,
      ticks: burnCfg.durationTicks,
      nextTickIn: burnCfg.intervalTicks,
      sourceTowerUid,
    };
    return { applied: true, overflowStacks: Math.max(0, stacks - clamped) };
  }
  const combined = enemy.burn.stacks + stacks;
  const clamped = Math.min(maxStacks, combined);
  const overflowStacks = Math.max(0, combined - clamped);
  enemy.burn = {
    stacks: clamped,
    ticks: burnCfg.durationTicks,
    nextTickIn: enemy.burn.nextTickIn,
    sourceTowerUid: sourceTowerUid ?? enemy.burn.sourceTowerUid,
  };
  return { applied: true, overflowStacks };
}

export function applyBurn(
  enemy: EnemyState,
  stacks: number,
  balance: BalanceDef,
  burnMaxStacksAdd = 0,
  sourceTowerUid: number | null = null,
  unlimitedBurn = false,
): boolean {
  return applyBurnWithOverflow(
    enemy,
    stacks,
    balance,
    burnMaxStacksAdd,
    sourceTowerUid,
    unlimitedBurn,
  ).applied;
}

export function applyShock(enemy: EnemyState, durationTicks: number): boolean {
  if (
    !enemy.alive ||
    enemy.burrowedTicks > 0 ||
    enemy.statusImmune.includes('shock') ||
    enemy.phaseImmune?.element === 'lightning'
  ) {
    return false;
  }
  enemy.shockTicks = Math.max(enemy.shockTicks, durationTicks);
  return true;
}

export function applyHex(
  enemy: EnemyState,
  stacks: number,
  balance: BalanceDef,
): boolean {
  if (!enemy.alive || enemy.burrowedTicks > 0 || enemy.statusImmune.includes('hex')) {
    return false;
  }
  const hexCfg = balance.status.hex;
  if (enemy.hex === null) {
    enemy.hex = {
      stacks: Math.min(hexCfg.maxStacks, stacks),
      decayIn: hexCfg.decayTicks,
    };
  } else {
    enemy.hex = {
      stacks: Math.min(hexCfg.maxStacks, enemy.hex.stacks + stacks),
      decayIn: hexCfg.decayTicks,
    };
  }
  return true;
}

export function applyRoot(
  enemy: EnemyState,
  durationTicks: number,
  isBoss = false,
  bossDurationMul = 0.5,
): boolean {
  if (!enemy.alive || enemy.burrowedTicks > 0 || enemy.statusImmune.includes('root')) {
    return false;
  }
  const dur = isBoss ? Math.max(1, Math.round(durationTicks * bossDurationMul)) : durationTicks;
  enemy.rootTicks = Math.max(enemy.rootTicks, dur);
  return true;
}

export function applyStatus(
  enemy: EnemyState,
  status: StatusApply,
  opts: ApplyStatusOptions,
): boolean {
  switch (status.type) {
    case 'chill':
      return applyChill(enemy, status.slowPct, status.durationTicks, opts.chillDurationMul ?? 1);
    case 'burn':
      return applyBurn(
        enemy,
        status.stacks,
        opts.balance,
        opts.burnMaxStacksAdd ?? 0,
        opts.sourceTowerUid ?? null,
        opts.unlimitedBurn ?? false,
      );
    case 'shock':
      return applyShock(enemy, status.durationTicks);
    case 'hex':
      return applyHex(enemy, status.stacks, opts.balance);
    case 'root':
      return applyRoot(
        enemy,
        status.durationTicks,
        opts.isBoss ?? false,
        opts.balance.status.root.bossDurationMul,
      );
  }
}

export function effectiveSlow(enemy: EnemyState, permanentChill = 0): number {
  const raw = Math.max(enemy.chill?.pct ?? 0, permanentChill);
  return clamp(raw * (1 - enemy.slowResist), 0, 1);
}

export function tickMovementStatusTimers(enemy: EnemyState): void {
  if (enemy.chill !== null) {
    enemy.chill.ticks -= 1;
    if (enemy.chill.ticks <= 0) {
      enemy.chill = null;
    }
  }
  if (enemy.rootTicks > 0) {
    enemy.rootTicks -= 1;
  }
}

export function tickEnemyStatuses(
  enemy: EnemyState,
  def: EnemyDef,
  ctx: StatusTickContext,
): StatusTickResult {
  const events: SimEvent[] = [];
  let burnDamageDealt = 0;
  let killedByBurn = false;
  let burnSourceTowerUid: number | null = null;

  if (!enemy.alive) {
    return { events, burnDamageDealt, killedByBurn, burnSourceTowerUid };
  }

  // 1. Burn DoT first (SPEC §2.2.10 step 2)
  if (enemy.burn !== null) {
    enemy.burn.nextTickIn -= 1;
    if (enemy.burn.nextTickIn <= 0) {
      const burnSrc = enemy.burn.sourceTowerUid;
      const base = ctx.balance.status.burn.damagePerStack * enemy.burn.stacks;
      const dmg = applyDamage({
        base,
        element: 'fire',
        source: 'burn',
        target: enemy,
        targetDef: def,
        balance: ctx.balance,
        modifiers: ctx.modifiers,
        coreHp: ctx.coreHp,
        maxCoreHp: ctx.maxCoreHp,
      });
      burnDamageDealt = dmg.total;
      burnSourceTowerUid = burnSrc;
      if (dmg.immune) {
        events.push({
          type: 'enemyImmune',
          uid: enemy.uid,
          element: 'fire',
          pos: { x: enemy.pos.x, y: enemy.pos.y },
        });
      } else if (dmg.total > 0) {
        events.push({
          type: 'enemyDamaged',
          uid: enemy.uid,
          amount: dmg.total,
          shieldAbsorbed: dmg.shieldAbsorbed,
          element: 'fire',
          crit: false,
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          source: 'burn',
        });
      }
      if (dmg.killed) {
        killedByBurn = true;
      } else {
        enemy.burn.nextTickIn = ctx.balance.status.burn.intervalTicks;
      }
    }

    if (enemy.alive && enemy.burn !== null && !ctx.modifiers.burnNoExpire) {
      enemy.burn.ticks -= 1;
      if (enemy.burn.ticks <= 0) {
        enemy.burn = null;
      }
    }
  }

  if (!enemy.alive) {
    return { events, burnDamageDealt, killedByBurn, burnSourceTowerUid };
  }

  // 2. Remaining status and ability-state timers
  tickMovementStatusTimers(enemy);

  if (enemy.shockTicks > 0) {
    enemy.shockTicks -= 1;
  }

  if (enemy.hex !== null) {
    enemy.hex.decayIn -= 1;
    if (enemy.hex.decayIn <= 0) {
      enemy.hex.stacks -= 1;
      if (enemy.hex.stacks <= 0) {
        enemy.hex = null;
      } else {
        enemy.hex.decayIn = ctx.balance.status.hex.decayTicks;
      }
    }
  }

  if (enemy.burrowedTicks > 0) {
    enemy.burrowedTicks -= 1;
  }

  if (enemy.phaseImmune !== null) {
    enemy.phaseImmune.ticks -= 1;
    if (enemy.phaseImmune.ticks <= 0) {
      enemy.phaseImmune = null;
    }
  }

  if ((enemy.hexCollapseCdTicks ?? 0) > 0) {
    enemy.hexCollapseCdTicks = (enemy.hexCollapseCdTicks ?? 1) - 1;
  }

  if ((enemy.knockbackCdTicks ?? 0) > 0) {
    enemy.knockbackCdTicks = (enemy.knockbackCdTicks ?? 1) - 1;
  }

  return { events, burnDamageDealt, killedByBurn, burnSourceTowerUid };
}
