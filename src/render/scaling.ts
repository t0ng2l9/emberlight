import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, MAP_H, MAP_W, MAP_X, MAP_Y, UI_HEIGHT, UI_WIDTH } from './layout';
import {
  computeViewportMetrics,
  LANDSCAPE_BACKING_HEIGHT,
  LANDSCAPE_BACKING_WIDTH,
  type LayoutMode,
  measureAvailableViewport,
  PORTRAIT_BACKING_HEIGHT,
  PORTRAIT_BACKING_WIDTH,
  PORTRAIT_MAP_BACKING_H,
  PORTRAIT_MAP_BACKING_Y,
  PORTRAIT_UI_HEIGHT,
  PORTRAIT_UI_WIDTH,
  PORTRAIT_WORLD_ZOOM,
  type ViewportMetrics,
} from './viewport';

let cachedRenderScale: number | null = null;

/**
 * Display zoom on the 640x360 logical world in landscape mode (or 540x960 UI in portrait).
 * Preserves exact integer scaling on standard desktop displays (720p 2x, 1080p 3x, 1440p 4x, 4K 6x),
 * and smoothly fits mobile landscape / portrait / high-DPI laptop viewports with zero clipping.
 */
export function computeDisplayZoom(width: number, height: number): number {
  return computeViewportMetrics(width, height).displayZoom;
}

/**
 * Internal backing framebuffer scale is fixed at 3x (1920x1080 in landscape, 1080x1920 in portrait):
 * - Landscape world camera zoom = 3.0 (exact integer for 640x360 pixel art)
 * - UI camera zoom = 2.0 in BOTH landscape (960x540) and portrait (540x960)
 * This guarantees 1:1 native crisp text & HUD rendering across both orientations.
 */
export function getRenderScale(): number {
  if (cachedRenderScale !== null) return cachedRenderScale;
  cachedRenderScale = 3;
  return cachedRenderScale;
}

export function getActiveLayoutMode(game: Phaser.Game | undefined): LayoutMode {
  return game?.registry?.get('layoutMode') === 'portrait' ? 'portrait' : 'landscape';
}

function syncCamera(
  cam: Phaser.Cameras.Scene2D.Camera,
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  zoom: number,
  cx: number,
  cy: number,
): void {
  if (cam.x !== vx || cam.y !== vy || cam.width !== vw || cam.height !== vh) {
    cam.setViewport(vx, vy, vw, vh);
  }
  if (Math.abs(cam.zoom - zoom) > 1e-6) {
    cam.setZoom(zoom);
  }
  const targetScrollX = cx - vw * 0.5;
  const targetScrollY = cy - vh * 0.5;
  if (Math.abs(cam.scrollX - targetScrollX) > 0.5 || Math.abs(cam.scrollY - targetScrollY) > 0.5) {
    cam.centerOn(cx, cy);
  }
}

export function applyCameraPixelScale(scene: Phaser.Scene, renderScale = getRenderScale()): void {
  const mode = getActiveLayoutMode(scene.game);
  const isPortrait = mode === 'portrait';
  const backingW = isPortrait ? PORTRAIT_BACKING_WIDTH : LANDSCAPE_BACKING_WIDTH;
  const backingH = isPortrait ? PORTRAIT_BACKING_HEIGHT : LANDSCAPE_BACKING_HEIGHT;
  const uiW = isPortrait ? PORTRAIT_UI_WIDTH : UI_WIDTH;
  const uiH = isPortrait ? PORTRAIT_UI_HEIGHT : UI_HEIGHT;
  const uiScale = (GAME_WIDTH * renderScale) / UI_WIDTH; // 2.0 in both orientations

  const cam = scene.cameras?.main;
  const uiCam = scene.data?.get('uiCamera') as Phaser.Cameras.Scene2D.Camera | undefined;

  if (cam) {
    if (scene.data?.get('uiMode') === '960x540') {
      syncCamera(cam, 0, 0, backingW, backingH, uiScale, uiW / 2, uiH / 2);
    } else if (uiCam) {
      if (isPortrait) {
        const mapCenterX = MAP_X + MAP_W / 2;
        const mapCenterY = MAP_Y + MAP_H / 2;
        syncCamera(
          cam,
          0,
          PORTRAIT_MAP_BACKING_Y,
          PORTRAIT_BACKING_WIDTH,
          PORTRAIT_MAP_BACKING_H,
          PORTRAIT_WORLD_ZOOM,
          mapCenterX,
          mapCenterY,
        );
      } else {
        syncCamera(cam, 0, 0, backingW, backingH, renderScale, GAME_WIDTH / 2, GAME_HEIGHT / 2);
      }
    } else {
      syncCamera(
        cam,
        0,
        0,
        backingW,
        backingH,
        isPortrait ? uiScale : renderScale,
        isPortrait ? uiW / 2 : GAME_WIDTH / 2,
        isPortrait ? uiH / 2 : GAME_HEIGHT / 2,
      );
    }
  }

  if (uiCam) {
    syncCamera(uiCam, 0, 0, backingW, backingH, uiScale, uiW / 2, uiH / 2);
  }
}

export function attachIntegerScaling(game: Phaser.Game): () => void {
  const renderScale = getRenderScale();
  let lastMetrics: ViewportMetrics | null = null;
  let lastMode: LayoutMode = getActiveLayoutMode(game);
  const trailingTimers = new Set<ReturnType<typeof setTimeout>>();

  const ensureActiveCameras = (): void => {
    for (const s of game.scene.getScenes(true)) {
      applyCameraPixelScale(s, renderScale);
    }
  };

  const applyViewport = (): void => {
    if (!game.scale) return;
    const avail = measureAvailableViewport();
    const metrics = computeViewportMetrics(avail.width, avail.height);
    const modeChanged = metrics.mode !== lastMode;
    const backingChanged =
      game.scale.width !== metrics.backingWidth || game.scale.height !== metrics.backingHeight;

    lastMode = metrics.mode;
    lastMetrics = metrics;
    game.registry.set('layoutMode', metrics.mode);
    game.registry.set('viewportMetrics', metrics);

    if (backingChanged) {
      game.scale.resize(metrics.backingWidth, metrics.backingHeight);
    }
    game.scale.setZoom(metrics.scaleZoom);
    game.scale.updateBounds();

    if (game.canvas) {
      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      const physW = metrics.cssWidth * dpr;
      const ratio = physW / metrics.backingWidth;
      const exactIntUp =
        metrics.mode === 'landscape' &&
        ratio >= 0.99 &&
        Math.abs(ratio - Math.round(ratio)) < 0.02;
      game.canvas.style.imageRendering = exactIntUp ? 'pixelated' : 'auto';
    }

    ensureActiveCameras();

    if (modeChanged) {
      game.events.emit('layoutmodechange', metrics.mode, metrics);
    }
  };

  const scheduleApply = (): void => {
    applyViewport();
    // Mobile Safari / Chrome animate orientation & address-bar transitions asynchronously
    for (const delay of [120, 320]) {
      const id = setTimeout(() => {
        trailingTimers.delete(id);
        if (game.isRunning) applyViewport();
      }, delay);
      trailingTimers.add(id);
    }
  };

  // Sync Phaser canvasBounds right before pointer processing in case mobile browser chrome shifted
  const syncBoundsOnTouch = (): void => {
    if (!game.isRunning || !game.scale || !game.canvas) return;
    const rect = game.canvas.getBoundingClientRect();
    const b = game.scale.canvasBounds;
    if (
      Math.abs(rect.left - b.x) > 0.5 ||
      Math.abs(rect.top - b.y) > 0.5 ||
      Math.abs(rect.width - b.width) > 0.5 ||
      Math.abs(rect.height - b.height) > 0.5
    ) {
      game.scale.updateBounds();
      if (rect.width > 0 && rect.height > 0) {
        game.scale.displayScale.set(
          game.scale.baseSize.width / rect.width,
          game.scale.baseSize.height / rect.height,
        );
      }
    }
    // Also check if visual viewport size drifted without firing resize (some mobile browsers)
    if (lastMetrics) {
      const avail = measureAvailableViewport();
      if (
        Math.abs(avail.width - Math.max(avail.width, lastMetrics.cssWidth)) > 24 ||
        avail.height < lastMetrics.cssHeight - 8 ||
        avail.width < lastMetrics.cssWidth - 8
      ) {
        applyViewport();
      }
    }
  };

  const attachSceneHooks = (): void => {
    for (const s of game.scene.scenes) {
      applyCameraPixelScale(s, renderScale);
      s.sys.events.on(Phaser.Scenes.Events.START, () => applyCameraPixelScale(s, renderScale));
      s.sys.events.on(Phaser.Scenes.Events.CREATE, () => applyCameraPixelScale(s, renderScale));
    }
  };

  window.addEventListener('resize', scheduleApply);
  window.addEventListener('orientationchange', scheduleApply);
  document.addEventListener('fullscreenchange', scheduleApply);
  const vv = window.visualViewport;
  vv?.addEventListener('resize', scheduleApply);
  vv?.addEventListener('scroll', syncBoundsOnTouch);
  window.addEventListener('pointerdown', syncBoundsOnTouch, { capture: true, passive: true });
  window.addEventListener('touchstart', syncBoundsOnTouch, { capture: true, passive: true });

  game.events.once('boot', attachSceneHooks);
  game.events.once('ready', () => {
    attachSceneHooks();
    applyViewport();
  });
  game.events.on('prerender', ensureActiveCameras);

  const cleanup = (): void => {
    window.removeEventListener('resize', scheduleApply);
    window.removeEventListener('orientationchange', scheduleApply);
    document.removeEventListener('fullscreenchange', scheduleApply);
    vv?.removeEventListener('resize', scheduleApply);
    vv?.removeEventListener('scroll', syncBoundsOnTouch);
    window.removeEventListener('pointerdown', syncBoundsOnTouch, { capture: true });
    window.removeEventListener('touchstart', syncBoundsOnTouch, { capture: true });
    game.events.off('prerender', ensureActiveCameras);
    for (const id of trailingTimers) {
      clearTimeout(id);
    }
    trailingTimers.clear();
  };
  game.events.once('destroy', cleanup);

  applyViewport();
  return cleanup;
}
