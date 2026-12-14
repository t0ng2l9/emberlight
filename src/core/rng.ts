export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min: number, maxIncl: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(maxIncl) || min > maxIncl) {
      throw new RangeError(`Invalid integer range [${min}, ${maxIncl}]`);
    }
    return min + Math.floor(this.next() * (maxIncl - min + 1));
  }

  pick<T>(a: readonly T[]): T {
    if (a.length === 0) {
      throw new RangeError('Cannot pick from an empty array');
    }
    const idx = this.int(0, a.length - 1);
    return a[idx] as T;
  }

  shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      const tmp = a[i] as T;
      a[i] = a[j] as T;
      a[j] = tmp;
    }
    return a;
  }

  weighted<T>(items: readonly T[], weight: (t: T) => number): T {
    if (items.length === 0) {
      throw new RangeError('Cannot pick weighted item from an empty array');
    }

    const weights: number[] = new Array<number>(items.length);
    let total = 0;
    for (let i = 0; i < items.length; i++) {
      const w = weight(items[i] as T);
      if (!Number.isFinite(w) || w < 0) {
        throw new RangeError(`Invalid weight ${w} at index ${i}`);
      }
      weights[i] = w;
      total += w;
    }

    if (total <= 0) {
      throw new RangeError(`Total weight must be positive, got ${total}`);
    }

    let roll = this.next() * total;
    let lastPositiveIndex = 0;
    for (let i = 0; i < items.length; i++) {
      const w = weights[i] as number;
      if (w > 0) {
        lastPositiveIndex = i;
      }
      roll -= w;
      if (roll < 0) {
        return items[i] as T;
      }
    }

    return items[lastPositiveIndex] as T;
  }

  getState(): number {
    return this.state >>> 0;
  }

  setState(s: number): void {
    this.state = s >>> 0;
  }
}
