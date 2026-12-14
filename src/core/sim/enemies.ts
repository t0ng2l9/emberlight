import type { GameConfig } from '../config/loadConfig';
import { TICK_MS } from '../constants';
import type { AffixId, EnemyAbility, EnemyDef, EnemyState, StatusKind, StructureState } from '../types';
import type { BattleMap } from './battleMap';
import { effectiveSlow } from './statuses';

export interface CreateEnemyParams {
  uid: number;
  def: EnemyDef;
  config: GameConfig;
  map: BattleMap;
  actIndex: number;
  floor: number;
  waveIndex: number;
  pathIndex: number;
  elite?: boolean;
  affixes?: readonly AffixId[];
  enemyHpMul?: number;
  bossHpMul?: number;
  hpMul?: number;
  progress?: number;
}

export interface MoveEnemyResult {
  leaked: boolean;
  moved: number;
}

export function isEnemyTargetable(enemy: EnemyState): boolean {
  return enemy.alive && enemy.burrowedTicks <= 0;
}

export function cloneAbility(ab: EnemyAbility): EnemyAbility {
  switch (ab.kind) {
    case 'phaseImmune':
      return ab.summon ? { ...ab, summon: { ...ab.summon } } : { ...ab };
    case 'bossPhases':
      return {
        kind: 'bossPhases',
        phases: ab.phases.map((p) => ({
          ...p,
          ...(p.summonNow ? { summonNow: { ...p.summonNow } } : {}),
          addAbilities: p.addAbilities.map(cloneAbility),
        })),
      };
    default:
      return { ...ab };
  }
}

export function createEnemy(params: CreateEnemyParams): EnemyState {
  const {
    uid,
    def,
    config,
    map,
    actIndex,
    floor,
    waveIndex,
    pathIndex,
    elite = false,
    affixes = [],
    enemyHpMul = 1,
    bossHpMul = 1,
    hpMul = 1,
    progress = 0,
  } = params;

  const act = config.acts.find((a) => a.index === actIndex);
  const actHpMul = act ? act.hpMul : 1;
  const waveBal = config.balance.waveGen;

  let baseHp: number;
  if (def.role === 'boss') {
    baseHp = def.hp * bossHpMul * hpMul;
  } else {
    baseHp =
      def.hp *
      actHpMul *
      (1 + waveBal.hpFloorGrowth * floor) *
      (1 + waveBal.hpWaveGrowth * waveIndex) *
      enemyHpMul *
      (elite ? waveBal.eliteHpMul : 1) *
      hpMul;
  }
  const maxHp = Math.max(1, Math.round(baseHp));

  let armor = def.armor;
  let speedMul = 1;
  let spellResistMul = def.spellResistMul;
  let slowResist = def.slowResist;
  let shieldPct = def.baseShieldPct ?? 0;

  const immuneSet = new Set<StatusKind>(def.statusImmune);
  const abilities: EnemyAbility[] = def.abilities.map(cloneAbility);

  for (const affixId of affixes) {
    const affix = config.affixes.get(affixId);
    if (!affix) {
      throw new Error(`Unknown affix "${affixId}"`);
    }
    armor += affix.armorAdd;
    speedMul *= affix.speedMul;
    spellResistMul *= affix.spellResistMul;
    shieldPct += affix.shieldPct;
    for (const s of affix.statusImmune) {
      immuneSet.add(s);
    }
    if (affix.slowResistSet !== undefined) {
      slowResist = affix.slowResistSet;
    }
    for (const ab of affix.addAbilities) {
      abilities.push(cloneAbility(ab));
    }
  }

  const shield = Math.round(maxHp * shieldPct);
  let hitShieldMax = 0;
  for (const ab of abilities) {
    if (ab.kind === 'hitShield') {
      hitShieldMax += ab.hits;
    }
  }
  const flying = abilities.some((ab) => ab.kind === 'flying');
  const maxLen = flying ? map.flightLength(pathIndex) : map.pathLength(pathIndex);
  const clampedProgress = Math.max(0, Math.min(progress, maxLen));
  const pos = flying
    ? map.flightPositionAt(pathIndex, clampedProgress)
    : map.positionAt(pathIndex, clampedProgress);

  return {
    uid,
    defId: def.id,
    elite,
    affixes: [...affixes],
    hp: maxHp,
    maxHp,
    shield,
    armor,
    pathIndex,
    progress: clampedProgress,
    pos,
    flying,
    alive: true,
    speedMul,
    spellResistMul,
    slowResist,
    statusImmune: Array.from(immuneSet),
    chill: null,
    burn: null,
    shockTicks: 0,
    hex: null,
    rootTicks: 0,
    burrowedTicks: 0,
    phaseImmune: null,
    blockedBy: null,
    abilities,
    abilityTimers: abilities.map(() => 0),
    phaseIndex: 0,
    splitDone: false,
    enraged: false,
    ...(hitShieldMax > 0 ? { hitShield: hitShieldMax, hitShieldMax } : {}),
  };
}

export function moveEnemy(
  enemy: EnemyState,
  def: EnemyDef,
  map: BattleMap,
  permanentChill = 0,
  globalSpeedMul = 1,
  structures: readonly StructureState[] = [],
  beamSlowMul = 1,
  posLight?: number,
): MoveEnemyResult {
  if (!enemy.alive) {
    return { leaked: false, moved: 0 };
  }

  if ((enemy.staggerTicks ?? 0) > 0) {
    return { leaked: false, moved: 0 };
  }

  if (enemy.blockedBy !== null && enemy.burrowedTicks <= 0) {
    const blocker = structures.find((s) => s.uid === enemy.blockedBy && s.hp > 0);
    if (blocker || structures.length === 0) {
      return { leaked: false, moved: 0 };
    }
    enemy.blockedBy = null;
  }

  if (enemy.rootTicks > 0) {
    return { leaked: false, moved: 0 };
  }

  const prevProgress = enemy.progress;
  const slow = effectiveSlow(enemy, permanentChill);
  const dtSec = TICK_MS / 1000;
  let terrainMul = 1;
  if (!enemy.flying && enemy.burrowedTicks <= 0) {
    const curTile = { col: Math.floor(enemy.pos.x), row: Math.floor(enemy.pos.y) };
    if (map.getSpecialTile(curTile) === 'mire') {
      terrainMul = 0.75;
    }
  }
  let abilitySpeedMul = 1;
  for (const ab of enemy.abilities) {
    if (ab.kind === 'fogStalker' && posLight !== undefined) {
      if (posLight === 0) abilitySpeedMul *= ab.darkSpeedMul;
      else if (posLight === 2) abilitySpeedMul *= ab.litSpeedMul;
    } else if (ab.kind === 'chargeRam' && !enemy.ramBroken) {
      abilitySpeedMul *= ab.speedMul;
    }
  }
  const stepDist =
    def.speed *
    dtSec *
    (1 - slow) *
    enemy.speedMul *
    abilitySpeedMul *
    globalSpeedMul *
    terrainMul *
    beamSlowMul;
  const nextProgress = prevProgress + stepDist;

  if (!enemy.flying && enemy.burrowedTicks <= 0 && structures.length > 0) {
    let bestBarricade: StructureState | null = null;
    let bestProgress = Infinity;

    for (const s of structures) {
      if (s.maxHp <= 0 || s.hp <= 0) continue;
      const bProg = map.progressOfTile(enemy.pathIndex, s.tile);
      if (bProg === null) continue;
      if (prevProgress <= bProg && nextProgress >= bProg) {
        if (bProg < bestProgress || (bProg === bestProgress && bestBarricade !== null && s.uid < bestBarricade.uid)) {
          bestProgress = bProg;
          bestBarricade = s;
        }
      }
    }

    if (bestBarricade !== null) {
      enemy.progress = bestProgress;
      enemy.blockedBy = bestBarricade.uid;
      enemy.pos = map.positionAt(enemy.pathIndex, enemy.progress);
      return {
        leaked: false,
        moved: Math.max(0, bestProgress - prevProgress),
      };
    }
  }

  enemy.progress = nextProgress;

  const totalLen = enemy.flying
    ? map.flightLength(enemy.pathIndex)
    : map.pathLength(enemy.pathIndex);

  enemy.pos = enemy.flying
    ? map.flightPositionAt(enemy.pathIndex, enemy.progress)
    : map.positionAt(enemy.pathIndex, enemy.progress);

  return {
    leaked: enemy.progress >= totalLen,
    moved: stepDist,
  };
}
