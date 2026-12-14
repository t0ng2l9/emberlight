import Phaser from 'phaser';
import { THEME_NUM } from '../theme';
import { getUiPointerPos } from '../uiCamera';
import { Button } from './Button';

export class ScrollList extends Phaser.GameObjects.Container {
  readonly content: Phaser.GameObjects.Container;
  private readonly maskGfx: Phaser.GameObjects.Graphics;
  private readonly scrollbarGfx: Phaser.GameObjects.Graphics;
  private readonly viewW: number;
  private readonly viewH: number;
  private contentH = 0;
  private scrollY = 0;
  private dragActive = false;
  private dragMoved = false;
  private dragStartY = 0;
  private dragStartScrollY = 0;
  private lastDragEndMs = -1000;
  private readonly wheelHandler: (
    pointer: Phaser.Input.Pointer,
    currentlyOver: Phaser.GameObjects.GameObject[],
    dx: number,
    dy: number,
  ) => void;
  private readonly pointerDownHandler: (pointer: Phaser.Input.Pointer) => void;
  private readonly pointerMoveHandler: (pointer: Phaser.Input.Pointer) => void;
  private readonly pointerUpHandler: () => void;

  constructor(scene: Phaser.Scene, x: number, y: number, width: number, height: number) {
    super(scene, Math.round(x), Math.round(y));
    this.viewW = Math.round(width);
    this.viewH = Math.round(height);

    this.content = scene.add.container(0, 0);
    this.add(this.content);

    this.maskGfx = scene.make.graphics({ x: Math.round(x), y: Math.round(y) });
    this.maskGfx.fillStyle(0xffffff, 1);
    this.maskGfx.fillRect(0, 0, this.viewW - 28, this.viewH);
    const mask = this.maskGfx.createGeometryMask();
    this.content.setMask(mask);

    this.scrollbarGfx = scene.add.graphics();
    this.add(this.scrollbarGfx);

    const upBtn = new Button(scene, this.viewW - 26, 0, {
      label: '^',
      width: 26,
      height: 26,
      fontSize: 10,
      onClick: () => this.scrollBy(-64),
    });
    const downBtn = new Button(scene, this.viewW - 26, this.viewH - 26, {
      label: 'v',
      width: 26,
      height: 26,
      fontSize: 10,
      onClick: () => this.scrollBy(64),
    });
    this.add([upBtn, downBtn]);

    this.wheelHandler = (
      pointer: Phaser.Input.Pointer,
      _over: Phaser.GameObjects.GameObject[],
      _dx: number,
      dy: number,
    ): void => {
      const mat = this.getWorldTransformMatrix();
      const pt = getUiPointerPos(scene, pointer);
      if (
        pt.x >= mat.tx &&
        pt.x <= mat.tx + this.viewW &&
        pt.y >= mat.ty &&
        pt.y <= mat.ty + this.viewH
      ) {
        this.scrollBy(dy > 0 ? 48 : -48);
      }
    };

    this.pointerDownHandler = (pointer: Phaser.Input.Pointer): void => {
      if (pointer.rightButtonDown()) return;
      const pt = getUiPointerPos(scene, pointer);
      if (!this.isPointInside(pt.x, pt.y)) return;
      if (this.contentH <= this.viewH) return;
      this.dragActive = true;
      this.dragMoved = false;
      this.dragStartY = pt.y;
      this.dragStartScrollY = this.scrollY;
    };

    this.pointerMoveHandler = (pointer: Phaser.Input.Pointer): void => {
      if (!this.dragActive || !pointer.isDown) return;
      const pt = getUiPointerPos(scene, pointer);
      const dy = pt.y - this.dragStartY;
      if (!this.dragMoved && Math.abs(dy) >= 8) {
        this.dragMoved = true;
      }
      if (this.dragMoved) {
        this.setScroll(this.dragStartScrollY - dy);
      }
    };

    this.pointerUpHandler = (): void => {
      if (!this.dragActive) return;
      if (this.dragMoved && this.scene) {
        this.lastDragEndMs = this.scene.time.now;
      }
      this.dragActive = false;
      this.dragMoved = false;
    };

    scene.input.on('wheel', this.wheelHandler);
    scene.input.on('pointerdown', this.pointerDownHandler);
    scene.input.on('pointermove', this.pointerMoveHandler);
    scene.input.on('pointerup', this.pointerUpHandler);
    scene.input.on('pointerupoutside', this.pointerUpHandler);
    scene.add.existing(this);
  }

  isPointInside(uiX: number, uiY: number): boolean {
    const mat = this.getWorldTransformMatrix();
    return (
      uiX >= mat.tx &&
      uiX <= mat.tx + this.viewW - 26 &&
      uiY >= mat.ty &&
      uiY <= mat.ty + this.viewH
    );
  }

  isPointerInside(pointer: Phaser.Input.Pointer): boolean {
    if (!this.scene) return false;
    const pt = getUiPointerPos(this.scene, pointer);
    return this.isPointInside(pt.x, pt.y);
  }

  wasRecentlyDragged(): boolean {
    if (this.dragMoved) return true;
    if (!this.scene) return false;
    return this.scene.time.now - this.lastDragEndMs < 180;
  }

  getScroll(): number {
    return this.scrollY;
  }

  setContentHeight(h: number): void {
    this.contentH = Math.max(0, Math.round(h));
    this.scrollBy(0);
  }

  scrollBy(delta: number): void {
    const maxScroll = Math.max(0, this.contentH - this.viewH);
    this.scrollY = Math.max(0, Math.min(maxScroll, this.scrollY + delta));
    this.content.setY(-Math.round(this.scrollY));
    this.redrawScrollbar();
  }

  setScroll(y: number): void {
    const maxScroll = Math.max(0, this.contentH - this.viewH);
    this.scrollY = Math.max(0, Math.min(maxScroll, y));
    this.content.setY(-Math.round(this.scrollY));
    this.redrawScrollbar();
  }

  private redrawScrollbar(): void {
    this.scrollbarGfx.clear();
    const trackTop = 30;
    const trackH = this.viewH - 60;
    if (trackH <= 12 || this.contentH <= this.viewH) return;

    const trackX = this.viewW - 16;
    this.scrollbarGfx.fillStyle(THEME_NUM.bgMid, 0.75);
    this.scrollbarGfx.fillRect(trackX, trackTop, 6, trackH);

    const maxScroll = Math.max(1, this.contentH - this.viewH);
    const thumbH = Math.max(22, Math.round(trackH * (this.viewH / this.contentH)));
    const thumbY = trackTop + Math.round(((trackH - thumbH) * this.scrollY) / maxScroll);
    this.scrollbarGfx.fillStyle(THEME_NUM.copperBright, 0.9);
    this.scrollbarGfx.fillRect(trackX, thumbY, 6, thumbH);
  }

  override destroy(fromScene?: boolean): void {
    if (this.scene) {
      this.scene.input.off('wheel', this.wheelHandler);
      this.scene.input.off('pointerdown', this.pointerDownHandler);
      this.scene.input.off('pointermove', this.pointerMoveHandler);
      this.scene.input.off('pointerup', this.pointerUpHandler);
      this.scene.input.off('pointerupoutside', this.pointerUpHandler);
    }
    this.content.clearMask(true);
    this.maskGfx.destroy();
    super.destroy(fromScene);
  }
}
