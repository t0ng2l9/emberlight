import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BGM_KEYS, buildAssetManifest, SFX_KEYS } from '../../src/render/assets/manifest';

describe('Asset manifest completeness & uniqueness', () => {
  const config = loadGameConfig();
  const manifest = buildAssetManifest(config);

  it('contains all towers, structures, enemies, cards, relics, consumables, achievements, and audio with no duplicate keys', () => {
    const spriteKeys = manifest.sprites.map((s) => s.key);
    expect(new Set(spriteKeys).size).toBe(spriteKeys.length);

    const audioKeys = manifest.audio.map((a) => a.key);
    expect(new Set(audioKeys).size).toBe(audioKeys.length);

    const byKey = new Map(manifest.sprites.map((s) => [s.key, s]));

    // 17 towers (12 core + prism_relay + 4 keeper signature towers, 24x24 Scheme A)
    expect(config.towers.size).toBe(17);
    for (const t of config.towers.values()) {
      const entry = byKey.get(t.spriteKey);
      expect(entry).toBeDefined();
      expect(entry!.frames).toBe(3);
      expect(entry!.frameWidth).toBe(24);
      expect(entry!.frameHeight).toBe(24);
    }

    // 10 structures (9 core + flare_pylon, 24x24 Scheme A)
    expect(config.structures.size).toBe(10);
    for (const s of config.structures.values()) {
      const entry = byKey.get(s.spriteKey);
      expect(entry).toBeDefined();
      expect(entry!.frames).toBe(2);
      expect(entry!.frameWidth).toBe(24);
      expect(entry!.frameHeight).toBe(24);
    }

    // 35 enemies (20x20 normal / 40x40 boss Scheme A)
    expect(config.enemies.size).toBe(35);
    for (const e of config.enemies.values()) {
      const entry = byKey.get(e.spriteKey);
      expect(entry).toBeDefined();
      expect(entry!.frames).toBe(4);
      const expectedDim = e.role === 'boss' || e.size >= 32 ? 40 : 20;
      expect(entry!.frameWidth).toBe(expectedDim);
      expect(entry!.frameHeight).toBe(expectedDim);
    }

    // 99 cards, 47 relics, 12 consumables, 40 achievements, 4 portraits
    expect(byKey.get('card_icons')?.frames).toBe(99);
    expect(byKey.get('relic_icons')?.frames).toBe(47);
    expect(byKey.get('consumable_icons')?.frames).toBe(12);
    expect(byKey.get('achievement_icons')?.frames).toBe(40);
    expect(byKey.get('keeper_portraits')?.frames).toBe(4);
    expect(byKey.get('node_icons')?.frames).toBe(8);
    expect(byKey.get('ui_icons')?.frames).toBe(14);
    expect(byKey.get('status_icons')?.frames).toBe(6);

    // All SFX + BGM keys present
    expect(SFX_KEYS.length).toBe(37);
    expect(BGM_KEYS.length).toBe(8);
    expect(manifest.audio.length).toBe(SFX_KEYS.length + BGM_KEYS.length);
  });
});
