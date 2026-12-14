import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleMap } from '../../src/core/sim/battleMap';
import { createEnemy } from '../../src/core/sim/enemies';
import { createEmptyBattleStats } from '../../src/core/sim/stats';
import type { SimEvent } from '../../src/core/types';
import {
  collectWaveThreatLabels,
  formatAbilityLabel,
  formatEnemyTooltip,
} from '../../src/render/battle/enemyLabels';
import {
  createEventMapperThrottle,
  mapSimEventsToFeedback,
} from '../../src/render/battle/eventMapper';

describe('eventMapper', () => {
  it('maps every SimEvent variant without throwing and produces expected SFX/FX', () => {
    const allEvents: SimEvent[] = [
      { type: 'waveStarted', waveIndex: 0, total: 5 },
      { type: 'waveCleared', waveIndex: 0, bonusSupplies: 12 },
      {
        type: 'enemySpawned',
        uid: 1,
        defId: 'fog_leviathan',
        pos: { x: 1, y: 1 },
        boss: true,
        elite: false,
        flying: false,
        affixes: [],
      },
      {
        type: 'enemyDamaged',
        uid: 1,
        amount: 20,
        shieldAbsorbed: 5,
        element: 'fire',
        crit: true,
        pos: { x: 2, y: 2 },
        source: 'tower',
      },
      { type: 'enemyKilled', uid: 1, defId: 'wisp', pos: { x: 2, y: 2 }, supplies: 3 },
      { type: 'enemyLeaked', uid: 2, coreDamage: 1 },
      { type: 'enemyAbility', uid: 1, ability: 'blink', pos: { x: 3, y: 3 } },
      { type: 'bossPhase', uid: 1, phaseIndex: 1 },
      { type: 'statusApplied', uid: 1, status: 'hex' },
      { type: 'towerFired', towerUid: 10, defId: 'cannon_tower', from: { x: 1, y: 1 }, targets: [{ x: 2, y: 2 }] },
      { type: 'towerBuilt', uid: 10, defId: 'arrow_tower', tile: { col: 1, row: 1 } },
      { type: 'towerUpgraded', uid: 10, level: 2 },
      { type: 'towerSold', uid: 10, refund: 20 },
      { type: 'towerBoosted', uid: 10, cardId: 'sharpen' },
      { type: 'towerDisabled', uid: 10, ticks: 40 },
      { type: 'structurePlaced', uid: 20, defId: 'spike_trap', tile: { col: 3, row: 3 } },
      { type: 'structureTriggered', uid: 20, targetUid: 1 },
      { type: 'structureDamaged', uid: 21, hp: 40 },
      { type: 'structureRemoved', uid: 21, reason: 'destroyed' },
      { type: 'cardPlayed', card: 'fireball' },
      { type: 'spellCast', card: 'fireball', pos: { x: 4, y: 4 }, radius: 1.5, element: 'fire' },
      { type: 'consumableUsed', id: 'pot_heal', slot: 0 },
      { type: 'cardDrawn', card: 'arrow_tower' },
      { type: 'resourceChanged', resource: 'charge', value: 3, delta: 1 },
      { type: 'coreDamaged', hp: 40, amount: 5, absorbed: 2 },
      { type: 'coreHealed', hp: 45, amount: 5 },
      { type: 'hookTriggered', sourceId: 'relic:oil_flask' },
      { type: 'phoenixRevive', hp: 25 },
      {
        type: 'battleEnded',
        outcome: {
          result: 'won',
          coreHp: 45,
          consumables: [null, null, null],
          phoenixUsed: false,
          embersPenalty: 0,
          killedBy: null,
          enemiesSeen: ['wisp'],
          stats: createEmptyBattleStats(),
        },
      },
    ];

    const mapped = mapSimEventsToFeedback(allEvents, 1000);
    expect(mapped.sfx).toContain('sfx_wave_start');
    expect(mapped.sfx).toContain('sfx_crit');
    expect(mapped.sfx).toContain('sfx_trap');
    expect(mapped.sfx).toContain('sfx_barricade_break');
    expect(mapped.sfx).toContain('sfx_charge');
    expect(mapped.sfx).toContain('sfx_relic');
    expect(mapped.sfx).toContain('sfx_victory');
    expect(mapped.fx.some((f) => f.kind === 'bossPhaseSlowMo')).toBe(true);
    expect(mapped.fx.some((f) => f.kind === 'phoenixReviveFx')).toBe(true);
    expect(mapped.fx.some((f) => f.kind === 'damageNumber')).toBe(true);
    expect(mapped.fx).toContainEqual({ kind: 'structureTriggerFx', uid: 20, targetUid: 1 });
  });

  it('throttles high-frequency SFX within cooldown window', () => {
    const throttle = createEventMapperThrottle();
    const hitEvent: SimEvent = {
      type: 'enemyDamaged',
      uid: 1,
      amount: 5,
      shieldAbsorbed: 0,
      element: 'physical',
      crit: false,
      pos: { x: 1, y: 1 },
      source: 'tower',
    };

    const r1 = mapSimEventsToFeedback([hitEvent], 100, throttle);
    const r2 = mapSimEventsToFeedback([hitEvent], 120, throttle);
    const r3 = mapSimEventsToFeedback([hitEvent], 200, throttle);

    expect(r1.sfx).toEqual(['sfx_hit']);
    expect(r2.sfx).toEqual([]);
    expect(r3.sfx).toEqual(['sfx_hit']);
  });

  it('maps thermal shock reactions to a dedicated sfx + fx (big flourish only for spells)', () => {
    const base: SimEvent = {
      type: 'enemyDamaged',
      uid: 7,
      amount: 45,
      shieldAbsorbed: 0,
      element: 'fire',
      crit: false,
      pos: { x: 5, y: 5 },
      source: 'spell',
      reaction: 'thermalShock',
    };
    const spell = mapSimEventsToFeedback([base], 1000);
    expect(spell.sfx).toContain('sfx_thermal');
    const spellFx = spell.fx.find((f) => f.kind === 'thermalShock');
    expect(spellFx && spellFx.kind === 'thermalShock' && spellFx.big).toBe(true);

    const tower = mapSimEventsToFeedback([{ ...base, source: 'tower' } as SimEvent], 2000);
    const towerFx = tower.fx.find((f) => f.kind === 'thermalShock');
    expect(towerFx && towerFx.kind === 'thermalShock' && towerFx.big).toBe(false);

    const plain = mapSimEventsToFeedback(
      [{ ...base, reaction: undefined } as SimEvent],
      3000,
    );
    expect(plain.sfx).not.toContain('sfx_thermal');
    expect(plain.fx.some((f) => f.kind === 'thermalShock')).toBe(false);
  });

  it('maps enemy abilities (including phaseImmune banner, sporeCloud radius, disableTowers targets), enemyImmune, and enemyHealed', () => {
    const events: SimEvent[] = [
      { type: 'enemyAbility', uid: 1, ability: 'phaseImmune', pos: { x: 2, y: 3 }, element: 'fire' },
      { type: 'enemyAbility', uid: 2, ability: 'sporeCloud', pos: { x: 4, y: 5 }, radius: 2.0 },
      {
        type: 'enemyAbility',
        uid: 3,
        ability: 'disableTowers',
        pos: { x: 5, y: 5 },
        targetPositions: [{ x: 6.5, y: 4.5 }],
      },
      { type: 'enemyAbility', uid: 4, ability: 'enrage', pos: { x: 3, y: 3 } },
      { type: 'enemyImmune', uid: 1, element: 'fire', pos: { x: 2, y: 3 } },
      { type: 'enemyHealed', uid: 5, amount: 18, pos: { x: 1, y: 2 } },
    ];
    const mapped = mapSimEventsToFeedback(events, 5000);
    expect(mapped.sfx).toContain('sfx_shield');
    expect(mapped.sfx).toContain('sfx_hex');
    expect(mapped.sfx).toContain('sfx_disable');
    expect(mapped.sfx).toContain('sfx_boss_warn');
    expect(mapped.fx.some((f) => f.kind === 'banner' && f.text === '免疫·火')).toBe(true);
    expect(mapped.fx.some((f) => f.kind === 'enemyAbilityFx' && f.ability === 'sporeCloud' && f.radius === 2.0)).toBe(true);
    expect(
      mapped.fx.some(
        (f) => f.kind === 'enemyAbilityFx' && f.ability === 'disableTowers' && f.targetPositions?.length === 1,
      ),
    ).toBe(true);
    expect(mapped.fx.some((f) => f.kind === 'enemyImmuneText' && f.element === 'fire')).toBe(true);
    expect(mapped.fx.some((f) => f.kind === 'enemyHealText' && f.amount === 18)).toBe(true);
  });

  it('formats enemy ability labels, Chinese affix names, phaseImmune tooltip, and wave threat summaries', () => {
    const cfg = loadGameConfig();
    const map = new BattleMap(cfg.maps.get('a1_m1')!, false);

    expect(
      formatAbilityLabel({
        kind: 'disableTowers',
        everyTicks: 160,
        count: 1,
        durationTicks: 60,
        selection: 'nearest',
      }),
    ).toBe('每 8s 封 1 塔 3s');
    expect(
      formatAbilityLabel({
        kind: 'splitAtHp',
        thresholdPct: 0.5,
        enemy: 'splitter',
        count: 2,
      }),
    ).toBe('<50% 分裂 2 只');

    const colossus = createEnemy({
      uid: 42,
      def: cfg.enemies.get('frost_colossus')!,
      config: cfg,
      map,
      actIndex: 2,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      elite: true,
      affixes: ['swift', 'warded'],
    });
    colossus.phaseImmune = { element: 'fire', ticks: 60 };

    const tip = formatEnemyTooltip(colossus, cfg);
    expect(tip.body).toContain('迅捷');
    expect(tip.body).toContain('魔抗');
    expect(tip.body).not.toContain('swift');
    expect(tip.body).toContain('免疫·火');
    expect(tip.body).toContain('技能:');

    const threats = collectWaveThreatLabels(
      {
        groups: [
          { enemy: 'extinguisher', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 },
        ],
      },
      cfg,
    );
    expect(threats).toContain('封塔');
    expect(threats).toContain('免疫·火');
  });

  it('preserves structure uid on structureTriggerFx and maps comboReaction variants with escalating pitch', () => {
    const throttle = createEventMapperThrottle();
    const events: SimEvent[] = [
      { type: 'structureTriggered', uid: 101, targetUid: 7 },
      { type: 'structureTriggered', uid: 202, targetUid: 8 },
      {
        type: 'comboReaction',
        kind: 'combust',
        pos: { x: 4, y: 5 },
        radius: 1.5,
        comboChain: 2,
      },
      {
        type: 'comboReaction',
        kind: 'staggerBreak',
        pos: { x: 6, y: 5 },
        comboChain: 1,
      },
      {
        type: 'comboReaction',
        kind: 'overloadVolley',
        pos: { x: 7, y: 5 },
        comboChain: 1,
      },
      {
        type: 'comboReaction',
        kind: 'shockArc',
        fromPos: { x: 3, y: 5 },
        pos: { x: 4, y: 5 },
      },
      {
        type: 'comboReaction',
        kind: 'trapChain',
        fromPos: { x: 5, y: 5 },
        pos: { x: 6, y: 5 },
      },
      {
        type: 'comboReaction',
        kind: 'hitShieldBreak',
        pos: { x: 5, y: 6 },
      },
      {
        type: 'comboReaction',
        kind: 'ramCrash',
        pos: { x: 6, y: 6 },
      },
      {
        type: 'comboReaction',
        kind: 'fogExpose',
        pos: { x: 7, y: 6 },
      },
    ];

    const mapped = mapSimEventsToFeedback(events, 1000, throttle);
    const triggers = mapped.fx.filter((f) => f.kind === 'structureTriggerFx');
    expect(triggers).toEqual([
      { kind: 'structureTriggerFx', uid: 101, targetUid: 7 },
      { kind: 'structureTriggerFx', uid: 202, targetUid: 8 },
    ]);
    expect(mapped.comboPitchMul).toBeGreaterThan(1.0);
    expect(mapped.sfx).toContain('sfx_trap');
    expect(mapped.sfx).toContain('sfx_explosion');
    expect(mapped.sfx).toContain('sfx_crit');
    expect(mapped.sfx).toContain('sfx_levelup');
    expect(mapped.sfx).toContain('sfx_charge');
    expect(mapped.sfx).toContain('sfx_zap');
    expect(mapped.sfx).toContain('sfx_thermal');
    expect(mapped.sfx).toContain('sfx_barricade_break');
    expect(
      mapped.fx.some(
        (f) => f.kind === 'comboReactionFx' && f.reaction === 'staggerBreak' && f.comboChain === 1,
      ),
    ).toBe(true);
    expect(
      mapped.fx.some(
        (f) =>
          f.kind === 'comboReactionFx' &&
          f.reaction === 'shockArc' &&
          f.fromPos?.x === 3 &&
          f.pos.x === 4,
      ),
    ).toBe(true);
  });
});
