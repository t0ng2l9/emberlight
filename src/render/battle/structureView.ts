import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { StructureState } from '../../core/types';
import { DEPTH, tileCenterToScreen } from '../layout';
import { isTouchPointer } from '../input/inputMode';
import { PALETTE_HEX, PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';

interface StructureNode {
  sprite: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Text;
  hpBar: Phaser.GameObjects.Graphics | null;
  lastBadge: string;
  lastBadgeColor: string;
  lastFrame: number;
  lastAlpha: number;
  lastHpSig: string;
}

export class StructureView {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly nodes = new Map<number, StructureNode>();
  private readonly onHover: (s: StructureState | null, wx: number, wy: number) => void;
  private latestStates = new Map<number, StructureState>();

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    onHover: (s: StructureState | null, wx: number, wy: number) => void,
  ) {
    this.scene = scene;
    this.config = config;
    this.onHover = onHover;
  }

  sync(structures: readonly StructureState[]): void {
    const alive = new Set<number>();
    this.latestStates.clear();

    for (const s of structures) {
      alive.add(s.uid);
      this.latestStates.set(s.uid, s);
      const pos = tileCenterToScreen(s.tile.col, s.tile.row);
      const def = this.config.structures.get(s.defId);
      let node = this.nodes.get(s.uid);

      if (!node) {
        const sprite = this.scene.add
          .image(pos.x, pos.y, def?.spriteKey ?? 'structure_spike_trap', 0)
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH.STRUCTURE);
        sprite.setInteractive();
        sprite.on('pointerover', (ptr: Phaser.Input.Pointer) => {
          if (isTouchPointer(ptr)) return;
          const cur = this.latestStates.get(s.uid) ?? null;
          this.onHover(cur, ptr.worldX, ptr.worldY);
        });
        sprite.on('pointerout', () => this.onHover(null, 0, 0));

        const badge = createPixelText(this.scene, pos.x + 7, pos.y + 7, '', {
          size: 7,
          color: PALETTE_HEX.yellow,
          originX: 1,
          originY: 1,
        }).setDepth(DEPTH.STRUCTURE + 1);

        const hpBar =
          def?.kind === 'barricade'
            ? this.scene.add.graphics().setDepth(DEPTH.STRUCTURE + 1)
            : null;
        node = {
          sprite,
          badge,
          hpBar,
          lastBadge: '',
          lastBadgeColor: PALETTE_HEX.yellow,
          lastFrame: 0,
          lastAlpha: 1,
          lastHpSig: '',
        };
        this.nodes.set(s.uid, node);
      }

      const setBadge = (val: string, color: string = PALETTE_HEX.yellow): void => {
        if (val !== node.lastBadge) {
          node.lastBadge = val;
          node.badge.setText(val);
        }
        if (color !== node.lastBadgeColor) {
          node.lastBadgeColor = color;
          node.badge.setColor(color);
        }
      };
      const setVisual = (frame: number, alpha: number): void => {
        if (frame !== node.lastFrame) {
          node.lastFrame = frame;
          node.sprite.setFrame(frame);
        }
        if (alpha !== node.lastAlpha) {
          node.lastAlpha = alpha;
          node.sprite.setAlpha(alpha);
        }
      };

      if (def?.kind === 'barricade') {
        setVisual(s.hp <= s.maxHp * 0.5 ? 1 : 0, 1);
        setBadge('');
        const invuln = s.invulnTicks > 0 ? 1 : 0;
        const hpSig = `${s.hp}/${s.maxHp}|${invuln}`;
        if (node.hpBar && hpSig !== node.lastHpSig) {
          node.lastHpSig = hpSig;
          node.hpBar.clear();
          const ratio = Math.max(0, Math.min(1, s.hp / Math.max(1, s.maxHp)));
          node.hpBar.fillStyle(PALETTE_NUM.black, 1);
          node.hpBar.fillRect(pos.x - 6, pos.y - 10, 12, 3);
          node.hpBar.fillStyle(invuln ? PALETTE_NUM.cyan : PALETTE_NUM.lime, 1);
          node.hpBar.fillRect(pos.x - 5, pos.y - 9, Math.round(10 * ratio), 1);
        }
      } else if (def?.kind === 'trap' && !def.persistent) {
        if (s.charges > 0) {
          setVisual(0, 1);
          setBadge(String(s.charges), PALETTE_HEX.yellow);
        } else {
          // Dormant lit trap awaiting wave-clear auto-reload
          setVisual(1, 0.55);
          setBadge('↻', PALETTE_HEX.cyan);
        }
      } else {
        setVisual(s.charges === 0 && s.remainingTicks <= 0 ? 1 : 0, 1);
        if (s.charges > 0) {
          setBadge(String(s.charges), PALETTE_HEX.yellow);
        } else if (s.remainingTicks > 0) {
          setBadge(`${Math.ceil(s.remainingTicks / 20)}s`, PALETTE_HEX.yellow);
        } else {
          setBadge('', PALETTE_HEX.yellow);
        }
      }
    }

    for (const [uid, node] of this.nodes.entries()) {
      if (!alive.has(uid)) {
        node.sprite.destroy();
        node.badge.destroy();
        node.hpBar?.destroy();
        this.nodes.delete(uid);
      }
    }
  }

  shakeBarricade(uid: number): void {
    const node = this.nodes.get(uid);
    if (!node) return;
    const baseX = node.sprite.x;
    this.scene.tweens.add({
      targets: node.sprite,
      x: baseX + 1,
      duration: 40,
      yoyo: true,
      onComplete: () => {
        if (node.sprite.scene) node.sprite.x = baseX;
      },
    });
  }

  getScreenPos(uid: number): { x: number; y: number } | null {
    const node = this.nodes.get(uid);
    return node ? { x: node.sprite.x, y: node.sprite.y } : null;
  }

  destroy(): void {
    for (const node of this.nodes.values()) {
      node.sprite.destroy();
      node.badge.destroy();
      node.hpBar?.destroy();
    }
    this.nodes.clear();
  }
}
