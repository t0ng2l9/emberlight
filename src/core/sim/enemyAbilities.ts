import { dist, tileCenter } from '../math';
import type { Rng } from '../rng';
import type { EnemyId, EnemyState, SimEvent, TowerState } from '../types';
import type { BattleMap } from './battleMap';
import { cloneAbility } from './enemies';

export interface SpawnRequest {
  enemyId: EnemyId;
  count: number;
  pathIndex: number;
  progress: number;
  spawnWave?: number;
}

export interface AbilityTickContext {
  enemies: EnemyState[];
  towers: TowerState[];
  map: BattleMap;
  rng: Rng;
  posLight?: number;
  isBoss?: boolean;
}

const CHANNEL_DEFAULT_TICKS = 50;

export function tryInterruptChanneling(
  enemy: EnemyState,
  events: SimEvent[],
  isBoss = false,
): boolean {
  if (!enemy.alive || !enemy.channeling) return false;
  if ((enemy.staggerImmuneTicks ?? 0) > 0) return false;
  const idx = enemy.channeling.abilityIndex;
  if (idx >= 0 && idx < enemy.abilityTimers.length) {
    enemy.abilityTimers[idx] = 0;
  }
  enemy.channeling = undefined;
  const staggerDur = isBoss ? 30 : 40;
  enemy.staggerTicks = Math.max(enemy.staggerTicks ?? 0, staggerDur);
  enemy.staggerVulnMul = Math.max(enemy.staggerVulnMul ?? 1, 1.4);
  if (isBoss) {
    enemy.staggerImmuneTicks = 60;
  }
  events.push({
    type: 'comboReaction',
    kind: 'staggerBreak',
    pos: { x: enemy.pos.x, y: enemy.pos.y },
    comboChain: 2,
  });
  return true;
}

export function tryBreakChargeRam(enemy: EnemyState, events: SimEvent[]): boolean {
  if (!enemy.alive || enemy.ramBroken) return false;
  const ram = enemy.abilities.find((a) => a.kind === 'chargeRam');
  if (!ram || ram.kind !== 'chargeRam') return false;
  enemy.ramBroken = true;
  enemy.staggerTicks = Math.max(enemy.staggerTicks ?? 0, ram.interruptStunTicks);
  enemy.staggerVulnMul = Math.max(enemy.staggerVulnMul ?? 1, ram.interruptVulnMul);
  events.push({
    type: 'comboReaction',
    kind: 'ramCrash',
    pos: { x: enemy.pos.x, y: enemy.pos.y },
    comboChain: 1,
  });
  return true;
}

export interface AbilityTickResult {
  spawns: SpawnRequest[];
  events: SimEvent[];
}

export function isTowerFortified(tower: TowerState): boolean {
  if (
    tower.defId === 'bastion_turret' &&
    tower.level === 3 &&
    (tower.awakening === 'A' || tower.awakening === 'AB')
  ) {
    return true;
  }
  return tower.boosts.some(
    (b) =>
      b.effect.kind === 'towerFortify' ||
      (b.effect.kind === 'towerDarkSight' && b.effect.fortify === true),
  );
}

export function tickEnemyAbilities(
  enemy: EnemyState,
  ctx: AbilityTickContext,
): AbilityTickResult {
  const spawns: SpawnRequest[] = [];
  const events: SimEvent[] = [];

  if (!enemy.alive) {
    return { spawns, events };
  }

  // Burrowed enemies pause all ability & channel timers and cannot channel underground
  if (enemy.burrowedTicks > 0) {
    enemy.channeling = undefined;
    return { spawns, events };
  }

  // Keep fogStalker litExposed synchronized with light field even while staggered
  if (ctx.posLight !== undefined && enemy.abilities.some((a) => a.kind === 'fogStalker')) {
    if (ctx.posLight === 2) {
      if (!enemy.litExposed) {
        enemy.litExposed = true;
        events.push({
          type: 'comboReaction',
          kind: 'fogExpose',
          pos: { x: enemy.pos.x, y: enemy.pos.y },
          comboChain: 1,
        });
      }
    } else {
      enemy.litExposed = false;
    }
  }

  // Staggered enemies cannot cast or advance ability cooldowns (staggerImmuneTicks pauses until stagger ends)
  if ((enemy.staggerTicks ?? 0) > 0) {
    enemy.staggerTicks = (enemy.staggerTicks ?? 1) - 1;
    if (enemy.staggerTicks <= 0) {
      enemy.staggerTicks = 0;
      enemy.staggerVulnMul = undefined;
    }
    return { spawns, events };
  }

  if ((enemy.staggerImmuneTicks ?? 0) > 0) {
    enemy.staggerImmuneTicks = (enemy.staggerImmuneTicks ?? 1) - 1;
  }

  // Ensure abilityTimers matches abilities length
  while (enemy.abilityTimers.length < enemy.abilities.length) {
    enemy.abilityTimers.push(0);
  }

  const initialCount = enemy.abilities.length;
  const hpPct = enemy.maxHp > 0 ? enemy.hp / enemy.maxHp : 0;
  const canChannelCast = enemy.elite || Boolean(ctx.isBoss);

  const advanceChanneledAbility = (
    abilityIndex: number,
    abilityKind: EnemyState['abilities'][number]['kind'],
    everyTicks: number,
    explicitChannelTicks?: number,
  ): boolean => {
    const chTicks = explicitChannelTicks ?? (canChannelCast ? CHANNEL_DEFAULT_TICKS : 0);
    const next = (enemy.abilityTimers[abilityIndex] ?? 0) + 1;
    if (chTicks > 0 && everyTicks > chTicks) {
      const windupStart = everyTicks - chTicks;
      // Pause other channeled abilities at everyTicks - chTicks while another ability channels
      if (
        next >= windupStart &&
        enemy.channeling !== undefined &&
        enemy.channeling.abilityIndex !== abilityIndex
      ) {
        enemy.abilityTimers[abilityIndex] = windupStart;
        return false;
      }
      if (next >= everyTicks) {
        if (enemy.channeling?.abilityIndex === abilityIndex) {
          enemy.channeling = undefined;
        }
        enemy.abilityTimers[abilityIndex] = 0;
        return true;
      }
      enemy.abilityTimers[abilityIndex] = next;
      if (next >= windupStart) {
        enemy.channeling = {
          abilityIndex,
          abilityKind,
          ticksLeft: everyTicks - next,
          totalTicks: chTicks,
        };
      }
      return false;
    }
    if (next >= everyTicks) {
      enemy.abilityTimers[abilityIndex] = 0;
      return true;
    }
    enemy.abilityTimers[abilityIndex] = next;
    return false;
  };

  for (let i = 0; i < enemy.abilities.length; i++) {
    const ab = enemy.abilities[i]!;
    const isNewlyAdded = i >= initialCount;

    switch (ab.kind) {
      case 'flying':
      case 'onDeathSpawn':
      case 'sporeCloud':
      case 'hitShield':
      case 'chargeRam':
        break;

      case 'fogStalker': {
        if (ctx.posLight === undefined) break;
        if (ctx.posLight === 2) {
          enemy.abilityTimers[i] = 0;
        } else if (ctx.posLight === 0 && ab.darkShieldPer40 > 0) {
          const next = (enemy.abilityTimers[i] ?? 0) + 1;
          if (next >= 40) {
            enemy.abilityTimers[i] = 0;
            enemy.shield = Math.min(enemy.maxHp, enemy.shield + ab.darkShieldPer40);
          } else {
            enemy.abilityTimers[i] = next;
          }
        }
        break;
      }

      case 'backlineAnchor': {
        if (isNewlyAdded) break;
        if (
          advanceChanneledAbility(
            i,
            'backlineAnchor',
            ab.everyTicks,
            ab.channelTicks ?? CHANNEL_DEFAULT_TICKS,
          )
        ) {
          for (const other of ctx.enemies) {
            if (!other.alive || other.uid === enemy.uid) continue;
            if (dist(enemy.pos, other.pos) <= ab.buffRadius) {
              if (ab.shieldPct > 0) {
                const sh = Math.max(4, Math.round(other.maxHp * ab.shieldPct));
                other.shield = Math.max(other.shield, sh);
              }
              if (ab.healPct > 0) {
                const healAmt = Math.max(1, Math.round(other.maxHp * ab.healPct));
                const beforeHp = other.hp;
                other.hp = Math.min(other.maxHp, other.hp + healAmt);
                const gained = other.hp - beforeHp;
                if (gained > 0) {
                  events.push({
                    type: 'enemyHealed',
                    uid: other.uid,
                    amount: gained,
                    pos: { x: other.pos.x, y: other.pos.y },
                  });
                }
              }
            }
          }
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'backlineAnchor',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            radius: ab.buffRadius,
          });
        }
        break;
      }

      case 'summon': {
        if (isNewlyAdded) break;
        if (advanceChanneledAbility(i, 'summon', ab.everyTicks)) {
          spawns.push({
            enemyId: ab.enemy,
            count: ab.count,
            pathIndex: enemy.pathIndex,
            progress: enemy.progress,
            ...(enemy.spawnWave !== undefined ? { spawnWave: enemy.spawnWave } : {}),
          });
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'summon',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
          });
        }
        break;
      }

      case 'healAura': {
        if (isNewlyAdded) break;
        if (advanceChanneledAbility(i, 'healAura', ab.everyTicks)) {
          const includeSelf = ab.includeSelf ?? false;
          for (const other of ctx.enemies) {
            if (!other.alive) continue;
            if (!includeSelf && other.uid === enemy.uid) continue;
            if (dist(enemy.pos, other.pos) <= ab.radius) {
              const healAmt = Math.max(1, Math.round(other.maxHp * ab.pct));
              const beforeHp = other.hp;
              other.hp = Math.min(other.maxHp, other.hp + healAmt);
              const gained = other.hp - beforeHp;
              if (gained > 0) {
                events.push({
                  type: 'enemyHealed',
                  uid: other.uid,
                  amount: gained,
                  pos: { x: other.pos.x, y: other.pos.y },
                });
              }
            }
          }
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'healAura',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            radius: ab.radius,
          });
        }
        break;
      }

      case 'shieldAura': {
        if (isNewlyAdded) break;
        if (advanceChanneledAbility(i, 'shieldAura', ab.everyTicks)) {
          for (const other of ctx.enemies) {
            if (!other.alive) continue;
            if (!ab.includeSelf && other.uid === enemy.uid) continue;
            if (dist(enemy.pos, other.pos) <= ab.radius) {
              // Overwrite with max instead of unbounded stacking
              other.shield = Math.max(other.shield, ab.amount);
            }
          }
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'shieldAura',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            radius: ab.radius,
          });
        }
        break;
      }

      case 'burrow': {
        if (isNewlyAdded) break;
        if (enemy.burrowedTicks > 0) {
          break;
        }
        const next = (enemy.abilityTimers[i] ?? 0) + 1;
        if (next >= ab.everyTicks) {
          enemy.abilityTimers[i] = 0;
          enemy.burrowedTicks = ab.durationTicks;
          enemy.blockedBy = null;
          enemy.channeling = undefined;
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'burrow',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
          });
          return { spawns, events };
        } else {
          enemy.abilityTimers[i] = next;
        }
        break;
      }

      case 'blink': {
        if (isNewlyAdded) break;
        const next = (enemy.abilityTimers[i] ?? 0) + 1;
        if (next >= ab.everyTicks) {
          enemy.abilityTimers[i] = 0;
          const totalLen = enemy.flying
            ? ctx.map.flightLength(enemy.pathIndex)
            : ctx.map.pathLength(enemy.pathIndex);
          const maxBlinkProgress = Math.max(0, totalLen - 0.1);
          if (enemy.progress < maxBlinkProgress) {
            enemy.progress = Math.min(enemy.progress + ab.distance, maxBlinkProgress);
          }
          enemy.blockedBy = null;
          enemy.pos = enemy.flying
            ? ctx.map.flightPositionAt(enemy.pathIndex, enemy.progress)
            : ctx.map.positionAt(enemy.pathIndex, enemy.progress);
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'blink',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
          });
        } else {
          enemy.abilityTimers[i] = next;
        }
        break;
      }

      case 'disableTowers': {
        if (isNewlyAdded) break;
        if (advanceChanneledAbility(i, 'disableTowers', ab.everyTicks)) {
          const eligible = ctx.towers.filter((t) => !isTowerFortified(t));
          const chosen: TowerState[] = [];

          if (ab.selection === 'nearest') {
            eligible.sort((a, b) => {
              const da = dist(enemy.pos, tileCenter(a.tile));
              const db = dist(enemy.pos, tileCenter(b.tile));
              if (da !== db) return da - db;
              return a.uid - b.uid;
            });
            for (let k = 0; k < Math.min(ab.count, eligible.length); k++) {
              chosen.push(eligible[k]!);
            }
          } else {
            const pool = [...eligible].sort((a, b) => a.uid - b.uid);
            const picks = Math.min(ab.count, pool.length);
            for (let k = 0; k < picks; k++) {
              const idx = ctx.rng.int(0, pool.length - 1);
              chosen.push(pool.splice(idx, 1)[0]!);
            }
          }

          const targetPositions: Array<{ x: number; y: number }> = [];
          for (const tower of chosen) {
            tower.disabledTicks = Math.max(tower.disabledTicks, ab.durationTicks);
            tower.disabledTotalTicks = Math.max(tower.disabledTotalTicks ?? 0, tower.disabledTicks);
            targetPositions.push(tileCenter(tower.tile));
            events.push({
              type: 'towerDisabled',
              uid: tower.uid,
              ticks: ab.durationTicks,
            });
          }

          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'disableTowers',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            targetPositions,
          });
        }
        break;
      }

      case 'splitAtHp': {
        if (!enemy.splitDone && hpPct <= ab.thresholdPct) {
          enemy.splitDone = true;
          spawns.push({
            enemyId: ab.enemy,
            count: ab.count,
            pathIndex: enemy.pathIndex,
            progress: enemy.progress,
            ...(enemy.spawnWave !== undefined ? { spawnWave: enemy.spawnWave } : {}),
          });
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'splitAtHp',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
          });
        }
        break;
      }

      case 'phaseImmune': {
        if (isNewlyAdded) break;
        const next = (enemy.abilityTimers[i] ?? 0) + 1;
        if (next >= ab.everyTicks) {
          enemy.abilityTimers[i] = 0;
          enemy.phaseImmune = { element: ab.element, ticks: ab.durationTicks };
          if (ab.summon) {
            spawns.push({
              enemyId: ab.summon.enemy,
              count: ab.summon.count,
              pathIndex: enemy.pathIndex,
              progress: enemy.progress,
              ...(enemy.spawnWave !== undefined ? { spawnWave: enemy.spawnWave } : {}),
            });
          }
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'phaseImmune',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
            element: ab.element,
          });
        } else {
          enemy.abilityTimers[i] = next;
        }
        break;
      }

      case 'regen': {
        if (isNewlyAdded) break;
        const next = (enemy.abilityTimers[i] ?? 0) + 1;
        if (next >= ab.everyTicks) {
          enemy.abilityTimers[i] = 0;
          const healAmt = Math.max(1, Math.round(enemy.maxHp * ab.pct));
          const beforeHp = enemy.hp;
          enemy.hp = Math.min(enemy.maxHp, enemy.hp + healAmt);
          const gained = enemy.hp - beforeHp;
          if (gained > 0) {
            events.push({
              type: 'enemyHealed',
              uid: enemy.uid,
              amount: gained,
              pos: { x: enemy.pos.x, y: enemy.pos.y },
            });
          }
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'regen',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
          });
        } else {
          enemy.abilityTimers[i] = next;
        }
        break;
      }

      case 'enrage': {
        if (!enemy.enraged && hpPct <= ab.thresholdPct) {
          enemy.enraged = true;
          enemy.speedMul *= ab.speedMul;
          events.push({
            type: 'enemyAbility',
            uid: enemy.uid,
            ability: 'enrage',
            pos: { x: enemy.pos.x, y: enemy.pos.y },
          });
        }
        break;
      }

      case 'bossPhases': {
        while (enemy.phaseIndex < ab.phases.length) {
          const phase = ab.phases[enemy.phaseIndex]!;
          if (hpPct > phase.atHpPct) {
            break;
          }
          const prevPhaseSpeedMul =
            enemy.phaseIndex > 0 ? ab.phases[enemy.phaseIndex - 1]!.speedMul : 1;
          enemy.phaseIndex += 1;
          enemy.speedMul *= phase.speedMul / Math.max(0.01, prevPhaseSpeedMul);
          if (phase.spellResistMul !== undefined) {
            enemy.spellResistMul = phase.spellResistMul;
          }
          if (phase.summonNow) {
            spawns.push({
              enemyId: phase.summonNow.enemy,
              count: phase.summonNow.count,
              pathIndex: enemy.pathIndex,
              progress: enemy.progress,
              ...(enemy.spawnWave !== undefined ? { spawnWave: enemy.spawnWave } : {}),
            });
          }
          for (const added of phase.addAbilities) {
            enemy.abilities.push(cloneAbility(added));
            enemy.abilityTimers.push(0);
          }
          events.push({
            type: 'bossPhase',
            uid: enemy.uid,
            phaseIndex: enemy.phaseIndex,
          });
        }
        break;
      }
    }
  }

  return { spawns, events };
}

export function triggerEnemyDeathAbilities(
  enemy: EnemyState,
  towers: TowerState[],
): AbilityTickResult {
  const spawns: SpawnRequest[] = [];
  const events: SimEvent[] = [];

  for (const ab of enemy.abilities) {
    if (ab.kind === 'onDeathSpawn') {
      spawns.push({
        enemyId: ab.enemy,
        count: ab.count,
        pathIndex: enemy.pathIndex,
        progress: enemy.progress,
        ...(enemy.spawnWave !== undefined ? { spawnWave: enemy.spawnWave } : {}),
      });
      events.push({
        type: 'enemyAbility',
        uid: enemy.uid,
        ability: 'onDeathSpawn',
        pos: { x: enemy.pos.x, y: enemy.pos.y },
      });
    } else if (ab.kind === 'sporeCloud') {
      for (const tower of towers) {
        if (dist(enemy.pos, tileCenter(tower.tile)) <= ab.radius) {
          if (tower.sporeDebuff) {
            tower.sporeDebuff = {
              cooldownMul: Math.max(tower.sporeDebuff.cooldownMul, ab.cooldownMul),
              ticks: Math.max(tower.sporeDebuff.ticks, ab.durationTicks),
            };
          } else {
            tower.sporeDebuff = {
              cooldownMul: ab.cooldownMul,
              ticks: ab.durationTicks,
            };
          }
        }
      }
      events.push({
        type: 'enemyAbility',
        uid: enemy.uid,
        ability: 'sporeCloud',
        pos: { x: enemy.pos.x, y: enemy.pos.y },
        radius: ab.radius,
      });
    }
  }

  return { spawns, events };
}

export function tickTowerDebuffs(towers: TowerState[]): void {
  for (const tower of towers) {
    if (tower.disabledTicks > 0) {
      tower.disabledTicks -= 1;
      if (tower.disabledTicks <= 0) {
        tower.disabledTotalTicks = 0;
      }
    }
    if (tower.sporeDebuff) {
      tower.sporeDebuff.ticks -= 1;
      if (tower.sporeDebuff.ticks <= 0) {
        tower.sporeDebuff = null;
      }
    }
  }
}
