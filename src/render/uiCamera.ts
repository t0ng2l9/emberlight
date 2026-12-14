import Phaser from 'phaser';
import { GAME_WIDTH, UI_CONTENT_Y, UI_HEIGHT, UI_TOPBAR_H, UI_WIDTH } from './layout';
import { applyCameraPixelScale, getActiveLayoutMode, getRenderScale } from './scaling';
import { type LayoutMode, PORTRAIT_UI_HEIGHT, PORTRAIT_UI_WIDTH } from './viewport';

export const PORTRAIT_TOPBAR_H = 68;
export const PORTRAIT_CONTENT_Y = 72;

export interface UiMetrics {
  mode: LayoutMode;
  isPortrait: boolean;
  width: number;
  height: number;
  topBarH: number;
  contentY: number;
  contentH: number;
}

export function getUiScale(): number {
  return (GAME_WIDTH * getRenderScale()) / UI_WIDTH;
}

export function getLayoutMode(scene: Phaser.Scene): LayoutMode {
  return getActiveLayoutMode(scene.game);
}

export function isPortraitLayout(scene: Phaser.Scene): boolean {
  return getLayoutMode(scene) === 'portrait';
}

export function getUiMetrics(scene: Phaser.Scene): UiMetrics {
  const mode = getLayoutMode(scene);
  if (mode === 'portrait') {
    return {
      mode,
      isPortrait: true,
      width: PORTRAIT_UI_WIDTH,
      height: PORTRAIT_UI_HEIGHT,
      topBarH: PORTRAIT_TOPBAR_H,
      contentY: PORTRAIT_CONTENT_Y,
      contentH: PORTRAIT_UI_HEIGHT - PORTRAIT_CONTENT_Y,
    };
  }
  return {
    mode,
    isPortrait: false,
    width: UI_WIDTH,
    height: UI_HEIGHT,
    topBarH: UI_TOPBAR_H,
    contentY: UI_CONTENT_Y,
    contentH: UI_HEIGHT - UI_CONTENT_Y,
  };
}

export function isFullUiScene(scene: Phaser.Scene): boolean {
  return scene.data?.get('uiMode') === '960x540';
}

export function enableFullUiScene(scene: Phaser.Scene): void {
  scene.data.set('uiMode', '960x540');
  applyCameraPixelScale(scene);
}

export function setupBattleUiCamera(scene: Phaser.Scene): Phaser.Cameras.Scene2D.Camera {
  const uiCam = scene.cameras.add(0, 0, scene.scale.width, scene.scale.height);
  scene.data.set('uiCamera', uiCam);
  applyCameraPixelScale(scene);

  const syncFilters = (): void => {
    const mainId = scene.cameras.main.id;
    const uiId = uiCam.id;
    const list = scene.children.list;
    for (let i = 0; i < list.length; i++) {
      const obj = list[i]!;
      if (obj.getData('isUiLayer') === true) {
        obj.cameraFilter = mainId;
      } else {
        obj.cameraFilter = uiId;
      }
    }
  };

  scene.events.on('preupdate', syncFilters);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off('preupdate', syncFilters);
    scene.data.remove('uiCamera');
  });

  return uiCam;
}

export function addToUiLayer<T extends Phaser.GameObjects.GameObject>(
  scene: Phaser.Scene,
  obj: T,
): T {
  obj.setData('isUiLayer', true);
  if (scene.data?.get('uiCamera')) {
    obj.cameraFilter = scene.cameras.main.id;
  }
  return obj;
}

export function getUiPointerPos(
  scene: Phaser.Scene,
  ptr: Phaser.Input.Pointer,
): { x: number; y: number } {
  const uiCam = scene.data?.get('uiCamera') as Phaser.Cameras.Scene2D.Camera | undefined;
  if (uiCam) {
    const pt = ptr.positionToCamera(uiCam) as Phaser.Math.Vector2;
    return { x: pt.x, y: pt.y };
  }
  const mainCam = scene.cameras?.main;
  if (mainCam) {
    const pt = ptr.positionToCamera(mainCam) as Phaser.Math.Vector2;
    return { x: pt.x, y: pt.y };
  }
  return { x: ptr.worldX, y: ptr.worldY };
}

/**
 * Projects a battle world coordinate (640x360 map space) into the active UI camera space
 * (960x540 in landscape, 540x960 in portrait), accounting for mainCam viewport offset & zoom.
 */
export function worldToSceneUi(
  scene: Phaser.Scene,
  wx: number,
  wy: number,
): { x: number; y: number } {
  const mainCam = scene.cameras?.main;
  const uiCam = scene.data?.get('uiCamera') as Phaser.Cameras.Scene2D.Camera | undefined;
  if (mainCam && uiCam) {
    const cx = mainCam.scrollX + mainCam.width * 0.5;
    const cy = mainCam.scrollY + mainCam.height * 0.5;
    const backingX = mainCam.x + (wx - cx) * mainCam.zoom + mainCam.width * 0.5;
    const backingY = mainCam.y + (wy - cy) * mainCam.zoom + mainCam.height * 0.5;
    const ucx = uiCam.scrollX + uiCam.width * 0.5;
    const ucy = uiCam.scrollY + uiCam.height * 0.5;
    const uiX = (backingX - uiCam.x - uiCam.width * 0.5) / uiCam.zoom + ucx;
    const uiY = (backingY - uiCam.y - uiCam.height * 0.5) / uiCam.zoom + ucy;
    return { x: Math.round(uiX), y: Math.round(uiY) };
  }
  return {
    x: Math.round((wx * UI_WIDTH) / GAME_WIDTH),
    y: Math.round((wy * UI_HEIGHT) / (GAME_WIDTH * (9 / 16))),
  };
}

/**
 * Returns true if the pointer currently falls inside the battle world camera's screen viewport
 * and converts it into world coordinates accurately across both landscape and portrait modes.
 */
export function getBattleWorldPointerPos(
  scene: Phaser.Scene,
  ptr: Phaser.Input.Pointer,
): { x: number; y: number } | null {
  const mainCam = scene.cameras?.main;
  if (!mainCam) return null;
  if (
    ptr.x < mainCam.x ||
    ptr.x > mainCam.x + mainCam.width ||
    ptr.y < mainCam.y ||
    ptr.y > mainCam.y + mainCam.height
  ) {
    return null;
  }
  const pt = ptr.positionToCamera(mainCam) as Phaser.Math.Vector2;
  return { x: pt.x, y: pt.y };
}

/**
 * Subscribes a scene to live portrait <-> landscape transitions and auto-cleans up on shutdown.
 */
export function bindLayoutModeChange(
  scene: Phaser.Scene,
  onChange: (mode: LayoutMode) => void,
): () => void {
  const handler = (mode: LayoutMode): void => {
    if (!scene.sys || !scene.scene.isActive()) return;
    onChange(mode);
  };
  scene.game.events.on('layoutmodechange', handler);
  const unbind = (): void => {
    scene.game.events.off('layoutmodechange', handler);
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unbind);
  return unbind;
}
