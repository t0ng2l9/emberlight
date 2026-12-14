import Phaser from 'phaser';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { Button } from './Button';
import { Panel } from './Panel';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmId?: string;
  cancelId?: string;
  onConfirm: () => void;
  onCancel?: () => void;
}

export class ConfirmDialog extends Phaser.GameObjects.Container {
  private readonly confirmBtn: Button;
  private readonly cancelBtn: Button;

  constructor(scene: Phaser.Scene, opts: ConfirmDialogOptions) {
    super(scene, 0, 0);
    addToUiLayer(scene, this);
    this.setDepth(DEPTH.DIALOG);

    const m = getUiMetrics(scene);
    const backdrop = scene.add.rectangle(
      m.width / 2,
      m.height / 2,
      m.width,
      m.height,
      THEME_NUM.bgDeepest,
      0.76,
    );
    backdrop.setInteractive();

    const w = Math.min(440, m.width - 32);
    const h = m.isPortrait ? 236 : 212;
    const px = Math.round((m.width - w) / 2);
    const py = Math.round((m.height - h) / 2);

    const panel = new Panel(scene, px, py, w, h, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.emberOrange,
    });

    const title = createPixelText(scene, px + w / 2, py + 22, opts.title, {
      size: 20,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
      originY: 0,
    });

    const msg = createPixelText(scene, px + w / 2, py + 62, opts.message, {
      size: m.isPortrait ? 12 : 10,
      color: THEME_HEX.textPrimary,
      align: 'center',
      wordWrapWidth: w - 48,
      lineSpacing: 5,
      originX: 0.5,
      originY: 0,
    });

    const btnW = Math.min(168, Math.floor((w - 64) / 2));
    const btnH = m.isPortrait ? 40 : 32;
    const btnY = py + h - btnH - 20;

    this.confirmBtn = new Button(scene, px + 24, btnY, {
      id: opts.confirmId ?? 'dialog.confirm',
      label: opts.confirmLabel ?? '确认',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 12 : 10,
      variant: 'primary',
      onClick: () => {
        const cb = opts.onConfirm;
        this.destroy();
        cb();
      },
    });

    this.cancelBtn = new Button(scene, px + w - btnW - 24, btnY, {
      id: opts.cancelId ?? 'dialog.cancel',
      label: opts.cancelLabel ?? '取消',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 12 : 10,
      variant: 'secondary',
      onClick: () => {
        const cb = opts.onCancel;
        this.destroy();
        cb?.();
      },
    });

    this.add([backdrop, panel, title, msg, this.confirmBtn, this.cancelBtn]);
    scene.add.existing(this);
  }
}
