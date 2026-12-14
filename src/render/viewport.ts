import { GAME_HEIGHT, GAME_WIDTH, MAP_W, UI_HEIGHT, UI_WIDTH } from './layout';
import { computeZoom } from './zoom';

export type LayoutMode = 'landscape' | 'portrait';

// Portrait logical UI space (exact 90-degree twin of 960x540 -> identical 2x integer UI scale!)
export const PORTRAIT_UI_WIDTH = 540;
export const PORTRAIT_UI_HEIGHT = 960;
export const PORTRAIT_BACKING_WIDTH = 1080;
export const PORTRAIT_BACKING_HEIGHT = 1920;

export const LANDSCAPE_BACKING_WIDTH = GAME_WIDTH * 3; // 1920
export const LANDSCAPE_BACKING_HEIGHT = GAME_HEIGHT * 3; // 1080

// Portrait battle world camera placement in 540x960 UI space (2x in 1080x1920 backing space)
export const PORTRAIT_MAP_UI_Y = 76;
export const PORTRAIT_MAP_UI_H = 328;
export const PORTRAIT_MAP_BACKING_Y = PORTRAIT_MAP_UI_Y * 2; // 152
export const PORTRAIT_MAP_BACKING_H = PORTRAIT_MAP_UI_H * 2; // 656
// Fits MAP_W + 8 outer rim (488 world px) edge-to-edge across 1080 backing px
export const PORTRAIT_WORLD_ZOOM = PORTRAIT_BACKING_WIDTH / (MAP_W + 8);

export interface ViewportMetrics {
  mode: LayoutMode;
  uiWidth: number;
  uiHeight: number;
  backingWidth: number;
  backingHeight: number;
  cssWidth: number;
  cssHeight: number;
  scaleZoom: number;
  displayZoom: number;
}

/**
 * Selects portrait mode only when viewport height clearly exceeds width (> 5% taller),
 * keeping square/desktop/landscape phones in 16:9 landscape layout.
 */
export function resolveLayoutMode(availW: number, availH: number): LayoutMode {
  if (availW <= 0 || availH <= 0) return 'landscape';
  return availH > availW * 1.05 ? 'portrait' : 'landscape';
}

/**
 * Computes responsive canvas backing dimensions, logical UI dimensions, and CSS zoom
 * so that:
 * - Standard desktop viewports (>= 2x integer, e.g. 720p, 1080p, 1440p, 4K, Deck) retain exact integer scaling.
 * - Mobile landscape viewports (e.g. 667x320, 780x330, 844x390) and compact laptops smoothly fit 100% inside the viewport with zero clipping.
 * - Portrait mobile viewports (e.g. 375x667, 390x664, 430x932) switch to 540x960 (1080x1920 backing) and fill the phone cleanly.
 */
export function computeViewportMetrics(availW: number, availH: number): ViewportMetrics {
  const safeW = Number.isFinite(availW) && availW > 0 ? availW : GAME_WIDTH * 2;
  const safeH = Number.isFinite(availH) && availH > 0 ? availH : GAME_HEIGHT * 2;
  const mode = resolveLayoutMode(safeW, safeH);

  if (mode === 'portrait') {
    const uiWidth = PORTRAIT_UI_WIDTH;
    const uiHeight = PORTRAIT_UI_HEIGHT;
    const backingWidth = PORTRAIT_BACKING_WIDTH;
    const backingHeight = PORTRAIT_BACKING_HEIGHT;
    const fitUi = Math.max(0.25, Math.min(safeW / uiWidth, safeH / uiHeight));
    const displayZoom = Math.floor(fitUi * 1000) / 1000;
    const cssWidth = Math.max(1, Math.min(Math.floor(safeW), Math.floor(uiWidth * displayZoom)));
    const cssHeight = Math.max(1, Math.min(Math.floor(safeH), Math.floor(uiHeight * displayZoom)));
    const scaleZoom = Math.min(cssWidth / backingWidth, cssHeight / backingHeight);
    return {
      mode,
      uiWidth,
      uiHeight,
      backingWidth,
      backingHeight,
      cssWidth,
      cssHeight,
      scaleZoom,
      displayZoom,
    };
  }

  const uiWidth = UI_WIDTH;
  const uiHeight = UI_HEIGHT;
  const backingWidth = LANDSCAPE_BACKING_WIDTH;
  const backingHeight = LANDSCAPE_BACKING_HEIGHT;
  const fitZoom = Math.min(safeW / GAME_WIDTH, safeH / GAME_HEIGHT);

  let displayZoom: number;
  if (fitZoom >= 2) {
    displayZoom = computeZoom(safeW, safeH);
  } else {
    displayZoom = Math.max(0.25, Math.floor(fitZoom * 1000) / 1000);
  }

  const cssWidth = Math.max(1, Math.min(Math.floor(safeW), Math.floor(GAME_WIDTH * displayZoom)));
  const cssHeight = Math.max(1, Math.min(Math.floor(safeH), Math.floor(GAME_HEIGHT * displayZoom)));
  const scaleZoom = displayZoom / 3;

  return {
    mode,
    uiWidth,
    uiHeight,
    backingWidth,
    backingHeight,
    cssWidth,
    cssHeight,
    scaleZoom,
    displayZoom,
  };
}

/**
 * Measures the real usable CSS viewport inside #app (respecting safe-area insets and
 * mobile browser visualViewport when address bars expand/collapse).
 */
export function measureAvailableViewport(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: GAME_WIDTH * 2, height: GAME_HEIGHT * 2 };
  }

  let w = window.innerWidth || GAME_WIDTH * 2;
  let h = window.innerHeight || GAME_HEIGHT * 2;

  const vv = window.visualViewport;
  if (vv && vv.width > 0 && vv.height > 0) {
    w = Math.min(w, vv.width);
    h = Math.min(h, vv.height);
  }

  if (typeof document !== 'undefined') {
    const appEl = document.getElementById('app');
    if (appEl) {
      const rect = appEl.getBoundingClientRect();
      const cs = window.getComputedStyle(appEl);
      const padX = (Number.parseFloat(cs.paddingLeft) || 0) + (Number.parseFloat(cs.paddingRight) || 0);
      const padY = (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0);
      const innerW = Math.floor(rect.width - padX);
      const innerH = Math.floor(rect.height - padY);
      if (innerW > 64 && innerH > 64) {
        w = Math.min(w, innerW);
        h = Math.min(h, innerH);
      }
    }
  }

  return { width: Math.max(1, Math.floor(w)), height: Math.max(1, Math.floor(h)) };
}
