import type { TileCoord, Vec2 } from './types';

export function clamp(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distPointToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

export function tileCenter(t: TileCoord): Vec2 {
  return { x: t.col + 0.5, y: t.row + 0.5 };
}

export function tileKey(t: TileCoord): string {
  return `${t.col},${t.row}`;
}

export function polylineLength(pts: readonly Vec2[]): number {
  if (pts.length < 2) {
    return 0;
  }
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += dist(pts[i] as Vec2, pts[i + 1] as Vec2);
  }
  return total;
}

export function pointOnPolyline(pts: readonly Vec2[], distance: number): Vec2 {
  if (pts.length === 0) {
    throw new RangeError('Polyline must contain at least one point');
  }
  const first = pts[0] as Vec2;
  if (pts.length === 1 || distance <= 0) {
    return { x: first.x, y: first.y };
  }

  let remaining = distance;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i] as Vec2;
    const b = pts[i + 1] as Vec2;
    const segLen = dist(a, b);
    if (segLen === 0) {
      continue;
    }
    if (remaining <= segLen) {
      const t = remaining / segLen;
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
    }
    remaining -= segLen;
  }

  const last = pts[pts.length - 1] as Vec2;
  return { x: last.x, y: last.y };
}
