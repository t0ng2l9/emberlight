import { describe, expect, it } from 'vitest';
import { ConfigError, loadGameConfig, resolveCard } from '../../src/core/config/loadConfig';
import { buildPrologueBattleInit } from '../../src/core/meta/battleInit';
import { BattleSim } from '../../src/core/sim/battleSim';
import cardsJson from '../../src/data/cards.json';
import mapsJson from '../../src/data/maps.json';
import unlocksJson from '../../src/data/unlocks.json';

describe('loadGameConfig', () => {
  it('loads all 18 data files with exact expected counts', () => {
    const cfg = loadGameConfig();

    expect(cfg.keepers.size).toBe(4);
    expect(cfg.cards.size).toBe(99);
    expect(cfg.towers.size).toBe(17);
    expect(cfg.structures.size).toBe(10);
    expect(cfg.enemies.size).toBe(35);
    expect(cfg.affixes.size).toBe(9);
    expect(cfg.maps.size).toBe(23);
    expect(cfg.acts.length).toBe(4);
    expect(cfg.relics.size).toBe(47);
    expect(cfg.powers.size).toBe(8);
    expect(cfg.consumables.size).toBe(12);
    expect(cfg.events.size).toBe(18);
    expect(cfg.ascension.length).toBe(20);
    expect(cfg.unlocks.length).toBe(19);
    expect(cfg.achievements.length).toBe(40);
    expect(cfg.modifiers.size).toBe(13);
    expect(cfg.battleModifiers.size).toBe(6);
    expect(cfg.prologue.battles.length).toBe(1);
  });

  it('resolves upgraded cards and rejects upgrading curses', () => {
    const cfg = loadGameConfig();
    const base = resolveCard(cfg, 'fireball');
    expect(base.isUpgraded).toBe(false);
    expect(base.effects[0]).toEqual({ kind: 'areaDamage', damage: 30, element: 'fire', radius: 1.2 });

    const upg = resolveCard(cfg, 'fireball+');
    expect(upg.isUpgraded).toBe(true);
    expect(upg.effects[0]).toEqual({ kind: 'areaDamage', damage: 42, element: 'fire', radius: 1.5 });

    expect(() => resolveCard(cfg, 'curse_dread+')).toThrow(ConfigError);
  });

  it('rejects unknown towerId with path info', () => {
    const badCards = structuredClone(cardsJson);
    badCards[0]!.effects = [{ kind: 'buildTower', towerId: 'nonexistent_tower' }];

    try {
      loadGameConfig({ cards: badCards });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('cards[0].effects[0].towerId'))).toBe(true);
    }
  });

  it('allows multi-word card names up to 24 characters and rejects names exceeding 24 characters', () => {
    const okCards = structuredClone(cardsJson);
    okCards[0]!.name = '余烬守望箭塔';
    expect(() => loadGameConfig({ cards: okCards })).not.toThrow();

    const badCards = structuredClone(cardsJson);
    badCards[0]!.name = '超长卡牌名称测试超过二十四个字符限制的非法名称二十六';

    try {
      loadGameConfig({ cards: badCards });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('cards[0].name'))).toBe(true);
    }
  });

  it('rejects diagonal path segment in map with path info', () => {
    const badMaps = structuredClone(mapsJson);
    badMaps[0]!.paths[0]![1] = { col: 5, row: 4 };

    try {
      loadGameConfig({ maps: badMaps });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('maps[0].paths[0]'))).toBe(true);
    }
  });

  it('rejects rock overlapping path tile with path info', () => {
    const badMaps = structuredClone(mapsJson);
    badMaps[0]!.blocked[0] = { col: 3, row: 5 }; // on a1_m1 P0:(0,5)->(6,5)

    try {
      loadGameConfig({ maps: badMaps });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('maps[0].blocked[0]'))).toBe(true);
    }
  });

  it('rejects unknown extra fields via strict zod schemas', () => {
    const badCards = structuredClone(cardsJson) as Array<Record<string, unknown>>;
    badCards[0]!.extraBogusField = 123;

    try {
      loadGameConfig({ cards: badCards });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('cards.0'))).toBe(true);
    }
  });

  it('rejects bidirectional unlock mismatch with path info', () => {
    const badUnlocks = structuredClone(unlocksJson);
    badUnlocks[0]!.tokens = badUnlocks[0]!.tokens.filter((t) => t !== 'card:thermal_core');

    try {
      loadGameConfig({ unlocks: badUnlocks });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('unlocks') && m.includes('card:thermal_core'))).toBe(true);
    }
  });

  it('rejects duplicate iconFrame with path info', () => {
    const badCards = structuredClone(cardsJson);
    badCards[1]!.iconFrame = 0;

    try {
      loadGameConfig({ cards: badCards });
      expect.fail('Expected ConfigError');
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      const err = e as ConfigError;
      expect(err.issues.some((m) => m.includes('cards[1].iconFrame'))).toBe(true);
    }
  });

  it('starts prologue battle with deterministic combo hand and boosted supplies', () => {
    const cfg = loadGameConfig();
    const init = buildPrologueBattleInit(cfg, 0);
    const sim = new BattleSim(cfg, init);
    expect(sim.state.deck.hand).toEqual([
      'arrow_tower',
      'frost_totem',
      'fireball',
      'flare_pylon_card',
      'field_repair',
    ]);
    expect(sim.state.supplies).toBeGreaterThanOrEqual(60);
  });
});
