import { type GameConfig, resolveCard } from '../config/loadConfig';
import { dist } from '../math';
import type { BattleSim } from '../sim/battleSim';
import { angleDeg10Between, getTileLight } from '../sim/light';
import type {
  BattleOutcome,
  CardDef,
  CardTarget,
  KeeperId,
  TileCoord,
  TowerState,
  Vec2,
} from '../types';

const MAP_COLS = 20;
const MAP_ROWS = 12;
const DEFAULT_MAX_TICKS = 20 * 60 * 15;

interface CachedMapInfo {
  buildableTiles: TileCoord[];
  placeablePathTiles: Array<{ tile: TileCoord; pathHits: number; avgProgress: number }>;
  pathCenters: Array<{ x: number; y: number; progress: number }>;
}

function analyzeMap(sim: BattleSim): CachedMapInfo {
  const map = sim.map;
  const buildableTiles: TileCoord[] = [];
  const placeablePathTiles: Array<{ tile: TileCoord; pathHits: number; avgProgress: number }> = [];
  const pathCenters: Array<{ x: number; y: number; progress: number }> = [];

  for (let row = 0; row < MAP_ROWS; row++) {
    for (let col = 0; col < MAP_COLS; col++) {
      const tile = { col, row };
      if (map.isBuildable(tile)) {
        buildableTiles.push(tile);
      }
      if (map.isPlaceablePath(tile)) {
        let hits = 0;
        let sumProg = 0;
        for (let pi = 0; pi < map.spawns.length; pi++) {
          const p = map.progressOfTile(pi, tile);
          if (p !== null) {
            hits += 1;
            const len = Math.max(1, map.pathLength(pi));
            sumProg += p / len;
          }
        }
        const avgProgress = hits > 0 ? sumProg / hits : 0.5;
        placeablePathTiles.push({ tile, pathHits: Math.max(1, hits), avgProgress });
        pathCenters.push({
          x: col + 0.5,
          y: row + 0.5,
          progress: avgProgress,
        });
      }
    }
  }

  return { buildableTiles, placeablePathTiles, pathCenters };
}

function pickBestTowerTile(
  sim: BattleSim,
  config: GameConfig,
  mapInfo: CachedMapInfo,
  towerId: string,
): TileCoord | null {
  const def = config.towers.get(towerId);
  if (!def) return null;
  const occupied = new Set(sim.state.towers.map((t) => `${t.tile.col},${t.tile.row}`));
  const isAura = def.attack === 'aura';
  const auraRadius = def.aura?.radius ?? def.range;

  let bestTile: TileCoord | null = null;
  let bestScore = -1e9;

  for (const tile of mapInfo.buildableTiles) {
    if (occupied.has(`${tile.col},${tile.row}`)) continue;
    if (getTileLight(sim.state, tile.col, tile.row) < 1) continue;
    const cx = tile.col + 0.5;
    const cy = tile.row + 0.5;

    let score = 0;
    if (isAura) {
      let adjTowers = 0;
      for (const t of sim.state.towers) {
        const tDef = config.towers.get(t.defId);
        if (tDef?.attack === 'aura') continue;
        const tx = t.tile.col + 0.5;
        const ty = t.tile.row + 0.5;
        if (dist({ x: cx, y: cy }, { x: tx, y: ty }) <= auraRadius) {
          adjTowers += 1;
        }
      }
      score = adjTowers === 0 ? -15 : adjTowers * 120;
    }

    let coveredPath = 0;
    for (const pc of mapInfo.pathCenters) {
      const d = dist({ x: cx, y: cy }, { x: pc.x, y: pc.y });
      if (d <= def.range) {
        const weight = 1 + (pc.progress >= 0.25 && pc.progress <= 0.9 ? 0.45 : 0);
        coveredPath += weight;
      }
    }
    score += coveredPath * (isAura ? 0.5 : 12);

    // Anti-air towers also value coverage near flight lines & core approach
    if (def.hitsAir && !isAura) {
      const coreDist = dist({ x: cx, y: cy }, { x: sim.map.core.col + 0.5, y: sim.map.core.row + 0.5 });
      if (coreDist <= def.range + 1.5) {
        score += 24;
      }
    }

    if (towerId === 'ballista_tower') {
      let rowAlign = 0;
      let colAlign = 0;
      for (const pt of mapInfo.placeablePathTiles) {
        if (Math.abs(pt.tile.row - tile.row) <= 1) rowAlign += 1;
        if (Math.abs(pt.tile.col - tile.col) <= 1) colAlign += 1;
      }
      score += Math.max(rowAlign, colAlign) * 3;
    }

    if (!isAura) {
      for (const t of sim.state.towers) {
        const tDef = config.towers.get(t.defId);
        if (tDef?.attack === 'aura') {
          const tx = t.tile.col + 0.5;
          const ty = t.tile.row + 0.5;
          if (dist({ x: cx, y: cy }, { x: tx, y: ty }) <= (tDef.aura?.radius ?? tDef.range)) {
            score += 30;
          }
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestTile = tile;
    }
  }

  return bestTile;
}

function pickBestStructureTile(
  sim: BattleSim,
  config: GameConfig,
  mapInfo: CachedMapInfo,
  structureId: string,
): TileCoord | null {
  const def = config.structures.get(structureId);
  if (!def) return null;
  const occupied = new Set(sim.state.structures.map((s) => `${s.tile.col},${s.tile.row}`));
  const isBarricade = def.kind === 'barricade';

  let bestTile: TileCoord | null = null;
  let bestScore = -1e9;

  for (const pt of mapInfo.placeablePathTiles) {
    if (occupied.has(`${pt.tile.col},${pt.tile.row}`)) continue;
    const cx = pt.tile.col + 0.5;
    const cy = pt.tile.row + 0.5;

    let towersCovering = 0;
    for (const t of sim.state.towers) {
      const tDef = config.towers.get(t.defId);
      if (!tDef || tDef.attack === 'aura') continue;
      const tx = t.tile.col + 0.5;
      const ty = t.tile.row + 0.5;
      if (dist({ x: cx, y: cy }, { x: tx, y: ty }) <= tDef.range) {
        towersCovering += 1;
      }
    }

    let score = pt.pathHits * 20;
    if (isBarricade) {
      score += towersCovering * 28;
      score += (1 - Math.abs(pt.avgProgress - 0.6)) * 22;
    } else {
      score += towersCovering * 10;
      score += (1 - Math.abs(pt.avgProgress - 0.35)) * 18;
    }

    if (score > bestScore) {
      bestScore = score;
      bestTile = pt.tile;
    }
  }

  return bestTile;
}

function pickBestTowerTarget(sim: BattleSim, config: GameConfig): TowerState | null {
  let best: TowerState | null = null;
  let bestScore = -1;
  for (const t of sim.state.towers) {
    const def = config.towers.get(t.defId);
    if (!def || def.attack === 'aura') continue;
    const score = t.level * 30 + t.stats.damage * 0.1 + def.damage * 2;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best ?? sim.state.towers[0] ?? null;
}

function getCardEffectRadius(card: CardDef): number {
  let maxR = 2.0;
  for (const eff of card.effects) {
    if ('radius' in eff && typeof eff.radius === 'number' && eff.radius > maxR) {
      maxR = eff.radius;
    }
    if ('searchRadius' in eff && typeof eff.searchRadius === 'number' && eff.searchRadius > maxR) {
      maxR = eff.searchRadius;
    }
  }
  return maxR;
}

function pickBestSpellPoint(
  sim: BattleSim,
  config: GameConfig,
  card: CardDef,
): { pos: Vec2; value: number } | null {
  const alive = sim.state.enemies.filter((e) => e.alive && e.hp > 0 && e.burrowedTicks <= 0);
  if (alive.length === 0) return null;

  const radius = getCardEffectRadius(card);
  const isHexDetonate = card.effects.some((e) => e.kind === 'detonateHex');

  let bestPos: Vec2 | null = null;
  let bestValue = 0;

  for (const anchor of alive) {
    let val = 0;
    for (const e of alive) {
      if (dist(anchor.pos, e.pos) <= radius) {
        const def = config.enemies.get(e.defId);
        const roleMul = def?.role === 'boss' ? 4.5 : def?.role === 'elite' ? 2.5 : e.flying ? 1.8 : 1;
        const pathLen = Math.max(1, e.flying ? sim.map.flightLength(e.pathIndex) : sim.map.pathLength(e.pathIndex));
        const progFrac = e.progress / pathLen;
        const progBonus = 1 + progFrac * 1.5 + (progFrac >= 0.7 ? 2.0 : 0);
        if (isHexDetonate) {
          val += (e.hex?.stacks ?? 0) * roleMul * progBonus;
        } else {
          val += roleMul * progBonus;
        }
      }
    }
    if (val > bestValue) {
      bestValue = val;
      bestPos = { x: anchor.pos.x, y: anchor.pos.y };
    }
  }

  return bestPos ? { pos: bestPos, value: bestValue } : null;
}

function cardBuildTowerId(card: CardDef): string | null {
  for (const eff of card.effects) {
    if (eff.kind === 'buildTower') return eff.towerId;
  }
  return null;
}

function cardPlaceStructureId(card: CardDef): string | null {
  for (const eff of card.effects) {
    if (eff.kind === 'buildStructure') return eff.structureId;
  }
  return null;
}

function scoreCardPlay(
  sim: BattleSim,
  config: GameConfig,
  keeper: KeeperId,
  handIndex: number,
  mapInfo: CachedMapInfo,
): { score: number; target?: CardTarget } | null {
  const inst = sim.state.deck.hand[handIndex];
  if (!inst) return null;
  const card = resolveCard(config, inst);
  if (card.unplayable || card.type === 'curse') return null;

  const cost = sim.effectiveCardCost(handIndex);
  if (sim.state.energy < cost.energy || sim.state.supplies < cost.supplies) {
    return null;
  }

  const inWave = sim.state.phase === 'wave';
  const aliveCount = sim.state.enemies.filter(
    (e) => e.alive && e.hp > 0 && e.burrowedTicks <= 0,
  ).length;

  // Build tower
  const towerId = cardBuildTowerId(card);
  if (card.target === 'tile' && towerId) {
    const tile = pickBestTowerTile(sim, config, mapInfo, towerId);
    if (!tile) return null;
    const target: CardTarget = { kind: 'tile', col: tile.col, row: tile.row };
    if (sim.validatePlay(handIndex, target) !== null) return null;
    const tDef = config.towers.get(towerId);
    let score = 75;
    if (sim.state.towers.length < 4) score += 55;
    else if (sim.state.towers.length < 8) score += 28;
    else if (sim.state.towers.length >= 12) score -= 20;
    if (tDef?.hitsAir && sim.state.towers.length >= 2) score += 14;
    if (tDef?.attack === 'aura' && sim.state.towers.length < 2) score -= 60;
    if (keeper === 'lamplighter') score += 18;
    if (keeper === 'stormcaller' && (towerId === 'tesla_coil' || towerId === 'storm_spire')) {
      score += 22;
    }
    if (keeper === 'mistweaver' && (towerId === 'hex_obelisk' || towerId === 'spirit_lantern')) {
      score += 22;
    }
    if (keeper === 'ironwarden' && (towerId === 'ballista_tower' || towerId === 'cannon_tower')) {
      score += 22;
    }
    return { score, target };
  }

  // Place structure
  const structureId = cardPlaceStructureId(card);
  if (card.target === 'pathTile' && structureId) {
    const tile = pickBestStructureTile(sim, config, mapInfo, structureId);
    if (!tile) return null;
    const target: CardTarget = { kind: 'pathTile', col: tile.col, row: tile.row };
    if (sim.validatePlay(handIndex, target) !== null) return null;
    const sDef = config.structures.get(structureId);
    let score = 62;
    if (keeper === 'mistweaver' && sDef?.kind === 'trap') score += 28;
    if (keeper === 'ironwarden' && sDef?.kind === 'barricade') score += 30;
    if (sim.state.structures.length >= 7) score -= 30;
    return { score, target };
  }

  // Point-targeted spell
  if (card.target === 'point') {
    if (!inWave || aliveCount === 0) return null;
    const best = pickBestSpellPoint(sim, config, card);
    if (!best) return null;

    const hasHexDetonate = card.effects.some((e) => e.kind === 'detonateHex');
    if (hasHexDetonate && best.value < 2.5) return null;

    const hasShieldBash = card.effects.some((e) => e.kind === 'shieldBash');
    if (hasShieldBash && sim.state.shield <= 0) return null;

    const target: CardTarget = { kind: 'point', x: best.pos.x, y: best.pos.y };
    if (sim.validatePlay(handIndex, target) !== null) return null;

    let score = 42 + best.value * 14;
    if (keeper === 'stormcaller') score += 18;
    if (keeper === 'mistweaver' && hasHexDetonate) score += 26;
    if (keeper === 'ironwarden' && hasShieldBash) score += 20;
    if (sim.state.energy >= sim.state.energyCap - 1) score += 16;
    return { score, target };
  }

  // Tower-targeted boost/upgrade
  if (card.target === 'tower') {
    const tower = pickBestTowerTarget(sim, config);
    if (!tower) return null;
    const target: CardTarget = { kind: 'tower', uid: tower.uid };
    if (sim.validatePlay(handIndex, target) !== null) return null;
    let score = 58;
    if (card.effects.some((e) => e.kind === 'upgradeTower' || e.kind === 'setTowerLevel')) {
      score += 32;
    }
    if (keeper === 'lamplighter') score += 16;
    return { score, target };
  }

  // target === 'none'
  if (sim.validatePlay(handIndex) !== null) return null;

  const isPower = card.effects.some((e) => e.kind === 'battlePower');
  if (isPower) return { score: 98 };

  const isDamageAll = card.effects.some(
    (e) =>
      e.kind === 'damageAll' ||
      e.kind === 'applyStatusAll' ||
      e.kind === 'randomHits' ||
      e.kind === 'consumeChargeDamage' ||
      e.kind === 'chargeScaledDamageAll' ||
      e.kind === 'damageStatused' ||
      e.kind === 'detonateHex' ||
      e.kind === 'combustAll' ||
      e.kind === 'shatterFrozen' ||
      e.kind === 'detonateAllTraps' ||
      e.kind === 'sweepBeam',
  );
  if (isDamageAll) {
    if (!inWave || aliveCount === 0) return null;
    if (
      card.effects.some(
        (e) => e.kind === 'consumeChargeDamage' || e.kind === 'chargeScaledDamageAll',
      ) &&
      sim.state.charge < 2 &&
      aliveCount < 4
    ) {
      return null;
    }
    if (card.effects.some((e) => e.kind === 'detonateHex')) {
      const totalHex = sim.state.enemies.reduce(
        (s, e) => s + (e.alive && e.hp > 0 && e.burrowedTicks <= 0 ? (e.hex?.stacks ?? 0) : 0),
        0,
      );
      if (totalHex < 3) return null;
    }
    if (card.effects.some((e) => e.kind === 'combustAll')) {
      const hasBurning = sim.state.enemies.some(
        (e) =>
          e.alive && e.hp > 0 && e.burrowedTicks <= 0 && e.burn !== null && e.burn.stacks > 0,
      );
      if (!hasBurning) return null;
    }
    if (card.effects.some((e) => e.kind === 'shatterFrozen')) {
      const hasFrozen = sim.state.enemies.some(
        (e) =>
          e.alive &&
          e.hp > 0 &&
          e.burrowedTicks <= 0 &&
          (e.chill !== null || e.rootTicks > 0),
      );
      if (!hasFrozen) return null;
    }
    const detTrapEff = card.effects.find((e) => e.kind === 'detonateAllTraps');
    if (detTrapEff && detTrapEff.kind === 'detonateAllTraps') {
      const activeTraps = sim.state.structures.filter((st) => {
        const sDef = config.structures.get(st.defId);
        if (!sDef || sDef.kind !== 'trap' || !sDef.trigger) return false;
        return sDef.persistent ? st.remainingTicks > 0 : st.charges > 0;
      });
      if (activeTraps.length === 0) return null;
      const hasGroundTargetNearTrap = activeTraps.some((st) => {
        const cx = st.tile.col + 0.5;
        const cy = st.tile.row + 0.5;
        return sim.state.enemies.some(
          (e) =>
            e.alive &&
            e.hp > 0 &&
            e.burrowedTicks <= 0 &&
            !e.flying &&
            dist({ x: cx, y: cy }, e.pos) <= detTrapEff.radius,
        );
      });
      if (!hasGroundTargetNearTrap) return null;
    }
    const dmgStatusEff = card.effects.find((e) => e.kind === 'damageStatused');
    if (
      dmgStatusEff &&
      dmgStatusEff.kind === 'damageStatused' &&
      !card.effects.some((e) => e.kind === 'sweepBeam' || e.kind === 'damageAll')
    ) {
      const hasStatusTarget = sim.state.enemies.some((e) => {
        if (!e.alive || e.hp <= 0 || e.burrowedTicks > 0) return false;
        switch (dmgStatusEff.status) {
          case 'chill':
            return e.chill !== null;
          case 'burn':
            return e.burn !== null && e.burn.stacks > 0;
          case 'shock':
            return e.shockTicks > 0;
          case 'hex':
            return e.hex !== null && e.hex.stacks > 0;
          case 'root':
            return e.rootTicks > 0;
        }
      });
      if (!hasStatusTarget) return null;
    }
    let score = 50 + aliveCount * 8;
    if (keeper === 'stormcaller') score += 20;
    return { score };
  }

  if (card.effects.some((e) => e.kind === 'barricadeHeal')) {
    const damaged = sim.state.structures.some((s) => s.hp > 0 && s.hp < s.maxHp * 0.8);
    if (!damaged) return null;
    return { score: 66 };
  }

  if (card.effects.some((e) => e.kind === 'barricadeInvuln')) {
    if (!inWave || aliveCount === 0) return null;
    const hasBarricade = sim.state.structures.some((s) => s.hp > 0);
    if (!hasBarricade) return null;
    return { score: 62 };
  }

  if (card.effects.some((e) => e.kind === 'trapRecharge')) {
    const depleted = sim.state.structures.some((s) => s.charges >= 0 && s.charges <= 2);
    if (!depleted) return null;
    return { score: 68 };
  }

  if (card.effects.some((e) => e.kind === 'healCore') && sim.state.coreHp >= sim.state.maxCoreHp) {
    return null;
  }

  if (card.effects.some((e) => e.kind === 'gainSupplies' || e.kind === 'gainSuppliesPct')) {
    return { score: 74 };
  }

  if (card.effects.some((e) => e.kind === 'gainEnergy' || e.kind === 'convertCharge')) {
    if (sim.state.energy > sim.state.energyCap - 2) return null;
    return { score: 70 };
  }

  if (card.effects.some((e) => e.kind === 'drawCards' || e.kind === 'drawByType')) {
    if (sim.state.deck.hand.length >= 8) return null;
    return { score: 62 };
  }

  if (card.effects.some((e) => e.kind === 'shieldCore')) {
    if (sim.state.shield >= 35) return null;
    return { score: keeper === 'ironwarden' ? 76 : 54 };
  }

  if (card.effects.some((e) => e.kind === 'gainCharge')) {
    if (sim.state.charge >= sim.state.maxCharge) return null;
    return { score: keeper === 'stormcaller' ? 76 : 50 };
  }

  if (!inWave && card.effects.some((e) => e.kind === 'tempBuff' || e.kind === 'timedStrike')) {
    return null;
  }

  return { score: 54 };
}

export function pickAwakeningBranch(
  sim: BattleSim,
  config: GameConfig,
  keeper: KeeperId,
  tower: TowerState,
): 'A' | 'B' {
  const isBossOrEliteBattle = sim.state.totalWaves >= 4;
  const existingSameB = sim.state.towers.some(
    (t) => t.uid !== tower.uid && t.defId === tower.defId && t.level === 3 && t.awakening === 'B',
  );
  const existingSameA = sim.state.towers.some(
    (t) => t.uid !== tower.uid && t.defId === tower.defId && t.level === 3 && t.awakening === 'A',
  );

  switch (tower.defId) {
    case 'arrow_tower':
      // Volley (B) gives strong AoE + economy early; Sniper (A) shines for second tower or bright-light focus
      return !existingSameB && (sim.state.waveIndex < 2 || sim.state.towers.length < 5) ? 'B' : 'A';
    case 'cannon_tower':
      // Siege (B) shreds armor & bosses; Mortar (A) gives illumination + burn
      return isBossOrEliteBattle || keeper === 'ironwarden' ? 'B' : 'A';
    case 'frost_totem':
      // Ice Mirror (B) amplifies team damage on chilled enemies when we have >=3 towers
      return sim.state.towers.length >= 3 ? 'B' : 'A';
    case 'flame_brazier': {
      // First brazier takes Sun (A) for massive light + burn stacks; second or paired fire tower takes Nova (B)
      const otherFire = sim.state.towers.some((t) => {
        if (t.uid === tower.uid) return false;
        const d = config.towers.get(t.defId);
        return d?.element === 'fire' || d?.onHit.some((s) => s.type === 'burn');
      });
      return existingSameA || otherFire ? 'B' : 'A';
    }
    case 'tesla_coil':
      // Matrix (B) doubles chains to 6 + illuminates; Pierce (A) for second tesla
      return !existingSameB ? 'B' : 'A';
    case 'ember_beacon':
      // Network (B) expands aura & protects towers when we have a cluster; Laser (A) when sparse
      return sim.state.towers.length >= 3 ? 'B' : 'A';
    case 'forge_cannon':
      // Endless (A) sustains shield at low HP/early; Barrage (B) gives immediate 3-target burn splash
      return sim.state.coreHp < sim.state.maxCoreHp * 0.7 || sim.state.waveIndex === 0 ? 'A' : 'B';
    case 'storm_spire':
      // Monarch (A) rewards Stormcaller high charge; Field (B) is better standalone AoE
      return keeper === 'stormcaller' ? 'A' : 'B';
    case 'hex_obelisk': {
      // Chain (B) auto-detonates >=8 hex when we already have another hex applier; Night (A) stacks faster solo
      const otherHex = sim.state.towers.some((t) => {
        if (t.uid === tower.uid) return false;
        const d = config.towers.get(t.defId);
        return d?.onHit.some((s) => s.type === 'hex') ?? false;
      });
      return otherHex && !existingSameB ? 'B' : 'A';
    }
    case 'spirit_lantern':
      // Twin (B) for boss/elite DPS or second lantern; Reaper (A) for card draw
      return isBossOrEliteBattle || existingSameA ? 'B' : 'A';
    case 'ballista_tower': {
      // Stake (B) doubles damage to blocked enemies when barricades are active
      const hasBarricade = sim.state.structures.some((s) => s.hp > 0);
      return hasBarricade ? 'B' : 'A';
    }
    case 'repeater_tower': {
      // Radiant (B) shines in bright light / Lamplighter burn; Gatling (A) for raw fire rate
      const lightLvl = getTileLight(sim.state, tower.tile.col, tower.tile.row);
      return lightLvl === 2 || keeper === 'lamplighter' ? 'B' : 'A';
    }
    case 'prism_relay':
      // Beam (B) for boss armor shred; Omni (A) for wide light + 3-target
      return isBossOrEliteBattle && existingSameA ? 'B' : 'A';
    case 'beacon_mortar':
      // Salvo (B) when board already has towers; Flare (A) early for light
      return sim.state.towers.length >= 3 ? 'B' : 'A';
    case 'arc_pylon':
      // First pylon feeds charge (A); second converts charge into damage (B)
      return existingSameA ? 'B' : 'A';
    case 'dusk_censer': {
      const lightLvl = getTileLight(sim.state, tower.tile.col, tower.tile.row);
      return lightLvl === 0 ? 'A' : 'B';
    }
    case 'bastion_turret': {
      const nearbyBarricades = sim.state.structures.filter(
        (s) =>
          s.hp > 0 &&
          dist(
            { x: tower.tile.col + 0.5, y: tower.tile.row + 0.5 },
            { x: s.tile.col + 0.5, y: s.tile.row + 0.5 },
          ) <= 2.2,
      ).length;
      return nearbyBarricades >= 2 ? 'A' : 'B';
    }
    default:
      return 'A';
  }
}

function tryUpgradeTowers(sim: BattleSim, config: GameConfig, keeper: KeeperId): boolean {
  const minTowersBeforeUpgrade = keeper === 'lamplighter' ? 2 : 2;
  if (sim.state.towers.length < minTowersBeforeUpgrade) return false;

  let bestTower: TowerState | null = null;
  let bestPriority = -1;

  for (const t of sim.state.towers) {
    if (t.level >= 3) continue;
    const stats = sim.getTowerStats(t.uid);
    if (stats.upgradeCost === null || sim.state.supplies < stats.upgradeCost) continue;
    const def = config.towers.get(t.defId);
    const isAura = def?.attack === 'aura';
    const airBonus = def?.hitsAir ? 15 : 0;
    const priority = (isAura ? 12 : 50) + airBonus + t.stats.damage * 0.12 + (3 - t.level) * 18;
    if (priority > bestPriority) {
      bestPriority = priority;
      bestTower = t;
    }
  }

  if (bestTower !== null) {
    const branch =
      bestTower.level === 2 ? pickAwakeningBranch(sim, config, keeper, bestTower) : undefined;
    const res = sim.dispatch({
      type: 'upgradeTower',
      uid: bestTower.uid,
      ...(branch !== undefined ? { branch } : {}),
    });
    return res.ok;
  }
  return false;
}

function tryUseConsumables(sim: BattleSim, config: GameConfig): void {
  if (sim.state.phase !== 'wave') return;
  const alive = sim.state.enemies.filter((e) => e.alive && e.hp > 0 && e.burrowedTicks <= 0);
  if (alive.length === 0) return;

  const isBossOrElite = alive.some((e) => {
    const def = config.enemies.get(e.defId);
    return def?.role === 'boss' || def?.role === 'elite';
  });
  const lowHp = sim.state.coreHp <= sim.state.maxCoreHp * 0.55;
  const threatNearCore = alive.some(
    (e) => e.progress / Math.max(1, sim.map.pathLength(e.pathIndex)) >= 0.72,
  );

  for (let slot = 0; slot < sim.state.consumables.length; slot++) {
    const cid = sim.state.consumables[slot];
    if (!cid) continue;
    const def = config.consumables.get(cid);
    if (!def) continue;

    const isHeal = def.effects.some((e) => e.kind === 'healCore' || e.kind === 'shieldCore');
    const shouldUse =
      (isHeal && (lowHp || threatNearCore)) ||
      (!isHeal && (threatNearCore || isBossOrElite || alive.length >= 6));

    if (!shouldUse) continue;

    if (def.target === 'none') {
      sim.dispatch({ type: 'useConsumable', slot });
      return;
    }
    if (def.target === 'point') {
      const lead = alive.reduce((a, b) => (b.progress > a.progress ? b : a));
      sim.dispatch({
        type: 'useConsumable',
        slot,
        target: { kind: 'point', x: lead.pos.x, y: lead.pos.y },
      });
      return;
    }
    if (def.target === 'tower') {
      const tower = pickBestTowerTarget(sim, config);
      if (tower) {
        sim.dispatch({
          type: 'useConsumable',
          slot,
          target: { kind: 'tower', uid: tower.uid },
        });
        return;
      }
    }
  }
}

function runGreedyActions(
  sim: BattleSim,
  config: GameConfig,
  keeper: KeeperId,
  mapInfo: CachedMapInfo,
): void {
  tryUseConsumables(sim, config);

  // Always spend surplus supplies on tower upgrades first (0 energy cost, huge DPS multiplier)
  for (let u = 0; u < 6; u++) {
    if (!tryUpgradeTowers(sim, config, keeper)) break;
  }

  for (let iter = 0; iter < 14; iter++) {
    let bestIdx = -1;
    let bestScore = -1;
    let bestTarget: CardTarget | undefined;

    for (let i = 0; i < sim.state.deck.hand.length; i++) {
      const scored = scoreCardPlay(sim, config, keeper, i, mapInfo);
      if (scored && scored.score > bestScore) {
        bestScore = scored.score;
        bestIdx = i;
        bestTarget = scored.target;
      }
    }

    if (bestIdx >= 0 && bestScore >= 40) {
      const res = sim.dispatch({
        type: 'playCard',
        handIndex: bestIdx,
        ...(bestTarget !== undefined ? { target: bestTarget } : {}),
      });
      if (res.ok) {
        tryUpgradeTowers(sim, config, keeper);
        continue;
      }
    }

    if (tryUpgradeTowers(sim, config, keeper)) {
      continue;
    }

    break;
  }
}

function steerBeamForGreedy(sim: BattleSim, mapInfo: CachedMapInfo): void {
  const coreX = sim.map.core.col + 0.5;
  const coreY = sim.map.core.row + 0.5;
  const alive = sim.state.enemies.filter((e) => e.alive && e.burrowedTicks <= 0);
  if (alive.length > 0) {
    const lead = alive.reduce((a, b) => (b.progress > a.progress ? b : a));
    sim.dispatch({
      type: 'aimBeam',
      targetAngleDeg10: angleDeg10Between(coreX, coreY, lead.pos.x, lead.pos.y),
    });
    return;
  }
  // In build phase, point beam toward a mid-path chokepoint to open lit build tiles
  if (mapInfo.pathCenters.length > 0) {
    const midPt = mapInfo.pathCenters[Math.floor(mapInfo.pathCenters.length / 2)]!;
    sim.dispatch({
      type: 'aimBeam',
      targetAngleDeg10: angleDeg10Between(coreX, coreY, midPt.x, midPt.y),
    });
  }
}

export function playBattle(
  sim: BattleSim,
  policy: 'idle' | 'greedy',
  keeper: KeeperId,
  maxTicks = DEFAULT_MAX_TICKS,
  steerBeam = true,
): BattleOutcome {
  const config = sim.gameConfig;
  const mapInfo = policy === 'greedy' ? analyzeMap(sim) : null;
  let ticks = 0;

  while (ticks < maxTicks) {
    const out = sim.outcome();
    if (out) return out;

    if (sim.state.phase === 'build') {
      if (policy === 'greedy' && mapInfo) {
        if (steerBeam) steerBeamForGreedy(sim, mapInfo);
        runGreedyActions(sim, config, keeper, mapInfo);
      }
      const startRes = sim.dispatch({ type: 'startWave' });
      if (!startRes.ok) break;
    } else if (sim.state.phase === 'wave') {
      sim.step();
      ticks += 1;
      if (policy === 'greedy' && mapInfo && ticks % 6 === 0) {
        if (steerBeam) steerBeamForGreedy(sim, mapInfo);
        runGreedyActions(sim, config, keeper, mapInfo);
      }
    } else {
      break;
    }
  }

  const finalOutcome = sim.outcome();
  if (finalOutcome) return finalOutcome;

  throw new Error(`playBattle exceeded maxTicks=${maxTicks} without finishing`);
}
