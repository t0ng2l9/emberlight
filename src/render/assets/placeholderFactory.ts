import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { CardType, Element, EnemyDef, Rarity, StructureDef, TowerDef } from '../../core/types';
import { PALETTE_HEX, paletteColor } from '../palette';
import { ACT_THEMES, THEME_HEX } from '../theme';
import type { SpriteManifestEntry } from './manifest';
import { drawPixelGlyph, drawPixelText } from './pixelGlyphs';

function elementColor(el: Element): string {
  switch (el) {
    case 'fire':
      return PALETTE_HEX.orange;
    case 'frost':
      return PALETTE_HEX.cyan;
    case 'lightning':
      return PALETTE_HEX.sky;
    case 'physical':
      return PALETTE_HEX.silver;
    case 'none':
      return PALETTE_HEX.purple;
  }
}

function cardTypeColor(t: CardType): string {
  switch (t) {
    case 'tower':
      return PALETTE_HEX.blue;
    case 'spell':
      return PALETTE_HEX.red;
    case 'boost':
      return PALETTE_HEX.yellow;
    case 'trap':
      return PALETTE_HEX.purple;
    case 'barricade':
      return PALETTE_HEX.slate;
    case 'curse':
      return PALETTE_HEX.black;
  }
}

function rarityColor(r: Rarity | 'starter' | 'shop' | 'boss' | 'forbidden'): string {
  switch (r) {
    case 'starter':
      return PALETTE_HEX.silver;
    case 'common':
      return PALETTE_HEX.slate;
    case 'uncommon':
      return PALETTE_HEX.teal;
    case 'rare':
      return PALETTE_HEX.yellow;
    case 'shop':
      return PALETTE_HEX.green;
    case 'boss':
      return PALETTE_HEX.red;
    case 'forbidden':
      return THEME_HEX.forbiddenPink;
    default:
      return PALETTE_HEX.slate;
  }
}

function createSheetCanvas(
  scene: Phaser.Scene,
  key: string,
  fw: number,
  fh: number,
  frames: number,
  draw: (ctx: CanvasRenderingContext2D, frameIndex: number, ox: number) => void,
): void {
  if (scene.textures.exists(key)) return;
  const totalW = fw * frames;
  const tex = scene.textures.createCanvas(key, totalW, fh);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, totalW, fh);

  for (let i = 0; i < frames; i++) {
    const ox = i * fw;
    draw(ctx, i, ox);
    tex.add(i, 0, ox, 0, fw, fh);
  }
  tex.refresh();
}

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbaStr(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function drawTilesetFrame(
  ctx: CanvasRenderingContext2D,
  frame: number,
  ox: number,
  groundHex: string,
  pathHex: string,
  groundShades?: readonly [string, string, string, string],
  pathShades?: readonly [string, string, string],
  accentHex: string = THEME_HEX.emberOrange,
): void {
  const g0 = groundShades?.[0] ?? THEME_HEX.bgDark;
  const g1 = groundShades?.[1] ?? groundHex;
  const g2 = groundShades?.[2] ?? groundHex;
  const g3 = groundShades?.[3] ?? groundHex;
  const p0 = pathShades?.[0] ?? pathHex;
  const p1 = pathShades?.[1] ?? pathHex;
  const p2 = pathShades?.[2] ?? pathHex;

  const fill = (x: number, y: number, w: number, h: number, c: string): void => {
    const x0 = Math.round(x * 1.5);
    const y0 = Math.round(y * 1.5);
    const x1 = Math.round((x + w) * 1.5);
    const y1 = Math.round((y + h) * 1.5);
    ctx.fillStyle = c;
    ctx.fillRect(ox + x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  };

  switch (frame) {
    case 0: // ground — gridless dark atmospheric terrain
      fill(0, 0, 16, 16, g1);
      fill(3, 5, 2, 1, g0);
      fill(11, 11, 2, 1, g0);
      fill(6, 3, 1, 1, g2);
      fill(12, 7, 1, 1, g2);
      break;
    case 1: // path — warm stone/sand road brighter than ground
      fill(0, 0, 16, 16, p1);
      fill(0, 7, 16, 1, p0);
      fill(7, 0, 1, 7, p0);
      fill(11, 8, 1, 8, p0);
      fill(1, 1, 5, 1, p2);
      fill(9, 1, 6, 1, p2);
      fill(2, 9, 8, 1, p2);
      break;
    case 2: // rock — hue-shifted indigo shadow boulder + warm highlight
      fill(0, 0, 16, 16, g1);
      fill(2, 12, 12, 3, rgbaStr(THEME_HEX.bgDeepest, 0.55));
      fill(4, 3, 8, 1, THEME_HEX.bgDeepest);
      fill(2, 4, 12, 9, THEME_HEX.bgDeepest);
      fill(4, 4, 8, 8, g0);
      fill(3, 5, 10, 6, THEME_HEX.bgLight);
      fill(4, 5, 7, 4, THEME_HEX.shieldDark);
      fill(4, 4, 4, 2, THEME_HEX.shieldMain);
      fill(5, 4, 2, 1, THEME_HEX.textPrimary);
      fill(3, 10, 2, 1, g3);
      break;
    case 3: // spawn — abyssal mist rift vortex
      fill(0, 0, 16, 16, p1);
      fill(1, 1, 14, 14, THEME_HEX.bgDeepest);
      fill(2, 2, 12, 12, THEME_HEX.hexDark);
      fill(3, 3, 10, 10, THEME_HEX.bgDeepest);
      fill(4, 4, 8, 8, THEME_HEX.emberDarkRed);
      fill(5, 5, 6, 6, THEME_HEX.emberRed);
      fill(6, 6, 4, 4, THEME_HEX.emberOrange);
      fill(7, 7, 2, 2, THEME_HEX.emberYellow);
      break;
    case 4: // buildable highlight — warm ember bracket
      fill(0, 0, 16, 16, rgbaStr(THEME_HEX.emberOrange, 0.22));
      fill(1, 1, 14, 1, THEME_HEX.emberYellow);
      fill(1, 14, 14, 1, THEME_HEX.emberYellow);
      fill(1, 1, 1, 14, THEME_HEX.emberYellow);
      fill(14, 1, 1, 14, THEME_HEX.emberYellow);
      fill(1, 1, 3, 1, THEME_HEX.emberWhite);
      fill(1, 1, 1, 3, THEME_HEX.emberWhite);
      break;
    case 5: // unbuildable highlight — muted crimson bracket
      fill(0, 0, 16, 16, rgbaStr(THEME_HEX.hpMain, 0.3));
      fill(1, 1, 14, 1, THEME_HEX.hpMain);
      fill(1, 14, 14, 1, THEME_HEX.hpMain);
      fill(1, 1, 1, 14, THEME_HEX.hpMain);
      fill(14, 1, 1, 14, THEME_HEX.hpMain);
      break;
    case 6: // ground variant
      fill(0, 0, 16, 16, g1);
      fill(3, 4, 2, 1, g2);
      fill(4, 3, 1, 2, g3);
      fill(10, 10, 2, 1, g2);
      fill(11, 9, 1, 2, g3);
      fill(12, 4, 1, 1, accentHex);
      break;
    case 7: // path variant
      fill(0, 0, 16, 16, p1);
      fill(0, 8, 16, 1, p0);
      fill(5, 0, 1, 8, p0);
      fill(10, 9, 1, 7, p0);
      fill(6, 2, 5, 4, p2);
      fill(2, 10, 6, 3, p2);
      break;
  }
}

/**
 * 23-frame Autotile + Seamless Ground sheet per act:
 *   0..15:  4-bit path mask (N=1, E=2, S=4, W=8) with organic edge transitions
 *   16..19: 4 gridless ground variants (pure, sparse, tuft, rare detail)
 *   20..21: 2 hue-shifted rock / ruin obstacles
 *   22:     glowing rift spawn portal
 */
function drawAutotileSheetFrame(
  ctx: CanvasRenderingContext2D,
  frame: number,
  ox: number,
  actIdx: number,
): void {
  const theme = ACT_THEMES[actIdx] ?? ACT_THEMES[1]!;
  const [g0, g1, g2, g3] = theme.ground;
  const [p0, p1, p2] = theme.path;
  const fill = (x: number, y: number, w: number, h: number, c: string): void => {
    const x0 = Math.round(x * 1.5);
    const y0 = Math.round(y * 1.5);
    const x1 = Math.round((x + w) * 1.5);
    const y1 = Math.round((y + h) * 1.5);
    ctx.fillStyle = c;
    ctx.fillRect(ox + x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
  };

  if (frame < 16) {
    // 4-bit Autotile path mask
    const hasN = (frame & 1) !== 0;
    const hasE = (frame & 2) !== 0;
    const hasS = (frame & 4) !== 0;
    const hasW = (frame & 8) !== 0;

    // Base ground underneath edges
    fill(0, 0, 16, 16, g1);
    fill(2, 2, 1, 1, g0);
    fill(13, 13, 1, 1, g0);

    const x0 = hasW ? 0 : 2;
    const x1 = hasE ? 16 : 14;
    const y0 = hasN ? 0 : 2;
    const y1 = hasS ? 16 : 14;

    // Outer pebble/moss shadow border where non-path meets path
    fill(
      Math.max(0, x0 - 1),
      Math.max(0, y0 - 1),
      Math.min(16, x1 + 1) - Math.max(0, x0 - 1),
      Math.min(16, y1 + 1) - Math.max(0, y0 - 1),
      g0,
    );
    // Path base fill
    fill(x0, y0, x1 - x0, y1 - y0, p1);

    // Round off outer corners organically
    if (!hasN && !hasW) {
      fill(2, 2, 1, 1, g0);
      fill(3, 3, 1, 1, p2);
    }
    if (!hasN && !hasE) {
      fill(13, 2, 1, 1, g0);
    }
    if (!hasS && !hasW) {
      fill(2, 13, 1, 1, g0);
    }
    if (!hasS && !hasE) {
      fill(13, 13, 1, 1, g0);
    }

    // Irregular bevel / edge stepping stones & tufts
    if (!hasN) {
      fill(x0 + 1, 2, Math.max(1, x1 - x0 - 2), 1, p2);
      fill(5, 1, 2, 1, p0);
      fill(10, 2, 2, 1, g2);
    }
    if (!hasS) {
      fill(x0 + 1, 13, Math.max(1, x1 - x0 - 2), 1, p0);
      fill(4, 14, 2, 1, g2);
      fill(10, 13, 2, 1, g0);
    }
    if (!hasW) {
      fill(2, y0 + 1, 1, Math.max(1, y1 - y0 - 2), p2);
      fill(1, 6, 1, 2, g2);
    }
    if (!hasE) {
      fill(13, y0 + 1, 1, Math.max(1, y1 - y0 - 2), p0);
      fill(14, 9, 1, 2, g2);
    }

    // Subtle internal flagstone seams (no hard grid!)
    fill(x0 + 2, 7, Math.max(2, x1 - x0 - 4), 1, p0);
    fill(7, y0 + 2, 1, 4, p0);
    fill(10, 9, 1, Math.max(2, y1 - 10), p0);
    fill(4, 4, 3, 2, p2);
    fill(9, 10, 3, 2, p2);
    return;
  }

  switch (frame) {
    case 16: // A Purest ground (55%)
      fill(0, 0, 16, 16, g1);
      fill(4, 6, 1, 1, g0);
      fill(11, 12, 1, 1, g2);
      break;
    case 17: // B Light texture (25%)
      fill(0, 0, 16, 16, g1);
      fill(3, 4, 2, 1, g0);
      fill(10, 10, 2, 1, g0);
      fill(4, 3, 1, 1, g2);
      fill(11, 9, 1, 1, g2);
      break;
    case 18: // C Vegetation tuft (15%)
      fill(0, 0, 16, 16, g1);
      fill(3, 11, 3, 1, g0);
      fill(3, 9, 1, 2, g2);
      fill(4, 8, 1, 3, g3);
      fill(5, 10, 1, 1, g2);
      fill(10, 5, 2, 1, g0);
      fill(10, 4, 1, 1, g2);
      fill(11, 3, 1, 2, g3);
      break;
    case 19: // D Rare story prop (5%) — small shell/pebble/ember fleck
      fill(0, 0, 16, 16, g1);
      fill(6, 8, 4, 2, g0);
      fill(6, 7, 3, 2, g2);
      fill(7, 7, 2, 1, p2);
      fill(12, 4, 1, 1, theme.envAccent);
      break;
    case 20: // Rock obstacle 1
      drawTilesetFrame(ctx, 2, ox, g1, p1, theme.ground, theme.path, theme.envAccent);
      break;
    case 21: // Ruin pillar / jagged rock obstacle 2
      fill(0, 0, 16, 16, g1);
      fill(3, 12, 10, 3, rgbaStr(THEME_HEX.bgDeepest, 0.55));
      fill(4, 2, 8, 11, THEME_HEX.bgDeepest);
      fill(5, 3, 6, 9, g0);
      fill(5, 3, 5, 7, THEME_HEX.bgLight);
      fill(5, 3, 3, 4, THEME_HEX.shieldDark);
      fill(5, 3, 2, 2, THEME_HEX.shieldMain);
      fill(4, 10, 8, 2, g0);
      fill(6, 6, 2, 1, theme.envAccent);
      break;
    case 22: // Spawn vortex
      drawTilesetFrame(ctx, 3, ox, g1, p1, theme.ground, theme.path, theme.envAccent);
      break;
  }
}

function drawCoreFrame(ctx: CanvasRenderingContext2D, frame: number, ox: number): void {
  // 16x32 lighthouse
  ctx.fillStyle = PALETTE_HEX.black;
  ctx.fillRect(ox + 3, 2, 10, 28);
  ctx.fillStyle = PALETTE_HEX.silver;
  ctx.fillRect(ox + 4, 10, 8, 19);
  ctx.fillStyle = PALETTE_HEX.white;
  ctx.fillRect(ox + 5, 11, 2, 17);
  // Roof
  ctx.fillStyle = PALETTE_HEX.red;
  ctx.fillRect(ox + 3, 3, 10, 3);
  ctx.fillRect(ox + 5, 1, 6, 2);
  // Lantern glow
  ctx.fillStyle = frame === 0 ? PALETTE_HEX.yellow : PALETTE_HEX.orange;
  ctx.fillRect(ox + 5, 6, 6, 4);
  ctx.fillStyle = frame === 0 ? PALETTE_HEX.white : PALETTE_HEX.red;
  ctx.fillRect(ox + 7, 7, 2, 2);
  // Base
  ctx.fillStyle = PALETTE_HEX.slate;
  ctx.fillRect(ox + 2, 27, 12, 4);
  if (frame === 1) {
    // Crack mark on damaged lighthouse
    ctx.fillStyle = PALETTE_HEX.black;
    ctx.fillRect(ox + 7, 15, 1, 5);
    ctx.fillRect(ox + 8, 19, 1, 4);
  }
}

function drawTowerFrame(
  ctx: CanvasRenderingContext2D,
  def: TowerDef,
  frame: number,
  ox: number,
): void {
  const topColor = elementColor(def.element);
  // 1px black border around 12x12 base
  ctx.fillStyle = PALETTE_HEX.black;
  ctx.fillRect(ox + 1, 2, 14, 13);
  ctx.fillStyle = PALETTE_HEX.slate;
  ctx.fillRect(ox + 2, 3, 12, 11);
  // Top 8x4 accent
  ctx.fillStyle = topColor;
  ctx.fillRect(ox + 4, 4, 8, 4);
  // Initial glyph
  const ch = def.id[0]?.toUpperCase() ?? 'T';
  drawPixelGlyph(ctx, ch, ox + 6, 9, PALETTE_HEX.white, 1);
  // Level dots along top (frame 0 = 1 dot, 1 = 2 dots, 2 = 3 dots)
  const dots = frame + 1;
  ctx.fillStyle = PALETTE_HEX.yellow;
  for (let d = 0; d < dots; d++) {
    ctx.fillRect(ox + 3 + d * 4, 1, 2, 1);
  }
}

function drawStructureFrame(
  ctx: CanvasRenderingContext2D,
  def: StructureDef,
  frame: number,
  ox: number,
): void {
  if (def.kind === 'barricade') {
    ctx.fillStyle = PALETTE_HEX.black;
    ctx.fillRect(ox + 1, 3, 14, 10);
    ctx.fillStyle = def.id.includes('ember')
      ? PALETTE_HEX.orange
      : def.id.includes('iron')
        ? PALETTE_HEX.silver
        : def.id.includes('thorn')
          ? PALETTE_HEX.green
          : PALETTE_HEX.yellow;
    ctx.fillRect(ox + 2, 4, 12, 8);
    ctx.fillStyle = PALETTE_HEX.charcoal;
    ctx.fillRect(ox + 2, 7, 12, 2);
    if (frame === 1) {
      // Damaged gap
      ctx.fillStyle = PALETTE_HEX.black;
      ctx.fillRect(ox + 6, 4, 3, 8);
    }
  } else {
    // Trap
    const col = def.trigger ? elementColor(def.trigger.element) : PALETTE_HEX.purple;
    ctx.fillStyle = PALETTE_HEX.black;
    ctx.fillRect(ox + 2, 4, 12, 8);
    ctx.fillStyle = frame === 0 ? col : PALETTE_HEX.charcoal;
    ctx.fillRect(ox + 3, 5, 10, 6);
    if (frame === 0) {
      ctx.fillStyle = PALETTE_HEX.white;
      ctx.fillRect(ox + 5, 6, 2, 2);
      ctx.fillRect(ox + 9, 6, 2, 2);
    }
  }
}

function drawEnemyFrame(
  ctx: CanvasRenderingContext2D,
  def: EnemyDef,
  frame: number,
  ox: number,
  dim: number,
): void {
  const dy = [0, -1, 0, 1][frame] ?? 0;
  const bodyColor = paletteColor(def.color);
  const eyeColor = def.color === 'yellow' || def.color === 'white' ? PALETTE_HEX.red : PALETTE_HEX.yellow;
  const s = dim === 32 ? 2 : 1;

  const r = (x: number, y: number, w: number, h: number, c: string): void => {
    ctx.fillStyle = c;
    ctx.fillRect(ox + x * s, y * s + dy, w * s, h * s);
  };

  switch (def.shape) {
    case 'blob':
      r(3, 4, 10, 9, PALETTE_HEX.black);
      r(4, 5, 8, 7, bodyColor);
      r(5, 3, 6, 2, bodyColor);
      r(5, 7, 1, 2, eyeColor);
      r(10, 7, 1, 2, eyeColor);
      break;
    case 'quad':
      r(2, 3, 12, 11, PALETTE_HEX.black);
      r(3, 4, 10, 9, bodyColor);
      r(5, 6, 2, 2, eyeColor);
      r(9, 6, 2, 2, eyeColor);
      break;
    case 'wolf':
      r(2, 5, 12, 7, PALETTE_HEX.black);
      r(3, 6, 10, 5, bodyColor);
      r(3, 3, 2, 3, bodyColor);
      r(11, 3, 2, 3, bodyColor);
      r(5, 7, 1, 1, eyeColor);
      r(10, 7, 1, 1, eyeColor);
      break;
    case 'shell':
      r(2, 5, 12, 9, PALETTE_HEX.black);
      r(3, 6, 10, 7, bodyColor);
      r(4, 4, 8, 3, PALETTE_HEX.white);
      r(5, 9, 1, 2, eyeColor);
      r(10, 9, 1, 2, eyeColor);
      break;
    case 'wing':
      r(1, 5, 14, 5, PALETTE_HEX.black);
      r(2, 6, 12, 3, bodyColor);
      r(5, 4, 6, 7, bodyColor);
      r(6, 6, 1, 1, eyeColor);
      r(9, 6, 1, 1, eyeColor);
      break;
    case 'tall':
      r(4, 1, 8, 14, PALETTE_HEX.black);
      r(5, 2, 6, 12, bodyColor);
      r(6, 5, 1, 2, eyeColor);
      r(9, 5, 1, 2, eyeColor);
      break;
    default: // boss
      r(2, 2, 12, 12, PALETTE_HEX.black);
      r(3, 3, 10, 10, bodyColor);
      r(4, 1, 8, 2, PALETTE_HEX.yellow);
      r(5, 6, 2, 2, eyeColor);
      r(9, 6, 2, 2, eyeColor);
      r(5, 10, 6, 1, PALETTE_HEX.black);
      break;
  }
}

function drawCardFrame(ctx: CanvasRenderingContext2D, frame: number, ox: number): void {
  const colors = [
    PALETTE_HEX.blue,
    PALETTE_HEX.red,
    PALETTE_HEX.yellow,
    PALETTE_HEX.purple,
    PALETTE_HEX.slate,
    PALETTE_HEX.black,
  ];
  const accent = colors[frame] ?? PALETTE_HEX.slate;
  ctx.fillStyle = PALETTE_HEX.black;
  ctx.fillRect(ox, 0, 48, 62);
  ctx.fillStyle = accent;
  ctx.fillRect(ox + 1, 1, 46, 60);
  ctx.fillStyle = PALETTE_HEX.charcoal;
  ctx.fillRect(ox + 3, 12, 42, 47);
  ctx.fillStyle = PALETTE_HEX.navy;
  ctx.fillRect(ox + 4, 13, 40, 22);
}

function drawNineSlice(
  ctx: CanvasRenderingContext2D,
  ox: number,
  bg: string,
  border: string,
  highlight: string,
): void {
  ctx.fillStyle = border;
  ctx.fillRect(ox, 0, 16, 16);
  ctx.fillStyle = THEME_HEX.copperMid;
  ctx.fillRect(ox + 1, 1, 14, 14);
  // Top-left bevel highlight
  ctx.fillStyle = highlight;
  ctx.fillRect(ox + 1, 1, 13, 1);
  ctx.fillRect(ox + 1, 1, 1, 13);
  // Inner recessed shadow & fill
  ctx.fillStyle = THEME_HEX.bgDeepest;
  ctx.fillRect(ox + 2, 2, 12, 12);
  ctx.fillStyle = bg;
  ctx.fillRect(ox + 3, 3, 10, 10);
  // Brass corner rivets
  ctx.fillStyle = THEME_HEX.copperHighlight;
  ctx.fillRect(ox + 1, 1, 1, 1);
  ctx.fillRect(ox + 14, 1, 1, 1);
  ctx.fillRect(ox + 1, 14, 1, 1);
  ctx.fillRect(ox + 14, 14, 1, 1);
}

function drawUiIcon(ctx: CanvasRenderingContext2D, frame: number, ox: number): void {
  const p = (x: number, y: number, w: number, h: number, c: string): void => {
    ctx.fillStyle = c;
    ctx.fillRect(ox + x, y, w, h);
  };
  switch (frame) {
    case 0: // heart / lighthouse life
      p(1, 2, 2, 2, THEME_HEX.hpMain);
      p(5, 2, 2, 2, THEME_HEX.hpMain);
      p(1, 3, 6, 2, THEME_HEX.hpMain);
      p(2, 5, 4, 1, THEME_HEX.hpDark);
      p(3, 6, 2, 1, THEME_HEX.hpDark);
      p(2, 2, 1, 1, THEME_HEX.hpBright);
      break;
    case 1: // supplies (orange gear)
      p(2, 2, 4, 4, THEME_HEX.emberOrange);
      p(3, 1, 2, 6, THEME_HEX.emberOrange);
      p(1, 3, 6, 2, THEME_HEX.emberOrange);
      p(3, 3, 2, 2, THEME_HEX.bgDark);
      p(2, 2, 1, 1, THEME_HEX.emberYellow);
      break;
    case 2: // energy (blue gem)
      p(3, 1, 2, 6, THEME_HEX.energyMain);
      p(2, 2, 4, 4, THEME_HEX.energyMain);
      p(1, 3, 6, 2, THEME_HEX.energyDark);
      p(2, 2, 3, 3, THEME_HEX.energyMain);
      p(3, 2, 1, 2, THEME_HEX.energyBright);
      break;
    case 3: // embers (warm flame)
      p(3, 1, 2, 2, THEME_HEX.emberWhite);
      p(2, 2, 4, 3, THEME_HEX.emberYellow);
      p(2, 4, 4, 2, THEME_HEX.emberOrange);
      p(3, 6, 2, 1, THEME_HEX.emberRed);
      break;
    case 4: // wave
      p(1, 4, 2, 2, THEME_HEX.frostMain);
      p(3, 2, 2, 4, THEME_HEX.frostBright);
      p(5, 4, 2, 2, THEME_HEX.frostMain);
      break;
    case 5: // speed
      p(1, 2, 2, 4, THEME_HEX.emberYellow);
      p(4, 2, 2, 4, THEME_HEX.emberYellow);
      p(6, 3, 1, 2, THEME_HEX.emberOrange);
      break;
    case 6: // pause
      p(1, 1, 2, 6, THEME_HEX.textPrimary);
      p(5, 1, 2, 6, THEME_HEX.textPrimary);
      break;
    case 7: // star
      p(3, 1, 2, 6, THEME_HEX.emberYellow);
      p(1, 3, 6, 2, THEME_HEX.emberYellow);
      break;
    case 8: // charge
      p(2, 1, 4, 6, THEME_HEX.frostMain);
      p(3, 2, 2, 4, THEME_HEX.frostBright);
      break;
    case 9: // shield
      p(1, 1, 6, 4, THEME_HEX.shieldMain);
      p(2, 5, 4, 2, THEME_HEX.shieldDark);
      p(2, 2, 2, 2, THEME_HEX.shieldBright);
      break;
    case 10: // deck
      p(2, 1, 5, 6, THEME_HEX.copperMid);
      p(1, 2, 5, 5, THEME_HEX.copperBright);
      p(2, 3, 3, 3, THEME_HEX.bgDark);
      break;
    case 11: // map
      p(1, 1, 6, 6, THEME_HEX.parchmentEdge);
      p(2, 2, 4, 4, THEME_HEX.emberOrange);
      p(3, 3, 2, 2, THEME_HEX.emberYellow);
      break;
    case 12: // settings
      p(2, 2, 4, 4, THEME_HEX.copperBright);
      p(3, 3, 2, 2, THEME_HEX.bgDark);
      p(3, 1, 2, 1, THEME_HEX.copperHighlight);
      p(3, 6, 2, 1, THEME_HEX.copperHighlight);
      break;
    default: // lock
      p(2, 1, 4, 3, THEME_HEX.shieldMain);
      p(3, 2, 2, 2, THEME_HEX.bgDeepest);
      p(1, 4, 6, 3, THEME_HEX.copperHighlight);
      break;
  }
}

export function generateMissingPlaceholders(
  scene: Phaser.Scene,
  config: GameConfig,
  entries: readonly SpriteManifestEntry[],
): void {
  for (const entry of entries) {
    if (scene.textures.exists(entry.key)) continue;

    switch (entry.category) {
      case 'tileset': {
        const t1 = ACT_THEMES[1]!;
        createSheetCanvas(scene, entry.key, 24, 24, 8, (ctx, f, ox) => {
          drawTilesetFrame(ctx, f, ox, t1.ground[1], t1.path[1], t1.ground, t1.path, t1.envAccent);
        });
        break;
      }

      case 'core':
        createSheetCanvas(scene, entry.key, 24, 48, 2, (ctx, f, ox) => {
          drawCoreFrame(ctx, f, ox + 4);
        });
        break;

      case 'tower': {
        const towerId = entry.key.replace(/^tower_/, '');
        const def = config.towers.get(towerId);
        if (def) {
          createSheetCanvas(scene, entry.key, 24, 24, 3, (ctx, f, ox) => {
            ctx.save();
            ctx.translate(4, 4);
            drawTowerFrame(ctx, def, f, ox);
            ctx.restore();
          });
        }
        break;
      }

      case 'structure': {
        const sId = entry.key.replace(/^structure_/, '');
        const def = config.structures.get(sId);
        if (def) {
          createSheetCanvas(scene, entry.key, 24, 24, 2, (ctx, f, ox) => {
            ctx.save();
            ctx.translate(4, 4);
            drawStructureFrame(ctx, def, f, ox);
            ctx.restore();
          });
        }
        break;
      }

      case 'enemy': {
        const eId = entry.key.replace(/^enemy_/, '');
        const def = config.enemies.get(eId);
        if (def) {
          createSheetCanvas(
            scene,
            entry.key,
            entry.frameWidth,
            entry.frameHeight,
            entry.frames,
            (ctx, f, ox) => {
              drawEnemyFrame(ctx, def, f, ox, entry.frameWidth);
            },
          );
        }
        break;
      }

      case 'card':
        if (entry.key === 'card_frame') {
          createSheetCanvas(scene, entry.key, 88, 120, 6, (ctx, f, ox) => {
            ctx.save();
            ctx.scale(88 / 48, 120 / 62);
            drawCardFrame(ctx, f, Math.round((ox * 48) / 88));
            ctx.restore();
          });
        } else {
          const cardsByFrame = Array.from(config.cards.values()).sort(
            (a, b) => a.iconFrame - b.iconFrame,
          );
          createSheetCanvas(scene, entry.key, 24, 24, entry.frames, (ctx, f, ox) => {
            const card = cardsByFrame[f];
            const bg = card ? cardTypeColor(card.type) : PALETTE_HEX.slate;
            ctx.fillStyle = PALETTE_HEX.black;
            ctx.fillRect(ox + 1, 1, 22, 22);
            ctx.fillStyle = bg;
            ctx.fillRect(ox + 2, 2, 20, 20);
            const tag = (card?.id ?? 'CD').slice(0, 2).toUpperCase();
            drawPixelText(ctx, tag, ox + 5, 7, PALETTE_HEX.white, 2);
          });
        }
        break;

      case 'relic': {
        const relicsByFrame = Array.from(config.relics.values()).sort(
          (a, b) => a.iconFrame - b.iconFrame,
        );
        createSheetCanvas(scene, entry.key, 16, 16, entry.frames, (ctx, f, ox) => {
          const relic = relicsByFrame[f];
          const bg = relic ? rarityColor(relic.rarity) : PALETTE_HEX.slate;
          ctx.fillStyle = PALETTE_HEX.black;
          ctx.fillRect(ox + 1, 1, 14, 14);
          ctx.fillStyle = bg;
          ctx.fillRect(ox + 2, 2, 12, 12);
          const tag = (relic?.id ?? 'RL').slice(0, 2).toUpperCase();
          drawPixelText(ctx, tag, ox + 4, 5, PALETTE_HEX.white, 1);
        });
        break;
      }

      case 'consumable': {
        const itemsByFrame = Array.from(config.consumables.values()).sort(
          (a, b) => a.iconFrame - b.iconFrame,
        );
        createSheetCanvas(scene, entry.key, 16, 16, entry.frames, (ctx, f, ox) => {
          const item = itemsByFrame[f];
          const liquid = item ? paletteColor(item.color) : PALETTE_HEX.cyan;
          ctx.fillStyle = PALETTE_HEX.black;
          ctx.fillRect(ox + 5, 2, 6, 3);
          ctx.fillRect(ox + 3, 5, 10, 9);
          ctx.fillStyle = PALETTE_HEX.silver;
          ctx.fillRect(ox + 6, 3, 4, 2);
          ctx.fillStyle = liquid;
          ctx.fillRect(ox + 4, 6, 8, 7);
          ctx.fillStyle = PALETTE_HEX.white;
          ctx.fillRect(ox + 5, 7, 2, 3);
        });
        break;
      }

      case 'portrait': {
        const keepersByFrame = Array.from(config.keepers.values()).sort(
          (a, b) => a.portraitFrame - b.portraitFrame,
        );
        createSheetCanvas(scene, entry.key, 48, 48, entry.frames, (ctx, f, ox) => {
          const k = keepersByFrame[f];
          const col = k ? paletteColor(k.color) : PALETTE_HEX.yellow;
          ctx.fillStyle = PALETTE_HEX.black;
          ctx.fillRect(ox, 0, 48, 48);
          ctx.fillStyle = PALETTE_HEX.charcoal;
          ctx.fillRect(ox + 2, 2, 44, 44);
          // Silhouette + accent cloak
          ctx.fillStyle = col;
          ctx.fillRect(ox + 12, 24, 24, 20);
          ctx.fillStyle = PALETTE_HEX.white;
          ctx.fillRect(ox + 16, 10, 16, 14);
          ctx.fillStyle = PALETTE_HEX.black;
          ctx.fillRect(ox + 19, 15, 2, 2);
          ctx.fillRect(ox + 27, 15, 2, 2);
          // Hood / badge
          ctx.fillStyle = col;
          ctx.fillRect(ox + 14, 7, 20, 5);
          drawPixelText(ctx, (k?.id ?? 'KP').slice(0, 2).toUpperCase(), ox + 17, 30, PALETTE_HEX.black, 2);
        });
        break;
      }

      case 'node':
        createSheetCanvas(scene, entry.key, 16, 16, 8, (ctx, f, ox) => {
          const bg = [
            PALETTE_HEX.red,
            PALETTE_HEX.orange,
            PALETTE_HEX.sky,
            PALETTE_HEX.green,
            PALETTE_HEX.yellow,
            PALETTE_HEX.lime,
            PALETTE_HEX.purple,
            PALETTE_HEX.slate,
          ][f]!;
          const ch = ['B', 'E', 'Q', 'R', 'S', 'T', 'X', 'V'][f]!;
          ctx.fillStyle = PALETTE_HEX.black;
          ctx.fillRect(ox + 1, 1, 14, 14);
          ctx.fillStyle = bg;
          ctx.fillRect(ox + 2, 2, 12, 12);
          drawPixelGlyph(ctx, ch, ox + 6, 5, PALETTE_HEX.black, 1);
        });
        break;

      case 'achievement': {
        const achsByFrame = [...config.achievements].sort((a, b) => a.iconFrame - b.iconFrame);
        createSheetCanvas(scene, entry.key, 16, 16, entry.frames, (ctx, f, ox) => {
          const ach = achsByFrame[f];
          ctx.fillStyle = PALETTE_HEX.black;
          ctx.fillRect(ox + 1, 1, 14, 14);
          ctx.fillStyle = PALETTE_HEX.yellow;
          ctx.fillRect(ox + 2, 2, 12, 12);
          const tag = (ach?.id ?? 'AC').slice(0, 2).toUpperCase();
          drawPixelText(ctx, tag, ox + 4, 5, PALETTE_HEX.black, 1);
        });
        break;
      }

      case 'ui':
        if (entry.key === 'ui_icons') {
          createSheetCanvas(scene, entry.key, 8, 8, 14, (ctx, f, ox) => {
            drawUiIcon(ctx, f, ox);
          });
        } else if (entry.key === 'status_icons') {
          // 10x10 shape-coded status icons (CR-02 / CR-09 colorblind-friendly)
          // 0: chill (cyan diamond), 1: burn (orange flame triangle), 2: shock (sky bolt),
          // 3: hex (purple hexagon), 4: root (lime bind cross), 5: extinguish (silver dark moon)
          createSheetCanvas(scene, entry.key, 10, 10, 6, (ctx, f, ox) => {
            const p = (x: number, y: number, w: number, h: number, c: string): void => {
              ctx.fillStyle = c;
              ctx.fillRect(ox + x, y, w, h);
            };
            p(0, 0, 10, 10, PALETTE_HEX.black);
            if (f === 0) {
              p(4, 1, 2, 8, PALETTE_HEX.cyan);
              p(3, 2, 4, 6, PALETTE_HEX.cyan);
              p(2, 3, 6, 4, PALETTE_HEX.cyan);
              p(1, 4, 8, 2, PALETTE_HEX.sky);
              p(4, 3, 2, 2, PALETTE_HEX.white);
            } else if (f === 1) {
              p(4, 1, 2, 2, PALETTE_HEX.yellow);
              p(3, 3, 4, 2, PALETTE_HEX.orange);
              p(2, 5, 6, 3, PALETTE_HEX.red);
              p(3, 6, 4, 2, PALETTE_HEX.orange);
              p(4, 5, 2, 2, PALETTE_HEX.yellow);
            } else if (f === 2) {
              p(5, 1, 3, 2, PALETTE_HEX.yellow);
              p(3, 3, 4, 2, PALETTE_HEX.sky);
              p(4, 5, 4, 2, PALETTE_HEX.yellow);
              p(2, 7, 3, 2, PALETTE_HEX.sky);
            } else if (f === 3) {
              p(3, 1, 4, 8, PALETTE_HEX.purple);
              p(2, 2, 6, 6, PALETTE_HEX.purple);
              p(1, 3, 8, 4, PALETTE_HEX.red);
              p(3, 3, 4, 4, PALETTE_HEX.white);
              p(4, 4, 2, 2, PALETTE_HEX.purple);
            } else if (f === 4) {
              p(2, 2, 6, 2, PALETTE_HEX.green);
              p(2, 6, 6, 2, PALETTE_HEX.green);
              p(4, 1, 2, 8, PALETTE_HEX.lime);
            } else {
              p(3, 2, 4, 6, PALETTE_HEX.silver);
              p(2, 3, 6, 4, PALETTE_HEX.silver);
              p(4, 3, 4, 4, PALETTE_HEX.black);
            }
          });
        } else if (entry.key === 'ui_panel') {
          createSheetCanvas(scene, entry.key, 16, 16, 1, (ctx, _f, ox) => {
            drawNineSlice(ctx, ox, THEME_HEX.bgDark, THEME_HEX.copperDark, THEME_HEX.copperBright);
          });
        } else if (entry.key === 'ui_button') {
          createSheetCanvas(scene, entry.key, 16, 16, 3, (ctx, f, ox) => {
            const bg =
              f === 0 ? THEME_HEX.bgMid : f === 1 ? THEME_HEX.emberOrange : THEME_HEX.bgDark;
            const hi = f === 1 ? THEME_HEX.emberYellow : f === 2 ? THEME_HEX.textMuted : THEME_HEX.copperBright;
            drawNineSlice(ctx, ox, bg, THEME_HEX.copperDark, hi);
          });
        }
        break;

      case 'fx':
        if (entry.key === 'fx_dot') {
          createSheetCanvas(scene, entry.key, 2, 2, 1, (ctx, _f, ox) => {
            ctx.fillStyle = PALETTE_HEX.white;
            ctx.fillRect(ox, 0, 2, 2);
          });
        } else if (entry.key === 'fx_ring') {
          createSheetCanvas(scene, entry.key, 32, 32, 4, (ctx, f, ox) => {
            const rad = 4 + f * 3;
            ctx.fillStyle = PALETTE_HEX.white;
            for (let a = 0; a < 24; a++) {
              const ang = (a / 24) * Math.PI * 2;
              const px = Math.round(16 + Math.cos(ang) * rad);
              const py = Math.round(16 + Math.sin(ang) * rad);
              ctx.fillRect(ox + px, py, 2, 2);
            }
          });
        } else if (entry.key === 'fx_burst') {
          createSheetCanvas(scene, entry.key, 32, 32, 5, (ctx, f, ox) => {
            const rad = 3 + f * 3;
            const col = f < 2 ? PALETTE_HEX.yellow : f < 4 ? PALETTE_HEX.orange : PALETTE_HEX.red;
            ctx.fillStyle = col;
            ctx.fillRect(ox + 16 - rad, 16 - rad, rad * 2, rad * 2);
            if (f >= 2) {
              ctx.clearRect(ox + 16 - (rad - 3), 16 - (rad - 3), (rad - 3) * 2, (rad - 3) * 2);
            }
          });
        } else if (entry.key === 'fx_arrow') {
          createSheetCanvas(scene, entry.key, 8, 8, 1, (ctx, _f, ox) => {
            ctx.fillStyle = PALETTE_HEX.white;
            ctx.fillRect(ox + 1, 3, 6, 2);
            ctx.fillStyle = PALETTE_HEX.yellow;
            ctx.fillRect(ox + 5, 2, 2, 4);
          });
        } else if (entry.key === 'fx_ball') {
          createSheetCanvas(scene, entry.key, 8, 8, 1, (ctx, _f, ox) => {
            ctx.fillStyle = PALETTE_HEX.orange;
            ctx.fillRect(ox + 2, 2, 4, 4);
            ctx.fillStyle = PALETTE_HEX.yellow;
            ctx.fillRect(ox + 3, 3, 2, 2);
          });
        } else if (entry.key === 'fx_bolt') {
          createSheetCanvas(scene, entry.key, 8, 8, 1, (ctx, _f, ox) => {
            ctx.fillStyle = PALETTE_HEX.cyan;
            ctx.fillRect(ox + 3, 1, 2, 3);
            ctx.fillRect(ox + 2, 4, 3, 3);
          });
        } else if (entry.key === 'fx_rune') {
          // Magenta chain + padlock seal icon (distinct from cyan frost/shield palettes)
          createSheetCanvas(scene, entry.key, 16, 16, 4, (ctx, f, ox) => {
            const dy = f === 1 || f === 2 ? -1 : 0;
            const hi = f % 2 === 0 ? THEME_HEX.debuffLockBright : THEME_HEX.debuffLockMid;
            const main = THEME_HEX.debuffLock;
            const dark = THEME_HEX.debuffLockDeep;
            const p = (x: number, y: number, w: number, h: number, c: string): void => {
              ctx.fillStyle = c;
              ctx.fillRect(ox + x, y + dy, w, h);
            };
            // Diagonal lock chains across corners
            p(1, 2, 3, 2, dark);
            p(2, 3, 3, 2, main);
            p(12, 2, 3, 2, dark);
            p(11, 3, 3, 2, main);
            p(1, 12, 3, 2, dark);
            p(2, 11, 3, 2, main);
            p(12, 12, 3, 2, dark);
            p(11, 11, 3, 2, main);
            // Padlock shackle
            p(5, 2, 6, 5, dark);
            p(6, 3, 4, 4, hi);
            p(7, 4, 2, 3, THEME_HEX.bgDeepest);
            // Padlock body
            p(3, 6, 10, 8, dark);
            p(4, 7, 8, 6, main);
            p(4, 7, 8, 1, hi);
            // Keyhole
            p(7, 9, 2, 3, THEME_HEX.bgDeepest);
          });
        }
        break;
      case 'illustration':
        break;
    }
  }

  // Multi-shape crisp procedural particle frames for upgraded ParticlePool
  createSheetCanvas(scene, 'fx_particle_spark', 6, 2, 1, (ctx) => {
    ctx.fillStyle = PALETTE_HEX.white;
    ctx.fillRect(1, 0, 5, 2);
    ctx.fillStyle = THEME_HEX.emberWhite;
    ctx.fillRect(0, 0, 2, 2);
  });
  createSheetCanvas(scene, 'fx_particle_shard', 4, 4, 1, (ctx) => {
    ctx.fillStyle = PALETTE_HEX.white;
    ctx.fillRect(1, 0, 2, 4);
    ctx.fillRect(0, 1, 4, 2);
  });
  createSheetCanvas(scene, 'fx_particle_smoke', 6, 6, 1, (ctx) => {
    ctx.fillStyle = rgbaStr(PALETTE_HEX.white, 0.35);
    ctx.fillRect(1, 0, 4, 6);
    ctx.fillRect(0, 1, 6, 4);
    ctx.fillStyle = rgbaStr(PALETTE_HEX.white, 0.72);
    ctx.fillRect(1, 1, 4, 4);
    ctx.fillStyle = PALETTE_HEX.white;
    ctx.fillRect(2, 2, 2, 2);
  });
}

export function generateActTilesets(scene: Phaser.Scene, config: GameConfig): void {
  for (const act of config.acts) {
    const theme = ACT_THEMES[act.index] ?? ACT_THEMES[1]!;
    const key = `tileset_a${act.index}`;
    createSheetCanvas(scene, key, 24, 24, 8, (ctx, f, ox) => {
      drawTilesetFrame(ctx, f, ox, theme.ground[1], theme.path[1], theme.ground, theme.path, theme.envAccent);
    });
    const autoKey = `tileset_auto_a${act.index}`;
    createSheetCanvas(scene, autoKey, 24, 24, 23, (ctx, f, ox) => {
      drawAutotileSheetFrame(ctx, f, ox, act.index);
    });
  }
  const t1 = ACT_THEMES[1]!;
  createSheetCanvas(scene, 'tileset_prologue', 24, 24, 8, (ctx, f, ox) => {
    drawTilesetFrame(ctx, f, ox, t1.ground[1], t1.path[1], t1.ground, t1.path, t1.envAccent);
  });
  createSheetCanvas(scene, 'tileset_auto_prologue', 24, 24, 23, (ctx, f, ox) => {
    drawAutotileSheetFrame(ctx, f, ox, 1);
  });
}

export function registerSpriteAnimations(scene: Phaser.Scene, config: GameConfig): void {
  const createSafeAnim = (
    key: string,
    texKey: string,
    endFrame: number,
    frameRate: number,
    repeat: number,
  ): void => {
    if (scene.anims.exists(key)) return;
    const frames = scene.anims.generateFrameNumbers(texKey, { start: 0, end: endFrame });
    if (frames.length === 0) return;
    scene.anims.create({ key, frames, frameRate, repeat });
  };

  for (const enemy of config.enemies.values()) {
    const animKey = `${enemy.spriteKey}_walk`;
    const frameRate = enemy.speed >= 1.8 ? 12 : enemy.speed <= 0.5 ? 4 : 8;
    createSafeAnim(animKey, enemy.spriteKey, 3, frameRate, -1);
  }

  createSafeAnim('fx_ring_play', 'fx_ring', 3, 16, 0);
  createSafeAnim('fx_burst_play', 'fx_burst', 4, 20, 0);
  createSafeAnim('fx_rune_spin', 'fx_rune', 3, 8, -1);
}
