import { dist, pointOnPolyline, polylineLength, tileCenter, tileKey } from '../math';
import type { MapDef, SpecialTileDef, SpecialTileKind, TileCoord, Vec2 } from '../types';

const MAP_COLS = 20;
const MAP_ROWS = 12;

function mirrorCoord(t: TileCoord, mirrored: boolean): TileCoord {
  return mirrored ? { col: MAP_COLS - 1 - t.col, row: t.row } : { col: t.col, row: t.row };
}

export class BattleMap {
  readonly def: MapDef;
  readonly mirrored: boolean;
  readonly paths: TileCoord[][];
  readonly blocked: TileCoord[];
  readonly pathTiles: ReadonlySet<string>;
  readonly blockedTiles: ReadonlySet<string>;
  readonly specialTiles: SpecialTileDef[];
  readonly core: TileCoord;
  readonly spawns: TileCoord[];

  private readonly specialTileMap = new Map<string, SpecialTileKind>();

  private readonly pathCenters: Vec2[][];
  private readonly pathLengths: number[];
  private readonly flightLines: Array<[Vec2, Vec2]>;
  private readonly flightLengths: number[];
  private readonly spawnKeys: Set<string>;
  private readonly coreKey: string;

  constructor(def: MapDef, mirrored: boolean) {
    this.def = def;
    this.mirrored = mirrored;
    this.paths = def.paths.map((path) => path.map((pt) => mirrorCoord(pt, mirrored)));
    this.blocked = def.blocked.map((pt) => mirrorCoord(pt, mirrored));

    const pathSet = new Set<string>();
    for (const path of this.paths) {
      for (let i = 0; i < path.length; i++) {
        const cur = path[i]!;
        if (i === 0) {
          pathSet.add(tileKey(cur));
          continue;
        }
        const prev = path[i - 1]!;
        const dc = Math.sign(cur.col - prev.col);
        const dr = Math.sign(cur.row - prev.row);
        let c = prev.col + dc;
        let r = prev.row + dr;
        while (true) {
          pathSet.add(tileKey({ col: c, row: r }));
          if (c === cur.col && r === cur.row) {
            break;
          }
          c += dc;
          r += dr;
        }
      }
    }
    this.pathTiles = pathSet;

    const blockedSet = new Set<string>();
    for (const rock of this.blocked) {
      blockedSet.add(tileKey(rock));
    }
    this.blockedTiles = blockedSet;

    const firstPath = this.paths[0];
    if (!firstPath || firstPath.length < 2) {
      throw new RangeError(`Map "${def.id}" must contain at least one path with >= 2 waypoints`);
    }
    const corePt = firstPath[firstPath.length - 1]!;
    this.core = { col: corePt.col, row: corePt.row };
    this.coreKey = tileKey(this.core);

    this.spawns = this.paths.map((p) => {
      const s = p[0]!;
      return { col: s.col, row: s.row };
    });
    this.spawnKeys = new Set(this.spawns.map((s) => tileKey(s)));

    this.pathCenters = this.paths.map((path) => path.map((pt) => tileCenter(pt)));
    this.pathLengths = this.pathCenters.map((pts) => polylineLength(pts));

    const coreCenter = tileCenter(this.core);
    this.flightLines = this.spawns.map((sp) => [tileCenter(sp), coreCenter]);
    this.flightLengths = this.flightLines.map(([a, b]) => dist(a, b));

    this.specialTiles = (def.specialTiles ?? []).map((st) => ({
      ...mirrorCoord({ col: st.col, row: st.row }, mirrored),
      kind: st.kind,
    }));
    for (const st of this.specialTiles) {
      this.specialTileMap.set(tileKey(st), st.kind);
    }
  }

  getSpecialTile(t: TileCoord): SpecialTileKind | null {
    return this.specialTileMap.get(tileKey(t)) ?? null;
  }

  inBounds(t: TileCoord): boolean {
    return (
      Number.isInteger(t.col) &&
      Number.isInteger(t.row) &&
      t.col >= 0 &&
      t.col < MAP_COLS &&
      t.row >= 0 &&
      t.row < MAP_ROWS
    );
  }

  isBuildable(t: TileCoord): boolean {
    if (!this.inBounds(t)) {
      return false;
    }
    const k = tileKey(t);
    return !this.pathTiles.has(k) && !this.blockedTiles.has(k);
  }

  isPlaceablePath(t: TileCoord): boolean {
    if (!this.inBounds(t)) {
      return false;
    }
    const k = tileKey(t);
    return this.pathTiles.has(k) && !this.spawnKeys.has(k) && k !== this.coreKey;
  }

  pathLength(i: number): number {
    const len = this.pathLengths[i];
    if (len === undefined) {
      throw new RangeError(`Invalid path index ${i}`);
    }
    return len;
  }

  positionAt(i: number, progress: number): Vec2 {
    const pts = this.pathCenters[i];
    if (!pts) {
      throw new RangeError(`Invalid path index ${i}`);
    }
    return pointOnPolyline(pts, progress);
  }

  flightLength(i: number): number {
    const len = this.flightLengths[i];
    if (len === undefined) {
      throw new RangeError(`Invalid path index ${i}`);
    }
    return len;
  }

  flightPositionAt(i: number, progress: number): Vec2 {
    const line = this.flightLines[i];
    if (!line) {
      throw new RangeError(`Invalid path index ${i}`);
    }
    return pointOnPolyline(line, progress);
  }

  progressOfTile(i: number, t: TileCoord): number | null {
    const path = this.paths[i];
    if (!path) {
      throw new RangeError(`Invalid path index ${i}`);
    }
    if (!this.inBounds(t)) {
      return null;
    }

    let acc = 0;
    for (let w = 0; w < path.length - 1; w++) {
      const a = path[w]!;
      const b = path[w + 1]!;
      const segLen = Math.abs(b.col - a.col) + Math.abs(b.row - a.row);
      const minC = Math.min(a.col, b.col);
      const maxC = Math.max(a.col, b.col);
      const minR = Math.min(a.row, b.row);
      const maxR = Math.max(a.row, b.row);

      if (t.col >= minC && t.col <= maxC && t.row >= minR && t.row <= maxR) {
        return acc + Math.abs(t.col - a.col) + Math.abs(t.row - a.row);
      }
      acc += segLen;
    }

    return null;
  }
}
