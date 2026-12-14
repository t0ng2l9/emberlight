import Phaser from 'phaser';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { getUiPointerPos } from '../uiCamera';

export interface SliderOptions {
  label: string;
  width: number;
  value: number; // 0..1
  onChange: (value: number) => void;
}

export class Slider extends Phaser.GameObjects.Container {
  private readonly trackGfx: Phaser.GameObjects.Graphics;
  private readonly valueText: Phaser.GameObjects.Text;
  private readonly trackX = 112;
  private readonly trackW: number;
  private value: number;
  private dragging = false;
  private readonly onChangeCb: (v: number) => void;
  private readonly globalMoveHandler: (pointer: Phaser.Input.Pointer) => void;
  private readonly globalUpHandler: () => void;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: SliderOptions) {
    super(scene, Math.round(x), Math.round(y));
    this.value = Math.max(0, Math.min(1, opts.value));
    this.trackW = Math.max(80, Math.round(opts.width) - this.trackX - 52);
    this.onChangeCb = opts.onChange;

    const label = createPixelText(scene, 0, 5, opts.label, { size: 10, color: THEME_HEX.textPrimary });
    this.trackGfx = scene.add.graphics();
    this.valueText = createPixelText(scene, this.trackX + this.trackW + 12, 5, '', {
      size: 10,
      color: THEME_HEX.emberYellow,
    });

    const hit = scene.add.rectangle(
      this.trackX + Math.round(this.trackW / 2),
      11,
      this.trackW + 24,
      34,
      0x000000,
      0,
    );
    hit.setInteractive({ useHandCursor: true });

    const updateFromPointer = (pointer: Phaser.Input.Pointer): void => {
      if (!this.scene) return;
      const mat = this.getWorldTransformMatrix();
      const pt = getUiPointerPos(this.scene, pointer);
      const localX = pt.x - mat.tx;
      const ratio = Math.max(0, Math.min(1, (localX - this.trackX) / this.trackW));
      const stepped = Math.round(ratio * 20) / 20;
      if (stepped !== this.value) {
        this.value = stepped;
        this.redraw();
        this.onChangeCb(this.value);
      }
    };

    hit.on(
      'pointerdown',
      (
        pointer: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        this.dragging = true;
        updateFromPointer(pointer);
      },
    );

    this.globalMoveHandler = (pointer: Phaser.Input.Pointer): void => {
      if (!this.dragging || !pointer.isDown) return;
      updateFromPointer(pointer);
    };
    this.globalUpHandler = (): void => {
      this.dragging = false;
    };

    scene.input.on('pointermove', this.globalMoveHandler);
    scene.input.on('pointerup', this.globalUpHandler);
    scene.input.on('pointerupoutside', this.globalUpHandler);

    this.add([label, this.trackGfx, this.valueText, hit]);
    this.redraw();
    scene.add.existing(this);
  }

  setValue(v: number): void {
    this.value = Math.max(0, Math.min(1, v));
    this.redraw();
  }

  private redraw(): void {
    this.trackGfx.clear();
    this.trackGfx.fillStyle(THEME_NUM.bgDeepest, 1);
    this.trackGfx.fillRect(this.trackX, 7, this.trackW, 8);
    this.trackGfx.fillStyle(THEME_NUM.bgMid, 1);
    this.trackGfx.fillRect(this.trackX + 1, 8, this.trackW - 2, 6);
    const fillW = Math.round((this.trackW - 2) * this.value);
    this.trackGfx.fillStyle(THEME_NUM.emberOrange, 1);
    this.trackGfx.fillRect(this.trackX + 1, 8, fillW, 6);
    const knobX = this.trackX + Math.round(this.trackW * this.value);
    this.trackGfx.fillStyle(THEME_NUM.emberYellow, 1);
    this.trackGfx.fillRect(knobX - 4, 3, 8, 16);
    this.valueText.setText(`${Math.round(this.value * 100)}%`);
  }

  override destroy(fromScene?: boolean): void {
    if (this.scene) {
      this.scene.input.off('pointermove', this.globalMoveHandler);
      this.scene.input.off('pointerup', this.globalUpHandler);
      this.scene.input.off('pointerupoutside', this.globalUpHandler);
    }
    super.destroy(fromScene);
  }
}
