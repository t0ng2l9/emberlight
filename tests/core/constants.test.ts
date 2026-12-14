import { describe, expect, it } from 'vitest';
import {
  CURRENT_SAVE_VERSION,
  LEGACY_V1_KEY,
  PROFILE_BACKUP_KEY,
  PROFILE_INCOMPATIBLE_KEY,
  PROFILE_KEY,
  TICK_MS,
  TICKS_PER_SEC,
} from '../../src/core/constants';
import {
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_COLS,
  MAP_H,
  MAP_ROWS,
  MAP_W,
  MAP_X,
  MAP_Y,
  TILE,
  tileCenterToScreen,
  tileToScreen,
  worldToScreen,
} from '../../src/render/layout';
import {
  PALETTE_HEX,
  PALETTE_NUM,
  paletteColor,
  paletteNumber,
  type PaletteName,
} from '../../src/render/palette';
import { computeZoom } from '../../src/render/zoom';

describe('core constants', () => {
  it('defines exact simulation timing and save keys', () => {
    expect(TICK_MS).toBe(50);
    expect(TICKS_PER_SEC).toBe(20);
    expect(TICK_MS * TICKS_PER_SEC).toBe(1000);
    expect(CURRENT_SAVE_VERSION).toBe(3);
    expect(PROFILE_KEY).toBe('emberlight.profile');
    expect(PROFILE_BACKUP_KEY).toBe('emberlight.profile.bak');
    expect(PROFILE_INCOMPATIBLE_KEY).toBe('emberlight.profile.incompatible');
    expect(LEGACY_V1_KEY).toBe('emberlight.save');
  });
});

describe('computeZoom', () => {
  it('computes pure integer scaling for 640x360 target resolutions (CR-02)', () => {
    expect(computeZoom(1280, 720)).toBe(2);
    expect(computeZoom(1280, 800)).toBe(2);
    expect(computeZoom(1920, 1080)).toBe(3);
    expect(computeZoom(2560, 1440)).toBe(4);
    expect(computeZoom(3840, 2160)).toBe(6);
    expect(computeZoom(300, 200)).toBe(1);
  });

  it('handles exact multiples and zero/negative inputs safely', () => {
    expect(computeZoom(640, 360)).toBe(1);
    expect(computeZoom(1280, 720)).toBe(2);
    expect(computeZoom(1920, 1080)).toBe(3);
    expect(computeZoom(0, 0)).toBe(1);
  });
});

describe('Sweetie-16 palette', () => {
  it('contains all 16 colors with matching hex and numeric values', () => {
    const names = Object.keys(PALETTE_HEX) as PaletteName[];
    expect(names).toHaveLength(16);
    expect(Object.keys(PALETTE_NUM)).toHaveLength(16);

    for (const name of names) {
      const hex = PALETTE_HEX[name];
      const num = PALETTE_NUM[name];
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(Number.parseInt(hex.slice(1), 16)).toBe(num);
      expect(paletteColor(name)).toBe(hex);
      expect(paletteNumber(name)).toBe(num);
    }
  });

  it('throws on unknown palette color name', () => {
    expect(() => paletteColor('magenta')).toThrow(/Unknown palette color/);
    expect(() => paletteNumber('magenta')).toThrow(/Unknown palette color/);
  });
});

describe('render layout constants and coordinate helpers', () => {
  it('matches 640x360 base resolution, TILE=24, and >=70% battlefield width (CR-02)', () => {
    expect(GAME_WIDTH).toBe(640);
    expect(GAME_HEIGHT).toBe(360);
    expect(TILE).toBe(24);
    expect(MAP_W).toBe(MAP_COLS * TILE);
    expect(MAP_H).toBe(MAP_ROWS * TILE);
    expect(MAP_W / GAME_WIDTH).toBeGreaterThanOrEqual(0.7);
    expect(tileToScreen(0, 0)).toEqual({ x: MAP_X, y: MAP_Y });
    expect(tileCenterToScreen(0, 0)).toEqual({ x: MAP_X + 12, y: MAP_Y + 12 });
    expect(worldToScreen(0.5, 0.5)).toEqual({ x: MAP_X + 12, y: MAP_Y + 12 });
  });
});
