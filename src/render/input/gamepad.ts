import Phaser from 'phaser';
import { DEPTH, GAME_HEIGHT, GAME_WIDTH, MAP_H, MAP_W, MAP_X, MAP_Y } from '../layout';
import { THEME_NUM } from '../theme';

export interface GamepadBattleCallbacks {
  onMoveCursor: (worldX: number, worldY: number) => void;
  onConfirm: (worldX: number, worldY: number) => void;
  onCancel: () => void;
  onRotateBeam: (deltaDeg10: number) => void;
  onStartOrPause: () => void;
  onCycleSpeed: () => void;
}

/**
 * CR-09: Lightweight HTML5 Gamepad virtual cursor & combat shortcut driver.
 * Zero dependency on Phaser GamepadPlugin config; polls navigator.getGamepads() safely.
 */
export class BattleGamepadController {
  private readonly cursor: Phaser.GameObjects.Graphics;
  private readonly callbacks: GamepadBattleCallbacks;
  private cursorX = MAP_X + MAP_W / 2;
  private cursorY = MAP_Y + MAP_H / 2;
  private visible = false;
  private prevButtons: boolean[] = [];

  constructor(scene: Phaser.Scene, callbacks: GamepadBattleCallbacks) {
    this.callbacks = callbacks;
    this.cursor = scene.add.graphics().setDepth(DEPTH.TOAST - 5).setVisible(false);
    this.redrawCursor();
  }

  private redrawCursor(): void {
    this.cursor.clear();
    this.cursor.lineStyle(2, THEME_NUM.emberYellow, 0.95);
    this.cursor.strokeCircle(this.cursorX, this.cursorY, 7);
    this.cursor.lineBetween(this.cursorX - 10, this.cursorY, this.cursorX - 4, this.cursorY);
    this.cursor.lineBetween(this.cursorX + 4, this.cursorY, this.cursorX + 10, this.cursorY);
    this.cursor.lineBetween(this.cursorX, this.cursorY - 10, this.cursorX, this.cursorY - 4);
    this.cursor.lineBetween(this.cursorX, this.cursorY + 4, this.cursorX, this.cursorY + 10);
  }

  update(deltaMs: number): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const pad = pads.find((p) => p !== null && p.connected);
    if (!pad) return;

    const dt = Math.min(0.05, deltaMs / 1000);
    const axX = Math.abs(pad.axes[0] ?? 0) > 0.2 ? (pad.axes[0] ?? 0) : 0;
    const axY = Math.abs(pad.axes[1] ?? 0) > 0.2 ? (pad.axes[1] ?? 0) : 0;
    if (axX !== 0 || axY !== 0) {
      this.cursorX = Math.max(4, Math.min(GAME_WIDTH - 4, this.cursorX + axX * 260 * dt));
      this.cursorY = Math.max(4, Math.min(GAME_HEIGHT - 4, this.cursorY + axY * 260 * dt));
      this.visible = true;
      this.cursor.setVisible(true);
      this.redrawCursor();
      this.callbacks.onMoveCursor(this.cursorX, this.cursorY);
    }

    const pressed = (idx: number): boolean => Boolean(pad.buttons[idx]?.pressed);
    const justPressed = (idx: number): boolean => pressed(idx) && !this.prevButtons[idx];

    if (justPressed(0)) this.callbacks.onConfirm(this.cursorX, this.cursorY); // A
    if (justPressed(1)) this.callbacks.onCancel(); // B
    if (justPressed(2)) this.callbacks.onStartOrPause(); // X
    if (justPressed(3)) this.callbacks.onCycleSpeed(); // Y
    if (pressed(4)) this.callbacks.onRotateBeam(-60); // LB
    if (pressed(5)) this.callbacks.onRotateBeam(60); // RB

    this.prevButtons = pad.buttons.map((b) => b.pressed);
  }

  isCursorVisible(): boolean {
    return this.visible;
  }

  destroy(): void {
    this.cursor.destroy();
  }
}
