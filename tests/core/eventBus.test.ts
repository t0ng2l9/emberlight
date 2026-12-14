import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/eventBus';

interface TestEvents {
  ping: number;
  log: string;
}

describe('EventBus', () => {
  it('delivers payloads to subscribed listeners and supports off()', () => {
    const bus = new EventBus<TestEvents>();
    const received: number[] = [];
    const fn = (n: number): void => {
      received.push(n);
    };

    bus.on('ping', fn);
    bus.emit('ping', 1);
    bus.off('ping', fn);
    bus.emit('ping', 2);

    expect(received).toEqual([1]);
  });

  it('allows unsubscribing inside a callback without skipping remaining listeners', () => {
    const bus = new EventBus<TestEvents>();
    const calls: string[] = [];

    let unsubA: () => void = () => {};
    unsubA = bus.on('log', (msg) => {
      calls.push(`A:${msg}`);
      unsubA();
    });
    bus.on('log', (msg) => {
      calls.push(`B:${msg}`);
    });
    bus.on('log', (msg) => {
      calls.push(`C:${msg}`);
    });

    bus.emit('log', 'first');
    bus.emit('log', 'second');

    expect(calls).toEqual(['A:first', 'B:first', 'C:first', 'B:second', 'C:second']);
  });

  it('clears all listeners on clear()', () => {
    const bus = new EventBus<TestEvents>();
    let count = 0;
    bus.on('ping', () => {
      count += 1;
    });
    bus.on('log', () => {
      count += 1;
    });

    bus.clear();
    bus.emit('ping', 10);
    bus.emit('log', 'x');

    expect(count).toBe(0);
  });
});
