import Phaser from 'phaser';
import { getAppContext } from '../appContext';
import { isTouchPointer } from '../input/inputMode';
import { PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';

export type ButtonVariant = 'primary' | 'secondary' | 'danger';

export interface ButtonOptions {
  id?: string;
  label: string;
  width: number;
  height: number;
  fontSize?: number;
  disabled?: boolean;
  variant?: ButtonVariant;
  bgColor?: number;
  hoverColor?: number;
  textColor?: string;
  hitPad?: number;
  onClick: () => void;
  onHover?: (ptr: Phaser.Input.Pointer) => void;
  onHoverOut?: () => void;
  onDisabledClick?: (ptr: Phaser.Input.Pointer) => void;
}

export class Button extends Phaser.GameObjects.Container {
  private readonly bg: Phaser.GameObjects.Graphics;
  private readonly labelText: Phaser.GameObjects.Text;
  private readonly hitZone: Phaser.GameObjects.Rectangle;
  private readonly btnW: number;
  private readonly btnH: number;
  private readonly variant: ButtonVariant;
  private readonly bgColor: number;
  private readonly hoverColor: number;
  private readonly textColor: string;
  private readonly onClickCb: () => void;
  private readonly onHoverCb: ((ptr: Phaser.Input.Pointer) => void) | undefined;
  private readonly onHoverOutCb: (() => void) | undefined;
  private readonly onDisabledClickCb: ((ptr: Phaser.Input.Pointer) => void) | undefined;
  private readonly buttonId: string | undefined;
  private isDisabled: boolean;
  private isHovered = false;
  private isPressed = false;
  private registered = false;
  private currentLabel: string;
  private currentTextColor: string;

  constructor(scene: Phaser.Scene, x: number, y: number, opts: ButtonOptions) {
    super(scene, Math.round(x), Math.round(y));
    this.btnW = Math.round(opts.width);
    this.btnH = Math.round(opts.height);

    // Infer semantic variant from legacy green/red overrides if variant isn't explicit
    if (opts.variant) {
      this.variant = opts.variant;
    } else if (opts.bgColor === PALETTE_NUM.green) {
      this.variant = 'primary';
    } else if (opts.bgColor === PALETTE_NUM.red) {
      this.variant = 'danger';
    } else {
      this.variant = 'secondary';
    }

    if (this.variant === 'primary') {
      this.bgColor = THEME_NUM.emberOrange;
      this.hoverColor = THEME_NUM.emberYellow;
      this.textColor = opts.textColor ?? THEME_HEX.copperDark;
    } else if (this.variant === 'danger') {
      this.bgColor = THEME_NUM.emberDarkRed;
      this.hoverColor = THEME_NUM.emberRed;
      this.textColor = opts.textColor ?? THEME_HEX.hpBright;
    } else {
      this.bgColor = opts.bgColor === PALETTE_NUM.blue ? THEME_NUM.copperMid : THEME_NUM.bgMid;
      this.hoverColor = THEME_NUM.bgLight;
      this.textColor = opts.textColor ?? THEME_HEX.textPrimary;
    }

    this.onClickCb = opts.onClick;
    this.onHoverCb = opts.onHover;
    this.onHoverOutCb = opts.onHoverOut;
    this.onDisabledClickCb = opts.onDisabledClick;
    this.buttonId = opts.id;
    this.isDisabled = Boolean(opts.disabled);
    this.currentLabel = opts.label;
    this.currentTextColor = this.textColor;

    this.bg = scene.add.graphics();
    this.labelText = createPixelText(
      scene,
      Math.round(this.btnW / 2),
      Math.round(this.btnH / 2),
      opts.label,
      {
        size: opts.fontSize ?? 10,
        color: this.textColor,
        originX: 0.5,
        originY: 0.5,
        stroke: this.variant !== 'primary',
      },
    );

    const pad = opts.hitPad ?? 0;
    const isSmallIconBtn = this.btnW <= 28 && this.btnH <= 28;
    const hitW = pad > 0 ? this.btnW + pad * 2 : isSmallIconBtn ? Math.max(this.btnW, 34) : this.btnW;
    const hitH = pad > 0 ? this.btnH + pad * 2 : isSmallIconBtn ? Math.max(this.btnH, 34) : this.btnH;

    this.hitZone = scene.add.rectangle(
      Math.round(this.btnW / 2),
      Math.round(this.btnH / 2),
      hitW,
      hitH,
      0x000000,
      0,
    );
    this.hitZone.setInteractive({ useHandCursor: !this.isDisabled });

    this.hitZone.on('pointerover', (ptr: Phaser.Input.Pointer) => {
      if (isTouchPointer(ptr)) return;
      this.onHoverCb?.(ptr);
      if (this.isDisabled) return;
      this.isHovered = true;
      this.redraw();
    });
    this.hitZone.on('pointerout', () => {
      this.onHoverOutCb?.();
      this.isHovered = false;
      this.isPressed = false;
      this.redraw();
    });
    this.hitZone.on(
      'pointerdown',
      (
        ptr: Phaser.Input.Pointer,
        _lx: number,
        _ly: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        if (this.isDisabled) {
          this.onDisabledClickCb?.(ptr);
          this.trigger();
          return;
        }
        this.isPressed = true;
        this.redraw();
        this.trigger();
      },
    );
    this.hitZone.on('pointerup', () => {
      if (!this.isPressed) return;
      this.isPressed = false;
      this.redraw();
    });

    this.add([this.bg, this.labelText, this.hitZone]);
    this.redraw();
    scene.add.existing(this);

    if (this.buttonId) {
      try {
        const ctx = getAppContext(scene);
        ctx.buttons.set(this.buttonId, () => this.trigger());
        this.registered = true;
      } catch {
        // Scene without AppContext
      }
    }
  }

  trigger(): void {
    if (this.isDisabled) {
      try {
        getAppContext(this.scene).audio.playSfx('sfx_error');
      } catch {
        // ignore
      }
      return;
    }
    try {
      getAppContext(this.scene).audio.playSfx('sfx_click');
    } catch {
      // ignore
    }
    this.onClickCb();
  }

  setLabel(label: string): void {
    if (label === this.currentLabel) return;
    this.currentLabel = label;
    this.labelText.setText(label);
  }

  setDisabled(disabled: boolean): void {
    if (disabled === this.isDisabled) return;
    this.isDisabled = disabled;
    if (this.isDisabled) {
      this.isHovered = false;
      this.isPressed = false;
    }
    if (this.hitZone.input) {
      this.hitZone.input.cursor = this.isDisabled ? 'default' : 'pointer';
    }
    this.redraw();
  }

  private redraw(): void {
    const g = this.bg;
    const w = this.btnW;
    const h = this.btnH;
    g.clear();

    const dy = this.isPressed ? 1 : 0;
    const fill = this.isDisabled
      ? THEME_NUM.bgDark
      : this.isHovered
        ? this.hoverColor
        : this.bgColor;

    const outer = THEME_NUM.copperDark;
    const rim = this.isDisabled
      ? THEME_NUM.textMuted
      : this.variant === 'primary'
        ? THEME_NUM.copperHighlight
        : this.variant === 'danger'
          ? THEME_NUM.emberRed
          : this.isHovered
            ? THEME_NUM.copperHighlight
            : THEME_NUM.copperBright;

    // Subtle drop shadow under active buttons
    if (!this.isDisabled && !this.isPressed) {
      g.fillStyle(THEME_NUM.bgDeepest, 0.7);
      g.fillRect(1, h - 1, Math.max(0, w - 1), 1);
    }

    g.fillStyle(outer, 1);
    g.fillRect(0, dy, w, h);

    if (w > 2 && h > 2) {
      g.fillStyle(this.variant === 'danger' ? THEME_NUM.emberDarkRed : THEME_NUM.copperMid, 1);
      g.fillRect(1, 1 + dy, w - 2, h - 2);

      // Top-left bevel highlight
      g.fillStyle(rim, 1);
      g.fillRect(1, 1 + dy, Math.max(0, w - 3), 1);
      g.fillRect(1, 1 + dy, 1, Math.max(0, h - 3));
    }

    if (w > 4 && h > 4) {
      g.fillStyle(fill, 1);
      g.fillRect(2, 2 + dy, w - 4, h - 4);
      if (this.variant === 'primary' && !this.isDisabled) {
        g.fillStyle(THEME_NUM.emberWhite, 0.35);
        g.fillRect(2, 2 + dy, w - 4, 1);
      }
    }

    this.labelText.setY(Math.round(h / 2) + dy);
    const nextColor = this.isDisabled ? THEME_HEX.textMuted : this.textColor;
    if (nextColor !== this.currentTextColor) {
      this.currentTextColor = nextColor;
      this.labelText.setColor(nextColor);
    }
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
