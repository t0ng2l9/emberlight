import { describe, expect, it } from 'vitest';
import {
  computeViewportMetrics,
  LANDSCAPE_BACKING_HEIGHT,
  LANDSCAPE_BACKING_WIDTH,
  PORTRAIT_BACKING_HEIGHT,
  PORTRAIT_BACKING_WIDTH,
  PORTRAIT_UI_HEIGHT,
  PORTRAIT_UI_WIDTH,
  resolveLayoutMode,
} from '../../src/render/viewport';

describe('responsive dual-orientation viewport metrics', () => {
  it('selects portrait for phone portrait screens and landscape for desktop/landscape screens', () => {
    expect(resolveLayoutMode(375, 667)).toBe('portrait');
    expect(resolveLayoutMode(390, 664)).toBe('portrait');
    expect(resolveLayoutMode(430, 932)).toBe('portrait');
    expect(resolveLayoutMode(360, 740)).toBe('portrait');

    expect(resolveLayoutMode(667, 320)).toBe('landscape');
    expect(resolveLayoutMode(780, 330)).toBe('landscape');
    expect(resolveLayoutMode(844, 390)).toBe('landscape');
    expect(resolveLayoutMode(1280, 720)).toBe('landscape');
    expect(resolveLayoutMode(1920, 1080)).toBe('landscape');
    expect(resolveLayoutMode(1024, 1024)).toBe('landscape');
  });

  it('fits mobile landscape viewports (<360px tall or <640px wide) with zero clipping', () => {
    const mobileLandscapes: Array<[number, number]> = [
      [667, 320], // iPhone SE landscape w/ Safari chrome
      [780, 330], // Android Chrome landscape w/ bar
      [844, 390], // iPhone 15 fullscreen landscape
      [568, 280], // Compact landscape
    ];
    for (const [w, h] of mobileLandscapes) {
      const m = computeViewportMetrics(w, h);
      expect(m.mode).toBe('landscape');
      expect(m.backingWidth).toBe(LANDSCAPE_BACKING_WIDTH);
      expect(m.backingHeight).toBe(LANDSCAPE_BACKING_HEIGHT);
      expect(m.cssWidth).toBeLessThanOrEqual(w);
      expect(m.cssHeight).toBeLessThanOrEqual(h);
      // Either width or height fills >= 95% of the limiting dimension
      const fillRatio = Math.max(m.cssWidth / w, m.cssHeight / h);
      expect(fillRatio).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('switches phone portrait screens to 540x960 UI / 1080x1920 backing with zero clipping', () => {
    const phonePortraits: Array<[number, number]> = [
      [375, 667], // iPhone SE
      [390, 664], // iPhone 15 Safari
      [390, 844], // iPhone 15 PWA
      [430, 932], // iPhone 15 Pro Max
      [360, 740], // Android compact
    ];
    for (const [w, h] of phonePortraits) {
      const m = computeViewportMetrics(w, h);
      expect(m.mode).toBe('portrait');
      expect(m.uiWidth).toBe(PORTRAIT_UI_WIDTH);
      expect(m.uiHeight).toBe(PORTRAIT_UI_HEIGHT);
      expect(m.backingWidth).toBe(PORTRAIT_BACKING_WIDTH);
      expect(m.backingHeight).toBe(PORTRAIT_BACKING_HEIGHT);
      expect(m.cssWidth).toBeLessThanOrEqual(w);
      expect(m.cssHeight).toBeLessThanOrEqual(h);
      const fillRatio = Math.max(m.cssWidth / w, m.cssHeight / h);
      expect(fillRatio).toBeGreaterThanOrEqual(0.95);
    }
  });

  it('preserves exact integer scaling on standard desktop & Steam Deck resolutions', () => {
    const d720 = computeViewportMetrics(1280, 720);
    expect(d720.mode).toBe('landscape');
    expect(d720.displayZoom).toBe(2);
    expect(d720.cssWidth).toBe(1280);
    expect(d720.cssHeight).toBe(720);

    const deck = computeViewportMetrics(1280, 800);
    expect(deck.displayZoom).toBe(2);

    const d1080 = computeViewportMetrics(1920, 1080);
    expect(d1080.displayZoom).toBe(3);
    expect(d1080.cssWidth).toBe(1920);
    expect(d1080.cssHeight).toBe(1080);

    const d1440 = computeViewportMetrics(2560, 1440);
    expect(d1440.displayZoom).toBe(4);

    const d4k = computeViewportMetrics(3840, 2160);
    expect(d4k.displayZoom).toBe(6);

    // High-DPI laptop browser window (1280x590) smoothly fits without collapsing to 640x360
    const laptop = computeViewportMetrics(1280, 590);
    expect(laptop.displayZoom).toBeGreaterThan(1.5);
    expect(laptop.cssHeight).toBeLessThanOrEqual(590);
  });
});
