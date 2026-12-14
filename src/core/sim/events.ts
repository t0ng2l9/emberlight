import type { SimEvent } from '../types';

export type { SimEvent };

export function emitResourceChanged(
  events: SimEvent[],
  resource: 'supplies' | 'energy' | 'charge' | 'shield',
  value: number,
  delta: number,
): void {
  if (delta === 0) return;
  events.push({
    type: 'resourceChanged',
    resource,
    value,
    delta,
  });
}
