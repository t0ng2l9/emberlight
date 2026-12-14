import type { Element, EnemyAbility, SimEvent, TowerId, Vec2 } from '../../core/types';
import type { SfxKey } from '../assets/manifest';

const ELEMENT_SHORT: Readonly<Record<Element, string>> = {
  physical: '物',
  fire: '火',
  frost: '冰',
  lightning: '雷',
  none: '无',
};

export type ComboReactionKind =
  | 'combust'
  | 'thermalShock'
  | 'shockArc'
  | 'hexPlague'
  | 'trapChain'
  | 'overloadVolley'
  | 'spellPulse'
  | 'hitShieldBreak'
  | 'staggerBreak'
  | 'ramCrash'
  | 'fogExpose';

export type FxCommand =
  | {
      kind: 'damageNumber';
      pos: Vec2;
      amount: number;
      shieldAbsorbed: number;
      element: Element;
      crit: boolean;
      reaction?: boolean;
      reactionKind?: 'thermalShock' | 'combust' | 'shockArc' | 'hexCollapse' | 'trapChain' | 'overload';
    }
  | { kind: 'thermalShock'; uid: number; pos: Vec2; big: boolean }
  | {
      kind: 'comboReactionFx';
      reaction: ComboReactionKind;
      pos: Vec2;
      fromPos?: Vec2;
      radius?: number;
      amount?: number;
      comboChain?: number;
    }
  | { kind: 'enemyImmuneText'; uid: number; pos: Vec2; element: Element }
  | { kind: 'enemyHealText'; uid: number; pos: Vec2; amount: number }
  | { kind: 'enemyFlash'; uid: number }
  | { kind: 'enemyDeathBurst'; pos: Vec2; defId: string; supplies: number }
  | { kind: 'projectile'; towerDefId: TowerId; from: Vec2; targets: Vec2[] }
  | { kind: 'towerBuildFx'; tile: { col: number; row: number }; uid: number }
  | { kind: 'towerUpgradeFx'; uid: number }
  | { kind: 'structurePlaceFx'; tile: { col: number; row: number } }
  | { kind: 'structureTriggerFx'; uid: number; targetUid: number }
  | { kind: 'structureDamageFx'; uid: number }
  | { kind: 'structureDestroyFx'; uid: number }
  | {
      kind: 'enemyAbilityFx';
      ability: EnemyAbility['kind'];
      pos: Vec2;
      element?: Element;
      radius?: number;
      targetPositions?: Vec2[];
    }
  | { kind: 'bossPhaseSlowMo'; phaseIndex: number }
  | { kind: 'coreHitFx'; amount: number; absorbed: number }
  | { kind: 'banner'; text: string; color: 'yellow' | 'red' | 'cyan' }
  | { kind: 'spellCastFx'; pos: Vec2 | null; radius: number; element: Element }
  | { kind: 'relicFlash'; sourceId: string }
  | { kind: 'phoenixReviveFx' }
  | { kind: 'shake'; durationMs: number; intensity: number };

export interface MappedFeedback {
  sfx: SfxKey[];
  fx: FxCommand[];
  comboPitchMul?: number;
}

export interface EventMapperThrottle {
  lastMs: Map<SfxKey, number>;
  comboCount?: number;
  comboLastMs?: number;
}

const THROTTLE_MS: Partial<Record<SfxKey, number>> = {
  sfx_hit: 60,
  sfx_crit: 80,
  sfx_explosion: 100,
  sfx_frost: 100,
  sfx_zap: 80,
  sfx_enemy_die: 70,
  sfx_gold: 80,
  sfx_barricade_hit: 100,
  sfx_hex: 100,
  sfx_shield: 180,
  sfx_disable: 160,
  sfx_boss_warn: 400,
  sfx_relic: 300,
  sfx_thermal: 180,
};

export function createEventMapperThrottle(): EventMapperThrottle {
  return { lastMs: new Map(), comboCount: 0, comboLastMs: -Infinity };
}

function advanceComboPitch(nowMs: number, throttle?: EventMapperThrottle, chainBoost = 0): number {
  if (!throttle) return 1.0 + Math.min(8, chainBoost) * 0.08;
  const last = throttle.comboLastMs ?? -Infinity;
  const prev = nowMs - last <= 1200 ? (throttle.comboCount ?? 0) : 0;
  const next = Math.min(8, prev + 1 + Math.max(0, chainBoost - 1));
  throttle.comboCount = next;
  throttle.comboLastMs = nowMs;
  return 1.0 + next * 0.08;
}

function pushSfx(
  out: SfxKey[],
  key: SfxKey,
  nowMs: number,
  throttle?: EventMapperThrottle,
): void {
  const limit = THROTTLE_MS[key];
  if (limit !== undefined && throttle) {
    const prev = throttle.lastMs.get(key) ?? -Infinity;
    if (nowMs - prev < limit) return;
    throttle.lastMs.set(key, nowMs);
  }
  out.push(key);
}

export function mapSimEventsToFeedback(
  events: readonly SimEvent[],
  nowMs = 0,
  throttle?: EventMapperThrottle,
): MappedFeedback {
  const sfx: SfxKey[] = [];
  const fx: FxCommand[] = [];
  let comboPitchMul: number | undefined;

  for (const ev of events) {
    switch (ev.type) {
      case 'waveStarted':
        pushSfx(sfx, 'sfx_wave_start', nowMs, throttle);
        fx.push({ kind: 'banner', text: `第 ${ev.waveIndex + 1} / ${ev.total} 波`, color: 'yellow' });
        break;

      case 'waveCleared':
        pushSfx(sfx, 'sfx_wave_clear', nowMs, throttle);
        break;

      case 'enemySpawned':
        if (ev.boss) {
          pushSfx(sfx, 'sfx_wave_start', nowMs, throttle);
          pushSfx(sfx, 'sfx_boss_warn', nowMs, throttle);
          fx.push({ kind: 'shake', durationMs: 400, intensity: 0.006 });
          fx.push({ kind: 'banner', text: `Boss 来袭！`, color: 'red' });
        }
        break;

      case 'enemyDamaged':
        if (ev.crit) {
          pushSfx(sfx, 'sfx_crit', nowMs, throttle);
        } else if (ev.element === 'frost') {
          pushSfx(sfx, 'sfx_frost', nowMs, throttle);
        } else if (ev.element === 'lightning') {
          pushSfx(sfx, 'sfx_zap', nowMs, throttle);
        } else if (ev.element === 'fire' && ev.source === 'spell') {
          pushSfx(sfx, 'sfx_explosion', nowMs, throttle);
        } else {
          pushSfx(sfx, 'sfx_hit', nowMs, throttle);
        }
        fx.push({ kind: 'enemyFlash', uid: ev.uid });
        if (ev.reaction === 'thermalShock') {
          // Glassy crack layered on top of the base hit; big flourish only for spells
          pushSfx(sfx, 'sfx_thermal', nowMs, throttle);
          comboPitchMul = Math.max(comboPitchMul ?? 1, advanceComboPitch(nowMs, throttle, 1));
          fx.push({
            kind: 'thermalShock',
            uid: ev.uid,
            pos: ev.pos,
            big: ev.source === 'spell',
          });
        } else if (ev.reaction === 'hexCollapse') {
          pushSfx(sfx, 'sfx_hex', nowMs, throttle);
          comboPitchMul = Math.max(comboPitchMul ?? 1, advanceComboPitch(nowMs, throttle, 1));
        }
        fx.push({
          kind: 'damageNumber',
          pos: ev.pos,
          amount: ev.amount,
          shieldAbsorbed: ev.shieldAbsorbed,
          element: ev.element,
          crit: ev.crit,
          reaction: ev.reaction !== undefined,
          ...(ev.reaction !== undefined ? { reactionKind: ev.reaction } : {}),
        });
        break;

      case 'enemyKilled':
        pushSfx(sfx, 'sfx_enemy_die', nowMs, throttle);
        if (ev.supplies > 0) {
          pushSfx(sfx, 'sfx_gold', nowMs, throttle);
        }
        fx.push({ kind: 'enemyDeathBurst', pos: ev.pos, defId: ev.defId, supplies: ev.supplies });
        break;

      case 'enemyLeaked':
        pushSfx(sfx, 'sfx_core_hit', nowMs, throttle);
        break;

      case 'enemyAbility': {
        fx.push({
          kind: 'enemyAbilityFx',
          ability: ev.ability,
          pos: ev.pos,
          ...(ev.element !== undefined ? { element: ev.element } : {}),
          ...(ev.radius !== undefined ? { radius: ev.radius } : {}),
          ...(ev.targetPositions !== undefined ? { targetPositions: ev.targetPositions } : {}),
        });
        switch (ev.ability) {
          case 'healAura':
          case 'shieldAura':
          case 'backlineAnchor':
            pushSfx(sfx, 'sfx_shield', nowMs, throttle);
            break;
          case 'burrow':
            pushSfx(sfx, 'sfx_barricade_hit', nowMs, throttle);
            break;
          case 'blink':
          case 'summon':
          case 'splitAtHp':
          case 'onDeathSpawn':
          case 'sporeCloud':
            pushSfx(sfx, 'sfx_hex', nowMs, throttle);
            break;
          case 'enrage':
            pushSfx(sfx, 'sfx_boss_warn', nowMs, throttle);
            break;
          case 'phaseImmune': {
            pushSfx(sfx, 'sfx_shield', nowMs, throttle);
            const el = ev.element ?? 'none';
            const color = el === 'fire' ? 'red' : el === 'frost' ? 'cyan' : 'yellow';
            fx.push({ kind: 'banner', text: `免疫·${ELEMENT_SHORT[el]}`, color });
            break;
          }
          case 'disableTowers':
            pushSfx(sfx, 'sfx_disable', nowMs, throttle);
            break;
          case 'regen':
          case 'flying':
          case 'bossPhases':
          case 'hitShield':
          case 'fogStalker':
          case 'chargeRam':
            break;
        }
        break;
      }

      case 'enemyImmune':
        fx.push({ kind: 'enemyImmuneText', uid: ev.uid, pos: ev.pos, element: ev.element });
        break;

      case 'enemyHealed':
        fx.push({ kind: 'enemyHealText', uid: ev.uid, pos: ev.pos, amount: ev.amount });
        break;

      case 'bossPhase':
        pushSfx(sfx, 'sfx_explosion', nowMs, throttle);
        fx.push({ kind: 'bossPhaseSlowMo', phaseIndex: ev.phaseIndex });
        fx.push({ kind: 'shake', durationMs: 300, intensity: 0.005 });
        fx.push({ kind: 'banner', text: `第 ${ev.phaseIndex + 1} 形态！`, color: 'red' });
        break;

      case 'statusApplied':
        if (ev.status === 'hex') {
          pushSfx(sfx, 'sfx_hex', nowMs, throttle);
        } else if (ev.status === 'chill') {
          pushSfx(sfx, 'sfx_frost', nowMs, throttle);
        } else if (ev.status === 'shock') {
          pushSfx(sfx, 'sfx_zap', nowMs, throttle);
        }
        break;

      case 'towerFired':
        fx.push({ kind: 'projectile', towerDefId: ev.defId, from: ev.from, targets: ev.targets });
        if (ev.defId === 'cannon_tower' || ev.defId === 'forge_cannon') {
          fx.push({ kind: 'shake', durationMs: 80, intensity: 0.002 });
        }
        break;

      case 'towerBuilt':
        pushSfx(sfx, 'sfx_build', nowMs, throttle);
        fx.push({ kind: 'towerBuildFx', tile: ev.tile, uid: ev.uid });
        break;

      case 'towerUpgraded':
        pushSfx(sfx, 'sfx_upgrade', nowMs, throttle);
        fx.push({ kind: 'towerUpgradeFx', uid: ev.uid });
        break;

      case 'towerSold':
        pushSfx(sfx, 'sfx_gold', nowMs, throttle);
        break;

      case 'towerBoosted':
        pushSfx(sfx, 'sfx_upgrade', nowMs, throttle);
        fx.push({ kind: 'towerUpgradeFx', uid: ev.uid });
        break;

      case 'towerDisabled':
        pushSfx(sfx, 'sfx_disable', nowMs, throttle);
        break;

      case 'structurePlaced':
        pushSfx(sfx, 'sfx_build', nowMs, throttle);
        fx.push({ kind: 'structurePlaceFx', tile: ev.tile });
        break;

      case 'structureTriggered':
        pushSfx(sfx, 'sfx_trap', nowMs, throttle);
        fx.push({ kind: 'structureTriggerFx', uid: ev.uid, targetUid: ev.targetUid });
        break;

      case 'structureDamaged':
        pushSfx(sfx, 'sfx_barricade_hit', nowMs, throttle);
        fx.push({ kind: 'structureDamageFx', uid: ev.uid });
        break;

      case 'structureRemoved':
        if (ev.reason === 'destroyed') {
          pushSfx(sfx, 'sfx_barricade_break', nowMs, throttle);
          fx.push({ kind: 'structureDestroyFx', uid: ev.uid });
          fx.push({ kind: 'shake', durationMs: 60, intensity: 0.002 });
        }
        break;

      case 'cardPlayed':
        pushSfx(sfx, 'sfx_card_play', nowMs, throttle);
        break;

      case 'spellCast':
        fx.push({
          kind: 'spellCastFx',
          pos: ev.pos,
          radius: ev.radius,
          element: ev.element,
        });
        break;

      case 'consumableUsed':
        pushSfx(sfx, 'sfx_reward', nowMs, throttle);
        break;

      case 'cardDrawn':
        pushSfx(sfx, 'sfx_draw', nowMs, throttle);
        break;

      case 'resourceChanged':
        if (ev.resource === 'charge' && ev.delta > 0) {
          pushSfx(sfx, 'sfx_charge', nowMs, throttle);
        } else if (ev.resource === 'shield' && ev.delta > 0) {
          pushSfx(sfx, 'sfx_shield', nowMs, throttle);
        } else if (ev.resource === 'supplies' && ev.delta > 0) {
          pushSfx(sfx, 'sfx_gold', nowMs, throttle);
        }
        break;

      case 'coreDamaged':
        pushSfx(sfx, 'sfx_core_hit', nowMs, throttle);
        fx.push({ kind: 'coreHitFx', amount: ev.amount, absorbed: ev.absorbed });
        fx.push({ kind: 'shake', durationMs: 120, intensity: 0.004 });
        break;

      case 'coreHealed':
        pushSfx(sfx, 'sfx_shield', nowMs, throttle);
        break;

      case 'hookTriggered':
        pushSfx(sfx, 'sfx_relic', nowMs, throttle);
        fx.push({ kind: 'relicFlash', sourceId: ev.sourceId });
        break;

      case 'lightChanged':
        // Visual light grid updates synchronously in AtmosphericLighting.update
        break;

      case 'phoenixRevive':
        pushSfx(sfx, 'sfx_levelup', nowMs, throttle);
        fx.push({ kind: 'phoenixReviveFx' });
        fx.push({ kind: 'banner', text: '不死鸟之羽燃尽！', color: 'yellow' });
        break;

      case 'comboReaction': {
        const pitch = advanceComboPitch(nowMs, throttle, ev.comboChain ?? 1);
        comboPitchMul = Math.max(comboPitchMul ?? 1, pitch);
        switch (ev.kind) {
          case 'combust':
            pushSfx(sfx, 'sfx_explosion', nowMs, throttle);
            if ((ev.comboChain ?? 1) >= 2) {
              fx.push({ kind: 'shake', durationMs: 90, intensity: 0.003 });
            }
            break;
          case 'thermalShock':
            pushSfx(sfx, 'sfx_thermal', nowMs, throttle);
            break;
          case 'shockArc':
            pushSfx(sfx, 'sfx_zap', nowMs, throttle);
            break;
          case 'hexPlague':
            pushSfx(sfx, 'sfx_hex', nowMs, throttle);
            break;
          case 'trapChain':
            pushSfx(sfx, 'sfx_trap', nowMs, throttle);
            break;
          case 'overloadVolley':
            pushSfx(sfx, 'sfx_charge', nowMs, throttle);
            pushSfx(sfx, 'sfx_explosion', nowMs, throttle);
            fx.push({ kind: 'shake', durationMs: 130, intensity: 0.004 });
            break;
          case 'spellPulse':
            pushSfx(sfx, 'sfx_recast', nowMs, throttle);
            break;
          case 'hitShieldBreak':
            pushSfx(sfx, 'sfx_thermal', nowMs, throttle);
            break;
          case 'staggerBreak':
            pushSfx(sfx, 'sfx_crit', nowMs, throttle);
            pushSfx(sfx, 'sfx_levelup', nowMs, throttle);
            fx.push({ kind: 'shake', durationMs: 160, intensity: 0.005 });
            break;
          case 'ramCrash':
            pushSfx(sfx, 'sfx_barricade_break', nowMs, throttle);
            fx.push({ kind: 'shake', durationMs: 110, intensity: 0.0035 });
            break;
          case 'fogExpose':
            pushSfx(sfx, 'sfx_charge', nowMs, throttle);
            break;
        }
        fx.push({
          kind: 'comboReactionFx',
          reaction: ev.kind,
          pos: ev.pos,
          ...(ev.fromPos !== undefined ? { fromPos: ev.fromPos } : {}),
          ...(ev.radius !== undefined ? { radius: ev.radius } : {}),
          ...(ev.amount !== undefined ? { amount: ev.amount } : {}),
          ...(ev.comboChain !== undefined ? { comboChain: ev.comboChain } : {}),
        });
        break;
      }

      case 'battleEnded':
        pushSfx(sfx, ev.outcome.result === 'won' ? 'sfx_victory' : 'sfx_defeat', nowMs, throttle);
        break;
    }
  }

  return comboPitchMul !== undefined ? { sfx, fx, comboPitchMul } : { sfx, fx };
}
