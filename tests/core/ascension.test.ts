import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import {
  formatAscensionCompactSummary,
  getAscensionEffects,
  getAscensionTierList,
  summarizeAscensionModifiers,
} from '../../src/core/meta/ascension';
import { computeSortedHandOrder, sortHandInPlace } from '../../src/core/sim/deck';
import { computeBossHpMul } from '../../src/core/sim/hooks';
import type { CardInstance } from '../../src/core/types';

describe('Ascension A1-A20 cumulative progression & summary helpers', () => {
  const cfg = loadGameConfig();

  it('orders A1-A20 strictly 1..20 with monotonic dependency constraints', () => {
    const levels = cfg.ascension.map((a) => a.level);
    expect(levels).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));

    const firstLevelOf = (kind: string): number => {
      const hit = cfg.ascension.find((a) => a.effects.some((e) => e.kind === kind));
      return hit ? hit.level : 999;
    };

    // Core combat pressure arrives before extra elite frequency (no positive-EV A1)
    expect(firstLevelOf('enemyHpMul')).toBe(1);
    expect(firstLevelOf('enemySpeedMul')).toBeLessThan(firstLevelOf('eliteWeightMul'));
    expect(firstLevelOf('eliteAffixAdd')).toBeLessThan(firstLevelOf('eliteWeightMul'));
    // Tactical pause narrows before being disabled
    expect(firstLevelOf('tacticalPausePerWave')).toBeLessThan(firstLevelOf('noTacticalPause'));
    // A13 uses curse_rust, A20 includes doubleBossAct3 + bossHpMul
    const a13 = cfg.ascension.find((a) => a.level === 13)!;
    expect(a13.effects).toContainEqual({ kind: 'startCurse', card: 'curse_rust' });
    const a20 = cfg.ascension.find((a) => a.level === 20)!;
    expect(a20.effects).toContainEqual({ kind: 'doubleBossAct3' });
    expect(a20.effects.some((e) => e.kind === 'bossHpMul')).toBe(true);
  });

  it('aggregates multiplicative bossHpMul and pause override cleanly in cumulative summary', () => {
    expect(summarizeAscensionModifiers(cfg, 0)).toEqual([]);
    expect(formatAscensionCompactSummary(cfg, 0)).toBe('');

    const sum14 = summarizeAscensionModifiers(cfg, 14).map((e) => e.label);
    expect(sum14).toContain('敌血×1.10');
    expect(sum14).toContain('诅咒「锈蚀」');
    expect(sum14).toContain('暂停限1次/波');
    expect(sum14).not.toContain('禁战术暂停');

    const sum15 = summarizeAscensionModifiers(cfg, 15).map((e) => e.label);
    expect(sum15).toContain('Boss血×1.29');

    const sum20 = summarizeAscensionModifiers(cfg, 20).map((e) => e.label);
    expect(sum20).toContain('Boss血×1.42');
    expect(sum20).toContain('禁战术暂停');
    expect(sum20).not.toContain('暂停限1次/波');
    expect(sum20).toContain('3章双Boss');

    // Verify exact cumulative boss HP multiplier matches sim hook computation
    const bossMul20 = computeBossHpMul([
      { sourceId: 'asc20', effects: getAscensionEffects(cfg, 20) },
    ]);
    expect(bossMul20).toBeCloseTo(1.12 * 1.15 * 1.1, 5);

    const tiers = getAscensionTierList(cfg, 8);
    expect(tiers).toHaveLength(20);
    expect(tiers.filter((t) => t.active)).toHaveLength(8);
  });

  it('sorts battle hand deterministically by card type (tower -> boost -> spell -> trap -> barricade -> curse) then cost', () => {
    const hand: CardInstance[] = [
      'curse_rust',
      'fireball',
      'spike_trap',
      'wood_barricade',
      'arrow_tower',
      'thermal_core',
      'repeater_tower',
      'gold_rush',
    ];
    const order = computeSortedHandOrder(hand, cfg);
    expect(order).toHaveLength(hand.length);

    const changed = sortHandInPlace(hand, cfg);
    expect(changed).toBe(true);
    // Already sorted on second call
    expect(sortHandInPlace(hand, cfg)).toBe(false);

    const types = hand.map((id) => cfg.cards.get(id)?.type);
    expect(types).toEqual([
      'tower',
      'tower',
      'boost',
      'spell',
      'spell',
      'trap',
      'barricade',
      'curse',
    ]);
    // Lower energy spell ('gold_rush' cost 1) precedes higher energy spell ('fireball' cost 2)
    expect(hand.indexOf('gold_rush')).toBeLessThan(hand.indexOf('fireball'));
  });
});
