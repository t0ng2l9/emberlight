import { describe, expect, it } from 'vitest';
import {
  clamp,
  dist,
  distPointToSegment,
  lerp,
  pointOnPolyline,
  polylineLength,
  tileCenter,
  tileKey,
} from '../../src/core/math';

describe('math utilities', () => {
  it('computes clamp, lerp, dist, tileCenter, tileKey', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);

    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(lerp(10, 20, 1)).toBe(20);

    expect(dist({ x: 1, y: 2 }, { x: 4, y: 6 })).toBeCloseTo(5, 8);
    expect(tileCenter({ col: 3, row: 7 })).toEqual({ x: 3.5, y: 7.5 });
    expect(tileKey({ col: 3, row: 7 })).toBe('3,7');
  });

  it('computes distPointToSegment accurately for interior, endpoints, exterior, and zero-length segment', () => {
    const a = { x: 0, y: 0 };
    const b = { x: 10, y: 0 };

    // Perpendicular projection inside segment
    expect(distPointToSegment({ x: 4, y: 3 }, a, b)).toBeCloseTo(3, 8);
    // On endpoint
    expect(distPointToSegment({ x: 0, y: 0 }, a, b)).toBeCloseTo(0, 8);
    expect(distPointToSegment({ x: 10, y: 0 }, a, b)).toBeCloseTo(0, 8);
    // Projection outside segment (before a and beyond b)
    expect(distPointToSegment({ x: -3, y: 4 }, a, b)).toBeCloseTo(5, 8);
    expect(distPointToSegment({ x: 13, y: -4 }, a, b)).toBeCloseTo(5, 8);
    // Degenerate zero-length segment
    expect(distPointToSegment({ x: 3, y: 4 }, a, a)).toBeCloseTo(5, 8);
  });

  it('computes polylineLength and pointOnPolyline with clamping at ends', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 4 },
    ];
    expect(polylineLength([])).toBe(0);
    expect(polylineLength([{ x: 1, y: 1 }])).toBe(0);
    expect(polylineLength(pts)).toBeCloseTo(7, 8);

    expect(pointOnPolyline(pts, -5)).toEqual({ x: 0, y: 0 });
    expect(pointOnPolyline(pts, 0)).toEqual({ x: 0, y: 0 });
    expect(pointOnPolyline(pts, 1.5)).toEqual({ x: 1.5, y: 0 });
    expect(pointOnPolyline(pts, 3)).toEqual({ x: 3, y: 0 });
    expect(pointOnPolyline(pts, 5)).toEqual({ x: 3, y: 2 });
    expect(pointOnPolyline(pts, 100)).toEqual({ x: 3, y: 4 });
  });
});
