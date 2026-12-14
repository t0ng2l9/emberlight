import Phaser from 'phaser';
import type { RelicDef } from '../../core/types';
import { isTouchPointer } from '../input/inputMode';
import { PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX } from '../theme';
import { getUiPointerPos } from '../uiCamera';
import type { Tooltip } from './Tooltip';

export interface RelicIconOptions {
  relic: RelicDef;
  counter?: number;
  used?: boolean;
  scale?: number;
  tooltip?: Tooltip;
}

export class RelicIcon extends Phaser.GameObjects.Container {
  readonly relicId: string;
  private readonly img: Phaser.GameObjects.Image;
  private readonly counterText: Phaser.GameObjects.Text;
  private pinnedOpen = false;
  private dismissHandler: (() => void) | null = null;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: RelicIconOptions) {
    super(scene, Math.round(x), Math.round(y));
    this.relicId = opts.relic.id;
    const scale = opts.scale ?? 1.5;
    const box = Math.round(16 * scale);

    this.img = scene.add
      .image(box / 2, box / 2, 'relic_icons', opts.relic.iconFrame)
      .setScale(scale)
      .setOrigin(0.5, 0.5);
    if (opts.used) {
      this.img.setAlpha(0.45);
    }

    this.counterText = createPixelText(
      scene,
      box - 1,
      box - 1,
      opts.counter && opts.counter > 0 ? String(opts.counter) : '',
      {
        size: 10,
        color: THEME_HEX.emberYellow,
        originX: 1,
        originY: 1,
      },
    );

    const hitSize = Math.max(box, 30);
    const hit = scene.add.rectangle(box / 2, box / 2, hitSize, hitSize, 0x000000, 0);
    hit.setInteractive({ useHandCursor: false });
    hit.on('pointerover', (ptr: Phaser.Input.Pointer) => {
      if (isTouchPointer(ptr)) return;
      const p = getUiPointerPos(scene, ptr);
      opts.tooltip?.show(p.x, p.y, opts.relic.name, opts.relic.description);
    });
    hit.on('pointerout', () => {
      if (this.pinnedOpen) return;
      opts.tooltip?.hide();
    });
    hit.on(
      'pointerdown',
      (
        ptr: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        if (!isTouchPointer(ptr) || !opts.tooltip) return;
        event.stopPropagation();
        if (this.pinnedOpen) {
          this.closePinned(opts.tooltip);
          return;
        }
        const p = getUiPointerPos(scene, ptr);
        opts.tooltip.show(p.x, p.y, opts.relic.name, opts.relic.description);
        this.pinnedOpen = true;
        this.clearDismiss();
        this.dismissHandler = (): void => {
          this.closePinned(opts.tooltip);
        };
        scene.time.delayedCall(0, () => {
          if (this.pinnedOpen && this.scene && this.dismissHandler) {
            this.scene.input.once('pointerdown', this.dismissHandler);
          }
        });
      },
    );

    this.add([this.img, this.counterText, hit]);
    scene.add.existing(this);
  }

  private clearDismiss(): void {
    if (this.dismissHandler && this.scene) {
      this.scene.input.off('pointerdown', this.dismissHandler);
    }
    this.dismissHandler = null;
  }

  private closePinned(tooltip?: Tooltip): void {
    this.pinnedOpen = false;
    this.clearDismiss();
    tooltip?.hide();
  }

  setCounter(counter: number): void {
    this.counterText.setText(counter > 0 ? String(counter) : '');
  }

  flash(): void {
    if (!this.scene) return;
    this.scene.tweens.add({
      targets: this.img,
      tintFill: true,
      alpha: 0.4,
      duration: 90,
      yoyo: true,
      repeat: 1,
      onStart: () => {
        this.img.setTint(PALETTE_NUM.yellow);
      },
      onComplete: () => {
        this.img.clearTint();
        this.img.setAlpha(1);
      },
    });
  }

  override destroy(fromScene?: boolean): void {
    this.clearDismiss();
    super.destroy(fromScene);
  }
}
