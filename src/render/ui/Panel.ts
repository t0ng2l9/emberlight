import Phaser from 'phaser';
import { THEME_NUM } from '../theme';

export interface PanelOptions {
  bgColor?: number;
  borderColor?: number;
  innerBorderColor?: number;
  alpha?: number;
  rivets?: boolean;
}

export class Panel extends Phaser.GameObjects.Container {
  private readonly gfx: Phaser.GameObjects.Graphics;
  private panelW: number;
  private panelH: number;
  private readonly opts: Required<PanelOptions>;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    width: number,
    height: number,
    opts: PanelOptions = {},
  ) {
    super(scene, Math.round(x), Math.round(y));
    this.panelW = Math.round(width);
    this.panelH = Math.round(height);
    this.opts = {
      bgColor: opts.bgColor ?? THEME_NUM.bgDark,
      borderColor: opts.borderColor ?? THEME_NUM.copperDark,
      innerBorderColor: opts.innerBorderColor ?? THEME_NUM.copperMid,
      alpha: opts.alpha ?? 1,
      rivets: opts.rivets ?? true,
    };
    this.gfx = scene.add.graphics();
    this.add(this.gfx);
    this.redraw();
    scene.add.existing(this);
  }

  resize(width: number, height: number): void {
    this.panelW = Math.round(width);
    this.panelH = Math.round(height);
    this.redraw();
  }

  private redraw(): void {
    const w = this.panelW;
    const h = this.panelH;
    const a = this.opts.alpha;
    const g = this.gfx;
    g.clear();
    if (w <= 0 || h <= 0) return;

    // 1. Outer dark copper outline
    g.fillStyle(this.opts.borderColor, a);
    g.fillRect(0, 0, w, h);

    // 2. Brass mid-rim
    if (w > 2 && h > 2) {
      g.fillStyle(this.opts.innerBorderColor, a);
      g.fillRect(1, 1, w - 2, h - 2);

      // 3. Top & left chamfer highlight (unified top-left light)
      g.fillStyle(THEME_NUM.copperBright, a);
      g.fillRect(1, 1, Math.max(0, w - 3), 1);
      g.fillRect(1, 1, 1, Math.max(0, h - 3));
    }

    // 4. Inner recessed shadow + dark slate-charcoal fill
    if (w > 4 && h > 4) {
      g.fillStyle(THEME_NUM.bgDeepest, a);
      g.fillRect(2, 2, w - 4, h - 4);
    }
    if (w > 6 && h > 6) {
      g.fillStyle(this.opts.bgColor, a);
      g.fillRect(3, 3, w - 6, h - 6);
      // Subtle top inner shadow line
      g.fillStyle(THEME_NUM.bgDeepest, a * 0.45);
      g.fillRect(3, 3, w - 6, 1);
    }

    // 5. Four corner brass rivets
    if (this.opts.rivets && w >= 10 && h >= 10) {
      g.fillStyle(THEME_NUM.copperHighlight, a);
      g.fillRect(1, 1, 1, 1);
      g.fillRect(w - 2, 1, 1, 1);
      g.fillRect(1, h - 2, 1, 1);
      g.fillRect(w - 2, h - 2, 1, 1);
    }
  }
}
