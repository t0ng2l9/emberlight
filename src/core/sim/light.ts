import type { GameConfig } from '../config/loadConfig';
import { tileKey } from '../math';
import type {
  BattleState,
  EnemyState,
  LightLevel,
  LightState,
  SimEvent,
  TowerDef,
  TransientLight,
} from '../types';
import type { BattleMap } from './battleMap';

export const LIGHT_MAP_COLS = 20;
export const LIGHT_MAP_ROWS = 12;
export const LIGHT_GRID_SIZE = LIGHT_MAP_COLS * LIGHT_MAP_ROWS;

export const BEAM_HALF_ANGLE_DEG10 = 220; // 22.0 deg
export const BEAM_COS_HALF_1000 = 927; // round(cos(22 deg) * 1000)
export const BEAM_RANGE_TILES = 24;
export const BEAM_TURN_SPEED_DEG10 = 45; // 4.5 deg / tick = 90 deg / sec
export const BEAM_DAMAGE_MUL = 1.25;
export const BEAM_ENEMY_SPEED_MUL = 0.85;
export const FOG_DAMAGE_REDUCTION = 0.5;
export const CORE_DIM_RADIUS = 6.5;
export const CORE_BRIGHT_RADIUS = 2.6;
export const FOG_TIDE_RADIUS_STEP = 0.45;

// Precomputed deterministic integer trig tables (0..3599 tenths of a degree)
const COS1000 = new Int16Array(3600);
const SIN1000 = new Int16Array(3600);
for (let d = 0; d < 3600; d++) {
  const rad = (d * Math.PI) / 1800;
  COS1000[d] = Math.round(Math.cos(rad) * 1000);
  SIN1000[d] = Math.round(Math.sin(rad) * 1000);
}

export function normalizeDeg10(deg10: number): number {
  const r = Math.round(deg10) % 3600;
  return r < 0 ? r + 3600 : r;
}

export function angleDeg10Between(fromX: number, fromY: number, toX: number, toY: number): number {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (dx === 0 && dy === 0) return 0;
  const deg10 = Math.round((Math.atan2(dy, dx) * 1800) / Math.PI);
  return normalizeDeg10(deg10);
}

export function defaultTowerLightRadius(def: TowerDef): { dim: number; bright: number } {
  if (def.lightRadius !== undefined) {
    return { dim: def.lightRadius, bright: def.brightRadius ?? 0 };
  }
  switch (def.id) {
    case 'ember_beacon':
      return { dim: 3.6, bright: 2.0 };
    case 'flame_brazier':
      return { dim: 2.8, bright: 1.5 };
    case 'forge_cannon':
      return { dim: 2.4, bright: 0 };
    case 'spirit_lantern':
      return { dim: 2.2, bright: 0 };
    case 'storm_spire':
      return { dim: 2.0, bright: 0 };
    case 'frost_totem':
    case 'tesla_coil':
      return { dim: 1.8, bright: 0 };
    case 'arrow_tower':
      return { dim: 1.5, bright: 0 };
    default:
      return { dim: 1.2, bright: 0 };
  }
}

export function createInitialLightState(map: BattleMap): LightState {
  const coreX = map.core.col + 0.5;
  const coreY = map.core.row + 0.5;
  // Aim initial beam from lighthouse core toward map center
  const initAngle = angleDeg10Between(coreX, coreY, LIGHT_MAP_COLS / 2, LIGHT_MAP_ROWS / 2);
  const light: LightState = {
    grid: new Array<LightLevel>(LIGHT_GRID_SIZE).fill(0),
    beamAngleDeg10: initAngle,
    beamTargetDeg10: initAngle,
    beamTurnSpeedDeg10: BEAM_TURN_SPEED_DEG10,
    beamHalfAngleDeg10: BEAM_HALF_ANGLE_DEG10,
    fogTideLevel: 0,
    fogTideStepMul: 1,
    litBraziers: [],
    transientLights: [],
  };
  return light;
}

function isOccludedByRock(
  fromX: number,
  fromY: number,
  toCol: number,
  toRow: number,
  map: BattleMap,
): boolean {
  if (map.blockedTiles.size === 0) return false;
  const toX = toCol + 0.5;
  const toY = toRow + 0.5;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const steps = Math.max(2, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 2));
  for (let i = 1; i < steps; i++) {
    const sx = Math.floor(fromX + (dx * i) / steps);
    const sy = Math.floor(fromY + (dy * i) / steps);
    if (sx === toCol && sy === toRow) continue;
    if (sx === map.core.col && sy === map.core.row) continue;
    if (map.blockedTiles.has(tileKey({ col: sx, row: sy }))) {
      return true;
    }
  }
  return false;
}

const rockOcclusionCache = new WeakMap<BattleMap, Uint8Array>();

function getRockOcclusionGrid(map: BattleMap): Uint8Array {
  const cached = rockOcclusionCache.get(map);
  if (cached) return cached;
  const occ = new Uint8Array(LIGHT_GRID_SIZE);
  if (map.blockedTiles.size > 0) {
    const coreX = map.core.col + 0.5;
    const coreY = map.core.row + 0.5;
    for (let row = 0; row < LIGHT_MAP_ROWS; row++) {
      for (let col = 0; col < LIGHT_MAP_COLS; col++) {
        if (isOccludedByRock(coreX, coreY, col, row, map)) {
          occ[row * LIGHT_MAP_COLS + col] = 1;
        }
      }
    }
  }
  rockOcclusionCache.set(map, occ);
  return occ;
}

export function recomputeLightGrid(
  state: BattleState,
  map: BattleMap,
  config: GameConfig,
): void {
  const light = state.light;
  const grid = light.grid;
  const rockOcc = getRockOcclusionGrid(map);
  const shrink = light.fogTideLevel * FOG_TIDE_RADIUS_STEP * (light.fogTideStepMul ?? 1);
  const coreX = map.core.col + 0.5;
  const coreY = map.core.row + 0.5;
  const coreDimR = Math.max(3.2, CORE_DIM_RADIUS - shrink);
  const coreDimSq = coreDimR * coreDimR;
  const coreBrightR = Math.max(1.5, CORE_BRIGHT_RADIUS - shrink * 0.4);
  const coreBrightSq = coreBrightR * coreBrightR;

  const angleIdx = normalizeDeg10(light.beamAngleDeg10);
  const bCos = COS1000[angleIdx]!;
  const bSin = SIN1000[angleIdx]!;
  const beamRangeSq = BEAM_RANGE_TILES * BEAM_RANGE_TILES;
  const halfAngleDeg10 = Math.max(
    50,
    Math.min(890, Math.round(light.beamHalfAngleDeg10 ?? BEAM_HALF_ANGLE_DEG10)),
  );
  const cosHalf = COS1000[halfAngleDeg10]!;
  const cosHalfSq = cosHalf * cosHalf;

  // Gather active point light sources once per recompute
  const sources: Array<{ x: number; y: number; dimSq: number; brightSq: number }> = [];

  for (const t of state.towers) {
    if ((t.extinguishedTicks ?? 0) > 0) continue;
    const def = config.towers.get(t.defId);
    if (!def) continue;
    let rads = defaultTowerLightRadius(def);
    // CR-07 Lv3 light-expanding awakenings
    if (t.level === 3 && (t.awakening === 'A' || t.awakening === 'AB')) {
      if (t.defId === 'flame_brazier') rads = { dim: 4.5, bright: 3.0 };
      else if (t.defId === 'prism_relay') rads = { dim: 4.2, bright: 4.2 };
    }
    let extraLight = 0;
    for (const b of t.boosts) {
      if (b.effect.kind === 'towerLitBoost') {
        extraLight += b.effect.lightRadiusAdd;
      } else if (b.effect.kind === 'towerRangeAdd') {
        extraLight += b.effect.add;
      }
    }
    if (extraLight > 0) {
      rads = { dim: rads.dim + extraLight, bright: rads.bright + extraLight * 0.5 };
    }
    if (rads.dim <= 0) continue;
    const effDim = Math.max(1.1, rads.dim - shrink * 0.35);
    const effBright = rads.bright > 0 ? Math.max(0.8, rads.bright - shrink * 0.25) : 0;
    sources.push({
      x: t.tile.col + 0.5,
      y: t.tile.row + 0.5,
      dimSq: effDim * effDim,
      brightSq: effBright * effBright,
    });
  }

  for (const bk of light.litBraziers) {
    const [cs, rs] = bk.split(',');
    const bc = Number(cs);
    const br = Number(rs);
    if (!Number.isFinite(bc) || !Number.isFinite(br)) continue;
    sources.push({
      x: bc + 0.5,
      y: br + 0.5,
      dimSq: 2.8 * 2.8,
      brightSq: 1.4 * 1.4,
    });
  }

  for (const s of state.structures) {
    if (s.defId === 'ember_wall') {
      sources.push({
        x: s.tile.col + 0.5,
        y: s.tile.row + 0.5,
        dimSq: 2.0 * 2.0,
        brightSq: 0,
      });
    } else if (s.defId === 'flare_pylon' && s.remainingTicks > 0) {
      sources.push({
        x: s.tile.col + 0.5,
        y: s.tile.row + 0.5,
        dimSq: 3.0 * 3.0,
        brightSq: 1.5 * 1.5,
      });
    }
  }

  for (const tl of light.transientLights) {
    if (tl.remainingTicks <= 0) continue;
    const rSq = tl.radius * tl.radius;
    sources.push({
      x: tl.x,
      y: tl.y,
      dimSq: rSq,
      brightSq: tl.level === 2 ? rSq : 0,
    });
  }

  for (let row = 0; row < LIGHT_MAP_ROWS; row++) {
    const ty = row + 0.5;
    for (let col = 0; col < LIGHT_MAP_COLS; col++) {
      const tx = col + 0.5;
      const idx = row * LIGHT_MAP_COLS + col;
      let level: LightLevel = 0;

      // 1. Core lighthouse radial aura
      const cdx = tx - coreX;
      const cdy = ty - coreY;
      const cDistSq = cdx * cdx + cdy * cdy;
      if (cDistSq <= coreBrightSq) {
        level = 2;
      } else if (cDistSq <= coreDimSq) {
        level = 1;
      }

      // 2. Main lighthouse beam cone (integer dot product, rock-occluded)
      if (level < 2 && cDistSq > 0.01 && cDistSq <= beamRangeSq && rockOcc[idx] === 0) {
        const dot1000 = cdx * bCos + cdy * bSin;
        if (dot1000 > 0 && dot1000 * dot1000 >= cDistSq * cosHalfSq) {
          level = 2;
        }
      }

      // 3. Secondary towers, lit braziers, ember walls & transient spell lights
      if (level < 2) {
        for (let i = 0; i < sources.length; i++) {
          const src = sources[i]!;
          const dx = tx - src.x;
          const dy = ty - src.y;
          const dSq = dx * dx + dy * dy;
          if (src.brightSq > 0 && dSq <= src.brightSq) {
            level = 2;
            break;
          }
          if (dSq <= src.dimSq && level < 1) {
            level = 1;
          }
        }
      }

      grid[idx] = level;
    }
  }
}

export function stepBeamAndLights(
  state: BattleState,
  map: BattleMap,
  config: GameConfig,
  events?: SimEvent[],
): void {
  const light = state.light;
  const prevAngle = light.beamAngleDeg10;

  // Shortest-arc deterministic integer angle convergence
  let diff = normalizeDeg10(light.beamTargetDeg10) - normalizeDeg10(light.beamAngleDeg10);
  if (diff > 1800) diff -= 3600;
  if (diff < -1800) diff += 3600;
  const maxStep = Math.max(1, light.beamTurnSpeedDeg10);
  if (Math.abs(diff) <= maxStep) {
    light.beamAngleDeg10 = normalizeDeg10(light.beamTargetDeg10);
  } else {
    light.beamAngleDeg10 = normalizeDeg10(light.beamAngleDeg10 + Math.sign(diff) * maxStep);
  }

  // Decrement transient spell lights
  let lightDirty = light.beamAngleDeg10 !== prevAngle;
  for (let i = light.transientLights.length - 1; i >= 0; i--) {
    light.transientLights[i]!.remainingTicks -= 1;
    if (light.transientLights[i]!.remainingTicks <= 0) {
      light.transientLights.splice(i, 1);
      lightDirty = true;
    }
  }

  // Decrement tower extinguish timers
  for (const t of state.towers) {
    if (t.extinguishedTicks && t.extinguishedTicks > 0) {
      t.extinguishedTicks -= 1;
      if (t.extinguishedTicks === 0) {
        lightDirty = true;
      }
    }
  }

  if (lightDirty) {
    recomputeLightGrid(state, map, config);
  }

  if (events && light.beamAngleDeg10 !== prevAngle) {
    events.push({
      type: 'lightChanged',
      beamAngleDeg10: light.beamAngleDeg10,
      fogTideLevel: light.fogTideLevel,
    });
  }
}

export function addTransientLight(state: BattleState, lightItem: TransientLight): void {
  state.light.transientLights.push(lightItem);
}

export function igniteBrazierIfPresent(state: BattleState, map: BattleMap, col: number, row: number): void {
  if (map.getSpecialTile({ col, row }) !== 'brazier_slot') return;
  const key = tileKey({ col, row });
  if (!state.light.litBraziers.includes(key)) {
    state.light.litBraziers.push(key);
  }
}

export function getTileLight(state: BattleState, col: number, row: number): LightLevel {
  if (col < 0 || col >= LIGHT_MAP_COLS || row < 0 || row >= LIGHT_MAP_ROWS) return 0;
  return state.light.grid[row * LIGHT_MAP_COLS + col] ?? 0;
}

export function getPosLight(state: BattleState, x: number, y: number): LightLevel {
  const col = Math.max(0, Math.min(LIGHT_MAP_COLS - 1, Math.floor(x)));
  const row = Math.max(0, Math.min(LIGHT_MAP_ROWS - 1, Math.floor(y)));
  return getTileLight(state, col, row);
}

/**
 * CR-01: Towers can only target enemies in Dim/Bright light (>=1), OR revealed by >=1 Hex stack.
 */
export function isEnemyVisibleToTowers(state: BattleState, enemy: EnemyState): boolean {
  if (enemy.hex && enemy.hex.stacks > 0) return true;
  return getPosLight(state, enemy.pos.x, enemy.pos.y) >= 1;
}
