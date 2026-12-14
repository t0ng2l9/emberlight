import Phaser from 'phaser';
import { getAppContext } from '../appContext';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';

export interface ToggleOptions {
  id?: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export class Toggle extends Phaser.GameObjects.Container {
  private readonly box: Phaser.GameObjects.Graphics;
  private checked: boolean;
  private readonly onChangeCb: (v: boolean) => void;
  private readonly buttonId: string | undefined;
  private registered = false;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: ToggleOptions) {
    super(scene, Math.round(x), Math.round(y));
    this.checked = opts.checked;
    this.onChangeCb = opts.onChange;
    this.buttonId = opts.id;

    this.box = scene.add.graphics();
    const label = createPixelText(scene, 28, 4, opts.label, { size: 10, color: THEME_HEX.textPrimary });
    const hit = scene.add.rectangle(116, 10, 232, 34, 0x000000, 0);
    hit.setInteractive({ useHandCursor: true });
    hit.on(
      'pointerdown',
      (
        _ptr: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        this.toggle();
      },
    );

    this.add([this.box, label, hit]);
    this.redraw();
    scene.add.existing(this);

    if (this.buttonId) {
      try {
        getAppContext(scene).buttons.set(this.buttonId, () => this.toggle());
        this.registered = true;
      } catch {
        // ignore
      }
    }
  }

  toggle(): void {
    this.checked = !this.checked;
    this.redraw();
    try {
      getAppContext(this.scene).audio.playSfx('sfx_click');
    } catch {
      // ignore
    }
    this.onChangeCb(this.checked);
  }

  private redraw(): void {
    this.box.clear();
    this.box.fillStyle(THEME_NUM.copperDark, 1);
    this.box.fillRect(0, 1, 18, 18);
    this.box.fillStyle(THEME_NUM.copperMid, 1);
    this.box.fillRect(2, 3, 14, 14);
    this.box.fillStyle(this.checked ? THEME_NUM.emberOrange : THEME_NUM.bgDeepest, 1);
    this.box.fillRect(4, 5, 10, 10);
  }

  override destroy(fromScene?: boolean): void {
    if (this.registered && this.buttonId && this.scene) {
      try {
        getAppContext(this.scene).buttons.delete(this.buttonId);
      } catch {
        // ignore
      }
      this.registered = false;
    }
    super.destroy(fromScene);
  }
}
