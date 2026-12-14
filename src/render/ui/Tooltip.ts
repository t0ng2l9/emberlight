import Phaser from 'phaser';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';

export class Tooltip extends Phaser.GameObjects.Container {
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly bodyText: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    super(scene, 0, 0);
    this.setDepth(DEPTH.TOAST - 10);
    this.bg = scene.add.graphics();
    this.titleText = createPixelText(scene, 10, 8, '', {
      size: 10,
      color: THEME_HEX.emberYellow,
    });
    this.bodyText = createPixelText(scene, 10, 24, '', {
      size: 10,
      color: THEME_HEX.textPrimary,
      wordWrapWidth: 240,
      lineSpacing: 3,
    });
    this.add([this.bg, this.titleText, this.bodyText]);
    this.setVisible(false);
    scene.add.existing(this);
    addToUiLayer(scene, this);
  }

  show(x: number, y: number, title: string, body: string): void {
    const m = getUiMetrics(this.scene);
    this.bodyText.setWordWrapWidth(m.isPortrait ? 216 : 240, true);
    this.titleText.setText(title);
    this.bodyText.setText(body);
    const w = Math.min(
      m.width - 16,
      Math.max(150, Math.ceil(Math.max(this.titleText.width, this.bodyText.width)) + 20),
    );
    const h = Math.ceil(this.titleText.height + (body ? this.bodyText.height + 10 : 4)) + 16;

    this.bg.clear();
    this.bg.fillStyle(THEME_NUM.copperDark, 0.98);
    this.bg.fillRect(0, 0, w, h);
    this.bg.fillStyle(THEME_NUM.copperMid, 1);
    this.bg.fillRect(1, 1, w - 2, h - 2);
    this.bg.fillStyle(THEME_NUM.bgDeepest, 0.96);
    this.bg.fillRect(3, 3, w - 6, h - 6);

    let px = Math.round(x + 12);
    let py = Math.round(y - h - 8);
    if (px + w > m.width - 8) px = Math.round(m.width - w - 8);
    if (px < 8) px = 8;
    if (py < 8) py = Math.round(y + 18);
    if (py + h > m.height - 8) py = Math.round(m.height - h - 8);

    this.setPosition(px, py);
    this.setVisible(true);
  }

  hide(): void {
    this.setVisible(false);
  }
}
