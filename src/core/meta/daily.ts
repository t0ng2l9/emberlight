import type { GameConfig } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { Rng } from '../rng';
import type { KeeperId } from '../types';

export interface DailyConfig {
  dateKey: string;
  seed: number;
  keeper: KeeperId;
  modifiers: [string, string];
}

export function formatDateKeyFromTimestamp(now: number): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

export function dailyConfig(yyyymmdd: number | string, config: GameConfig): DailyConfig {
  const dateKey = String(yyyymmdd);
  const seed = hashSeed('daily', dateKey);
  const keepers = Array.from(config.keepers.keys());
  const keeper = keepers[seed % keepers.length]!;

  const rng = new Rng(seed);
  const modIds = Array.from(config.modifiers.keys());
  rng.shuffle(modIds);
  const m1 = modIds[0]!;
  const m2 = modIds[1]!;

  return {
    dateKey,
    seed,
    keeper,
    modifiers: [m1, m2],
  };
}
