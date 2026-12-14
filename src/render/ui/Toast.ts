import Phaser from 'phaser';
import { getAppContext, type ToastMessage } from '../appContext';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { getUiMetrics } from '../uiCamera';

export class Toast extends Phaser.GameObjects.Container {
  private readonly queue: ToastMessage[] = [];
  private showing = false;
  private unsub: (() => void) | null = null;
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private iconImg: Phaser.GameObjects.Image | null = null;

  constructor(scene: Phaser.Scene) {
    super(scene, Math.round(getUiMetrics(scene).width / 2), -44);
    this.setDepth(DEPTH.TOAST);

    this.bg = scene.add.graphics();
    this.label = createPixelText(scene, 0, 0, '', {
      size: 10,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
      originY: 0.5,
    });
    this.add([this.bg, this.label]);
    this.setVisible(false);
    scene.add.existing(this);

    try {
      const ctx = getAppContext(scene);
      this.unsub = ctx.onToast((msg) => this.enqueue(msg));
    } catch {
      // ignore
    }
  }

  enqueue(msg: ToastMessage): void {
    this.queue.push(msg);
    if (!this.showing) {
      this.showNext();
    }
  }

  private showNext(): void {
    if (!this.scene || this.queue.length === 0) {
      this.showing = false;
      this.setVisible(false);
      return;
    }

    this.showing = true;
    const msg = this.queue.shift()!;
    if (this.iconImg) {
      this.iconImg.destroy();
      this.iconImg = null;
    }

    const m = getUiMetrics(this.scene);
    this.setX(Math.round(m.width / 2));
    this.label.setWordWrapWidth(m.width - 68, true);
    this.label.setText(msg.text);
    const hasIcon = Boolean(msg.icon && this.scene.textures.exists(msg.icon.key));
    const w = Math.min(m.width - 20, Math.max(200, Math.ceil(this.label.width) + (hasIcon ? 48 : 30)));
    const h = Math.max(32, Math.ceil(this.label.height) + 14);

    this.bg.clear();
    this.bg.fillStyle(THEME_NUM.copperDark, 0.96);
    this.bg.fillRect(-Math.round(w / 2), -Math.round(h / 2), w, h);
    this.bg.fillStyle(THEME_NUM.emberOrange, 1);
    this.bg.fillRect(-Math.round(w / 2) + 1, -Math.round(h / 2) + 1, w - 2, h - 2);
    this.bg.fillStyle(THEME_NUM.bgDark, 0.96);
    this.bg.fillRect(-Math.round(w / 2) + 3, -Math.round(h / 2) + 3, w - 6, h - 6);

    if (hasIcon && msg.icon) {
      this.iconImg = this.scene.add
        .image(-Math.round(w / 2) + 18, 0, msg.icon.key, msg.icon.frame)
        .setScale(1.5)
        .setOrigin(0.5, 0.5);
      this.add(this.iconImg);
      this.label.setX(12);
    } else {
      this.label.setX(0);
    }

    this.setY(-28);
    this.setVisible(true);

    const targetY = m.isPortrait ? Math.max(54, m.topBarH + 22) : 48;
    this.scene.tweens.add({
      targets: this,
      y: targetY,
      duration: 180,
      ease: 'Cubic.Out',
      onComplete: () => {
        if (!this.scene) return;
        this.scene.time.delayedCall(2200, () => {
          if (!this.scene) return;
          this.scene.tweens.add({
            targets: this,
            y: -28,
            duration: 160,
            ease: 'Cubic.In',
            onComplete: () => this.showNext(),
          });
        });
      },
    });
  }

  override destroy(fromScene?: boolean): void {
    if (this.unsub) {
      this.unsub();
      this.unsub = null;
    }
    super.destroy(fromScene);
  }
}
