import { describe, expect, it } from 'vitest';
import { hashSeed } from '../../src/core/hash';
import { Rng } from '../../src/core/rng';

describe('hashSeed', () => {
  it('computes deterministic FNV-1a uint32 hashes', () => {
    const a = hashSeed('battle', 'a1f0c2');
    const b = hashSeed('battle', 'a1f0c2');
    const c = hashSeed('battle', 'a1f0c3');

    expect(a).toBe(b);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffffffff);
    expect(Number.isInteger(a)).toBe(true);
    expect(a).not.toBe(c);
  });

  it('matches known FNV-1a 32-bit vector', () => {
    expect(hashSeed('')).toBe(0x811c9dc5);
    expect(hashSeed('a')).toBe(0xe40c292c);
  });
});

describe('Rng', () => {
  it('produces identical 1000-step sequences for the same seed', () => {
    const r1 = new Rng(123456);
    const r2 = new Rng(123456);
    for (let i = 0; i < 1000; i++) {
      const v1 = r1.next();
      const v2 = r2.next();
      expect(v1).toBe(v2);
      expect(v1).toBeGreaterThanOrEqual(0);
      expect(v1).toBeLessThan(1);
    }
  });

  it('restores exact sequence via getState and setState', () => {
    const r1 = new Rng(987654321);
    for (let i = 0; i < 50; i++) {
      r1.next();
    }
    const saved = r1.getState();

    const r2 = new Rng(1);
    r2.setState(saved);

    for (let i = 0; i < 100; i++) {
      expect(r2.next()).toBe(r1.next());
    }
  });

  it('supports inclusive int ranges and throws RangeError when min > max', () => {
    const rng = new Rng(42);
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const v = rng.int(-2, 2);
      expect(v).toBeGreaterThanOrEqual(-2);
      expect(v).toBeLessThanOrEqual(2);
      seen.add(v);
    }
    expect(seen).toEqual(new Set([-2, -1, 0, 1, 2]));
    expect(rng.int(5, 5)).toBe(5);
    expect(() => rng.int(5, 4)).toThrow(RangeError);
  });

  it('picks elements and throws on empty array', () => {
    const rng = new Rng(77);
    expect(() => rng.pick([])).toThrow(RangeError);

    const items = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 50; i++) {
      expect(items).toContain(rng.pick(items));
    }
  });

  it('shuffles array in place deterministically', () => {
    const r1 = new Rng(2025);
    const r2 = new Rng(2025);
    const arr1 = [1, 2, 3, 4, 5, 6, 7, 8];
    const arr2 = [1, 2, 3, 4, 5, 6, 7, 8];

    const ret = r1.shuffle(arr1);
    r2.shuffle(arr2);

    expect(ret).toBe(arr1);
    expect(arr1).toEqual(arr2);
    expect([...arr1].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('samples weighted items accurately within 0.02 tolerance and validates total weight', () => {
    const rng = new Rng(314159);
    const items = [
      { id: 'A', w: 1 },
      { id: 'B', w: 2 },
      { id: 'C', w: 7 },
    ];
    const counts: Record<string, number> = { A: 0, B: 0, C: 0 };
    const samples = 10000;

    for (let i = 0; i < samples; i++) {
      const picked = rng.weighted(items, (x) => x.w);
      counts[picked.id] = (counts[picked.id] ?? 0) + 1;
    }

    expect(Math.abs((counts.A ?? 0) / samples - 0.1)).toBeLessThan(0.02);
    expect(Math.abs((counts.B ?? 0) / samples - 0.2)).toBeLessThan(0.02);
    expect(Math.abs((counts.C ?? 0) / samples - 0.7)).toBeLessThan(0.02);

    expect(() => rng.weighted([], () => 1)).toThrow(RangeError);
    expect(() => rng.weighted(['x', 'y'], () => 0)).toThrow(RangeError);
    expect(() => rng.weighted(['x'], () => -1)).toThrow(RangeError);
  });
});
