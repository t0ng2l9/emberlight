import type { KeeperId } from './types';

function readViteBuildTarget(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return env?.VITE_BUILD_TARGET ?? 'full';
  } catch {
    return 'full';
  }
}

export const BUILD_TARGET: 'full' | 'demo' =
  readViteBuildTarget() === 'demo' ? 'demo' : 'full';

export const IS_DEMO_BUILD = BUILD_TARGET === 'demo';
export const DEMO_MAX_ACT = 1;
export const DEMO_KEEPERS: readonly KeeperId[] = ['lamplighter', 'stormcaller'];

export function isKeeperAllowedInBuild(keeper: KeeperId, target: 'full' | 'demo' = BUILD_TARGET): boolean {
  if (target !== 'demo') return true;
  return DEMO_KEEPERS.includes(keeper);
}

export function maxActForBuild(target: 'full' | 'demo' = BUILD_TARGET): number {
  return target === 'demo' ? DEMO_MAX_ACT : 4;
}
