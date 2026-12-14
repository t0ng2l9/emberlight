import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { ConsumableId } from '../../core/types';
import { getAppContext } from '../appContext';
import { isTouchPointer } from '../input/inputMode';
import {
  DEPTH,
  UI_HUD_CONSUMABLE_GAP,
  UI_HUD_CONSUMABLE_SIZE,
  UI_HUD_CONSUMABLE_Y,
  UI_PANEL_X,
} from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiPointerPos, isPortraitLayout } from '../uiCamera';
import type { Tooltip } from '../ui/Tooltip';

const HOTKEYS = ['Z', 'X', 'C'];

export class ConsumableBar {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly isPortrait: boolean;
  private readonly tooltip: Tooltip;
  private readonly onUseSlot: (slot: number) => void;
  private readonly container: Phaser.GameObjects.Container;
  private slotObjects: Phaser.GameObjects.GameObject[] = [];
  private registeredIds: string[] = [];
  private lastSig = '';

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    tooltip: Tooltip,
    onUseSlot: (slot: number) => void,
  ) {
    this.scene = scene;
    this.config = config;
    this.isPortrait = isPortraitLayout(scene);
    this.tooltip = tooltip;
    this.onUseSlot = onUseSlot;
    this.container = addToUiLayer(
      scene,
      scene.add
        .container(this.isPortrait ? 8 : UI_PANEL_X, this.isPortrait ? 618 : UI_HUD_CONSUMABLE_Y)
        .setDepth(DEPTH.HUD + 2),
    );
  }

  sync(slots: readonly (ConsumableId | null)[]): void {
    const sig = `${this.isPortrait ? 'P' : 'L'}|${slots.map((s) => s ?? '-').join('|')}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    this.clearSlots();

    const lbl = createPixelText(this.scene, 0, this.isPortrait ? 12 : 8, this.isPortrait ? '秘药' : '秘药:', {
      size: this.isPortrait ? 11 : 10,
      color: THEME_HEX.textSecondary,
    });
    this.container.add(lbl);
    this.slotObjects.push(lbl);

    const slotW = this.isPortrait ? 44 : UI_HUD_CONSUMABLE_SIZE + 4;
    const slotH = this.isPortrait ? 38 : UI_HUD_CONSUMABLE_SIZE + 4;
    const startX = this.isPortrait ? 38 : 48;
    const step = this.isPortrait ? 52 : UI_HUD_CONSUMABLE_SIZE + UI_HUD_CONSUMABLE_GAP + 6;

    slots.forEach((cid, idx) => {
      const sx = startX + idx * step;
      const box = this.scene.add.graphics();
      box.fillStyle(THEME_NUM.copperDark, 1);
      box.fillRect(sx, 0, slotW, slotH);
      box.fillStyle(cid ? THEME_NUM.copperBright : THEME_NUM.copperMid, 1);
      box.fillRect(sx + 1, 1, slotW - 2, slotH - 2);
      box.fillStyle(THEME_NUM.bgDark, 1);
      box.fillRect(sx + 3, 3, slotW - 6, slotH - 6);
      this.container.add(box);
      this.slotObjects.push(box);

      const hk = createPixelText(this.scene, sx + 4, 2, HOTKEYS[idx] ?? '', {
        size: 10,
        color: THEME_HEX.emberYellow,
      });
      this.container.add(hk);
      this.slotObjects.push(hk);

      const btnId = `battle.consumable.${idx}`;
      try {
        getAppContext(this.scene).buttons.set(btnId, () => this.onUseSlot(idx));
        this.registeredIds.push(btnId);
      } catch {
        // ignore
      }

      if (cid) {
        const def = this.config.consumables.get(cid);
        if (def) {
          const ic = this.scene.add
            .image(sx + Math.round(slotW / 2), Math.round(slotH / 2), 'consumable_icons', def.iconFrame)
            .setScale(this.isPortrait ? 1.9 : 1.75)
            .setOrigin(0.5, 0.5);
          this.container.add(ic);
          this.slotObjects.push(ic);

          const hit = this.scene.add
            .rectangle(sx + Math.round(slotW / 2), Math.round(slotH / 2), slotW + 4, slotH + 4, 0x000000, 0)
            .setInteractive({ useHandCursor: true });
          hit.on('pointerover', (ptr: Phaser.Input.Pointer) => {
            if (isTouchPointer(ptr)) return;
            const p = getUiPointerPos(this.scene, ptr);
            this.tooltip.show(p.x, p.y, def.name, def.description);
          });
          hit.on('pointerout', () => this.tooltip.hide());
          hit.on(
            'pointerdown',
            (
              _ptr: Phaser.Input.Pointer,
              _lx: number,
              _ly: number,
              event: Phaser.Types.Input.EventData,
            ) => {
              event.stopPropagation();
              this.onUseSlot(idx);
            },
          );
          this.container.add(hit);
          this.slotObjects.push(hit);
        }
      }
    });
  }

  private clearSlots(): void {
    for (const id of this.registeredIds) {
      try {
        getAppContext(this.scene).buttons.delete(id);
      } catch {
        // ignore
      }
    }
    this.registeredIds = [];
    for (const o of this.slotObjects) o.destroy();
    this.slotObjects = [];
  }

  destroy(): void {
    this.clearSlots();
    this.container.destroy(true);
  }
}
