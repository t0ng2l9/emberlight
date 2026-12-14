import Phaser from 'phaser';
import { getRenderScale } from './scaling';
import { THEME_HEX } from './theme';
import { getUiScale } from './uiCamera';

// Crisp CJK-first UI sans-serif stack for maximum legibility over crisp pixel art
export const PIXEL_FONT_FAMILY =
  '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", "FusionPixel10", sans-serif';

export interface PixelTextOptions {
  size?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  wordWrapWidth?: number;
  originX?: number;
  originY?: number;
  stroke?: boolean;
  lineSpacing?: number;
}

export function createPixelText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  opts: PixelTextOptions = {},
): Phaser.GameObjects.Text {
  const rawSize = opts.size ?? 10;
  // Lift 10px default UI labels slightly to 11px (= 22px native on 1920x1080 canvas) for crisp CJK strokes
  const fontSize = rawSize === 10 ? 11 : Math.max(8, Math.round(rawSize));
  const style: Phaser.Types.GameObjects.Text.TextStyle = {
    fontFamily: PIXEL_FONT_FAMILY,
    fontSize: `${fontSize}px`,
    color: opts.color ?? THEME_HEX.textPrimary,
    align: opts.align ?? 'left',
    padding: { x: 1, y: 2 },
  };
  if (opts.stroke !== false && fontSize >= 24) {
    style.stroke = THEME_HEX.bgDeepest;
    style.strokeThickness = 2;
  }
  if (opts.lineSpacing !== undefined) {
    style.lineSpacing = opts.lineSpacing;
  }
  if (opts.wordWrapWidth !== undefined) {
    style.wordWrap = { width: opts.wordWrapWidth, useAdvancedWrap: true };
  }

  const txt = scene.add.text(Math.round(x), Math.round(y), content, style);
  txt.setOrigin(opts.originX ?? 0, opts.originY ?? 0);
  if (opts.stroke !== false && fontSize < 24) {
    txt.setShadow(0, 1, 'rgba(10, 12, 18, 0.85)', 0, false, true);
  }
  // Match exact UI camera scale (2.0 on 1920x1080 backing canvas) so text renders 1:1 without 3:2 downsampling
  const targetRes = Math.max(2, Math.min(getRenderScale(), Math.round(getUiScale())));
  txt.setResolution(targetRes);
  txt.texture?.setFilter(Phaser.Textures.FilterMode.LINEAR);
  return txt;
}
