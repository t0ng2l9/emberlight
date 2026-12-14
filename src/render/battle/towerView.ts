import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import { isTowerFortified } from '../../core/sim/enemyAbilities';
import type { ActiveTowerLink, TowerLinkKind } from '../../core/sim/synergy';
import type { TileCoord, TowerState, Vec2 } from '../../core/types';
import {
  DEPTH,
  MAP_H,
  MAP_W,
  MAP_X,
  MAP_Y,
  TILE,
  tileCenterToScreen,
  worldToScreen,
} from '../layout';
import { PALETTE_HEX, PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';

const LINK_COLOR: Readonly<Record<TowerLinkKind, number>> = {
  emberEnchant: THEME_NUM.emberOrange,
  thermalResonance: THEME_NUM.frostBright,
  arcCircuit: THEME_NUM.lightningBright,
  killboxCross: THEME_NUM.copperBright,
  soulMark: THEME_NUM.hexBright,
  chargeRelay: THEME_NUM.emberYellow,
};

const LINK_HEX: Readonly<Record<TowerLinkKind, string>> = {
  emberEnchant: THEME_HEX.emberOrange,
  thermalResonance: THEME_HEX.frostBright,
  arcCircuit: THEME_HEX.lightningBright,
  killboxCross: THEME_HEX.copperHighlight,
  soulMark: THEME_HEX.hexBright,
  chargeRelay: THEME_HEX.emberYellow,
};

const MAX_LINK_PILLS = 8;

interface LinkPill {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  text: Phaser.GameObjects.Text;
  lastLabel: string;
  lastColor: number;
  halfW: number;
}

interface TowerNode {
  tile: TileCoord;
  sprite: Phaser.GameObjects.Image;
  rune: Phaser.GameObjects.Sprite | null;
  tierGfx: Phaser.GameObjects.Graphics;
  lastLevel: number;
  slowBadge: Phaser.GameObjects.Container | null;
}

export class TowerView {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly nodes = new Map<number, TowerNode>();
  private readonly linkGfx: Phaser.GameObjects.Graphics;
  private readonly selectRingGfx: Phaser.GameObjects.Graphics;
  private readonly statusGfx: Phaser.GameObjects.Graphics;
  private readonly linkPillPool: LinkPill[] = [];
  private readonly highlightedLinksBuf: ActiveTowerLink[] = [];
  private readonly pillXBuf: number[] = [];
  private readonly pillYBuf: number[] = [];
  private readonly onSelect: (uid: number) => void;
  private selectedUid: number | null = null;

  constructor(scene: Phaser.Scene, config: GameConfig, onSelect: (uid: number) => void) {
    this.scene = scene;
    this.config = config;
    this.onSelect = onSelect;
    this.linkGfx = scene.add.graphics().setDepth(DEPTH.TOWER_BASE - 0.5);
    this.selectRingGfx = scene.add.graphics().setDepth(DEPTH.TOWER_BASE - 0.1);
    this.statusGfx = scene.add.graphics().setDepth(DEPTH.TOWER_BASE + 12);
  }

  setSelected(uid: number | null): void {
    this.selectedUid = uid;
  }

  sync(
    towers: readonly TowerState[],
    getRange?: (uid: number) => number,
    links: readonly ActiveTowerLink[] = [],
  ): void {
    const alive = new Set<number>();
    const now = this.scene.time.now;

    // Draw live spatial synergy beams beneath towers + collect highlighted links for selected tower
    this.linkGfx.clear();
    this.selectRingGfx.clear();
    this.statusGfx.clear();
    this.highlightedLinksBuf.length = 0;

    for (let idx = 0; idx < links.length; idx++) {
      const link = links[idx]!;
      const p1 = worldToScreen(link.fromPos.x, link.fromPos.y);
      const p2 = worldToScreen(link.toPos.x, link.toPos.y);
      const col = LINK_COLOR[link.kind];
      const highlighted =
        this.selectedUid !== null &&
        (link.fromUid === this.selectedUid || (!link.toIsStructure && link.toUid === this.selectedUid));
      if (highlighted) {
        this.highlightedLinksBuf.push(link);
      }
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.005 + idx * 1.1);
      // Soft outer glow + crisp inner conduit
      this.linkGfx.lineStyle(highlighted ? 3.5 : 2.5, col, highlighted ? 0.34 : 0.14 + pulse * 0.08);
      this.linkGfx.lineBetween(p1.x, p1.y, p2.x, p2.y);
      this.linkGfx.lineStyle(highlighted ? 1.5 : 1, col, highlighted ? 0.92 : 0.42 + pulse * 0.2);
      this.linkGfx.lineBetween(p1.x, p1.y, p2.x, p2.y);
      // Animated energy bead gliding along conduit
      const u = (now * 0.00055 + idx * 0.29) % 1;
      const bx = p1.x + (p2.x - p1.x) * u;
      const by = p1.y + (p2.y - p1.y) * u;
      this.linkGfx.fillStyle(THEME_NUM.emberWhite, highlighted ? 0.95 : 0.65);
      this.linkGfx.fillCircle(bx, by, highlighted ? 2 : 1.4);
    }

    this.syncSelectedLinkPills(this.highlightedLinksBuf);

    for (const t of towers) {
      alive.add(t.uid);
      let node = this.nodes.get(t.uid);
      const pos = tileCenterToScreen(t.tile.col, t.tile.row);

      if (!node) {
        const def = this.config.towers.get(t.defId);
        const key = def?.spriteKey ?? 'tower_arrow_tower';
        const sprite = this.scene.add
          .image(pos.x, pos.y, key, Math.min(2, t.level - 1))
          .setOrigin(0.5, 0.5)
          .setDepth(DEPTH.TOWER_BASE + t.tile.row);
        sprite.setInteractive(
          new Phaser.Geom.Rectangle(-2, -2, 28, 28),
          Phaser.Geom.Rectangle.Contains,
        );
        if (sprite.input) {
          sprite.input.cursor = 'pointer';
        }
        sprite.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
          if (ptr.rightButtonDown()) return;
          this.onSelect(t.uid);
        });

        const tierGfx = this.scene.add
          .graphics()
          .setDepth(DEPTH.TOWER_BASE + t.tile.row - 0.2)
          .setVisible(false);
        node = {
          tile: { ...t.tile },
          sprite,
          rune: null,
          tierGfx,
          lastLevel: 0,
          slowBadge: null,
        };
        this.nodes.set(t.uid, node);
      }

      // Level 1 -> 2 -> 3 visual tier pedestal evolution (cached; only redrawn when level changes)
      if (t.level !== node.lastLevel) {
        node.lastLevel = t.level;
        node.sprite.setFrame(Math.min(2, t.level - 1));
        node.tierGfx.clear();
        if (t.level >= 2) {
          node.tierGfx.lineStyle(1, THEME_NUM.copperBright, 0.85);
          node.tierGfx.strokeRect(pos.x - 7, pos.y - 7, 14, 14);
        }
        if (t.level >= 3) {
          node.tierGfx.lineStyle(1, THEME_NUM.emberYellow, 0.9);
          node.tierGfx.strokeCircle(pos.x, pos.y + 1, 7);
          node.tierGfx.fillStyle(THEME_NUM.emberYellow, 1);
          node.tierGfx.fillRect(pos.x - 7, pos.y - 7, 2, 2);
          node.tierGfx.fillRect(pos.x + 5, pos.y - 7, 2, 2);
          node.tierGfx.fillRect(pos.x - 7, pos.y + 5, 2, 2);
          node.tierGfx.fillRect(pos.x + 5, pos.y + 5, 2, 2);
        }
        node.tierGfx.setVisible(t.level >= 2);
      }

      // 1. Disabled state: desaturated gray tower + magenta chain padlock + countdown arc
      if (t.disabledTicks > 0) {
        node.sprite.setTint(THEME_NUM.disabledTint).setAlpha(0.84);
        if (!node.rune) {
          node.rune = this.scene.add
            .sprite(pos.x, pos.y, 'fx_rune', 0)
            .setDepth(DEPTH.TOWER_BASE + t.tile.row + 0.5);
          if (this.scene.anims.exists('fx_rune_spin')) {
            node.rune.play('fx_rune_spin');
          }
        }
        const total = Math.max(t.disabledTotalTicks ?? t.disabledTicks, t.disabledTicks, 1);
        const ratio = Math.max(0, Math.min(1, t.disabledTicks / total));
        const arcR = 11;
        this.statusGfx.lineStyle(2, THEME_NUM.debuffLockDark, 0.65);
        this.statusGfx.strokeCircle(pos.x, pos.y, arcR);
        this.statusGfx.lineStyle(2, THEME_NUM.debuffLock, 0.95);
        this.statusGfx.beginPath();
        this.statusGfx.arc(
          pos.x,
          pos.y,
          arcR,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * ratio,
          false,
        );
        this.statusGfx.strokePath();
      } else {
        node.sprite.clearTint().setAlpha(1);
        if (node.rune) {
          node.rune.destroy();
          node.rune = null;
        }
      }

      // 2. Spore cooldown debuff: drifting green spore particles + '慢' corner badge
      if (t.sporeDebuff && t.sporeDebuff.ticks > 0) {
        for (let k = 0; k < 3; k++) {
          const ang = now * 0.003 + k * ((Math.PI * 2) / 3) + t.uid;
          const r = 7 + Math.sin(now * 0.006 + k * 2) * 2;
          const sx = Math.round(pos.x + Math.cos(ang) * r);
          const sy = Math.round(pos.y + Math.sin(ang) * r);
          this.statusGfx.fillStyle(k === 0 ? PALETTE_NUM.lime : PALETTE_NUM.green, 0.9);
          this.statusGfx.fillRect(sx, sy, 2, 2);
        }
        if (!node.slowBadge) {
          const badge = this.scene.add
            .container(pos.x + 8, pos.y - 8)
            .setDepth(DEPTH.TOWER_BASE + 12.5);
          const bg = this.scene.add.graphics();
          bg.fillStyle(THEME_NUM.sporeDark, 0.95);
          bg.fillRect(-4, -4, 9, 9);
          bg.lineStyle(1, THEME_NUM.sporeLime, 0.95);
          bg.strokeRect(-4, -4, 9, 9);
          const txt = createPixelText(this.scene, 0, 0, '慢', {
            size: 8,
            color: PALETTE_HEX.lime,
            originX: 0.5,
            originY: 0.5,
          }).setScale(0.7);
          badge.add([bg, txt]);
          node.slowBadge = badge;
        }
      } else if (node.slowBadge) {
        node.slowBadge.destroy(true);
        node.slowBadge = null;
      }

      // 3. Fortified immunity indicator: golden shield corner emblem at top-left
      if (isTowerFortified(t)) {
        const fx = pos.x - 10;
        const fy = pos.y - 10;
        this.statusGfx.fillStyle(THEME_NUM.bgDeepest, 0.95);
        this.statusGfx.fillRect(fx - 1, fy - 1, 7, 8);
        this.statusGfx.fillStyle(THEME_NUM.emberYellow, 1);
        this.statusGfx.fillRect(fx, fy, 5, 4);
        this.statusGfx.fillRect(fx + 1, fy + 4, 3, 2);
        this.statusGfx.fillStyle(THEME_NUM.emberWhite, 1);
        this.statusGfx.fillRect(fx + 1, fy + 1, 1, 2);
      }

      // 4. Aura beacon periodic golden pulse ring
      if (t.defId === 'ember_beacon' && t.disabledTicks <= 0) {
        const pulse = ((now * 0.001 + t.uid * 0.37) % 1.8) / 1.8;
        const maxR = (getRange ? getRange(t.uid) : 1.5) * TILE;
        if (maxR > 0) {
          this.statusGfx.lineStyle(1, THEME_NUM.emberYellow, 0.34 * (1 - pulse));
          this.statusGfx.strokeCircle(pos.x, pos.y, 6 + pulse * (maxR - 6));
        }
      }

      // 5. Lit Focus (炽光聚焦 >= 40 ticks in main beam) & Spell-Tower Resonance Pulse halo
      if ((t.litFocusTicks ?? 0) >= 40 && t.disabledTicks <= 0) {
        const fp = 0.55 + 0.35 * Math.sin(now * 0.008 + t.uid);
        this.statusGfx.lineStyle(1, THEME_NUM.emberYellow, fp);
        this.statusGfx.strokeCircle(pos.x, pos.y, 9.5);
      }
      if ((t.spellPulseTicks ?? 0) > 0 && t.disabledTicks <= 0) {
        const sp = 0.55 + 0.4 * Math.sin(now * 0.014 + t.uid * 1.7);
        this.statusGfx.lineStyle(1.5, THEME_NUM.lightningBright, sp);
        this.statusGfx.strokeCircle(pos.x, pos.y, 11.5);
      }

      if (this.selectedUid === t.uid) {
        const def = this.config.towers.get(t.defId);
        const rangeTiles = getRange
          ? getRange(t.uid)
          : (def?.range ?? 2) + (t.level - 1) * (def?.perLevel.rangeAdd ?? 0.25);
        const radiusPx = rangeTiles * TILE;
        this.selectRingGfx.lineStyle(1, THEME_NUM.emberYellow, 0.9);
        this.selectRingGfx.strokeRect(pos.x - 8, pos.y - 8, 16, 16);
        if (radiusPx > 0) {
          this.selectRingGfx.lineStyle(1, THEME_NUM.frostMain, 0.45);
          this.selectRingGfx.strokeCircle(pos.x, pos.y, radiusPx);
        }
      }
    }

    for (const [uid, node] of this.nodes.entries()) {
      if (!alive.has(uid)) {
        node.sprite.destroy();
        node.rune?.destroy();
        node.tierGfx.destroy();
        node.slowBadge?.destroy(true);
        this.nodes.delete(uid);
      }
    }
  }

  private syncSelectedLinkPills(highlighted: readonly ActiveTowerLink[]): void {
    const count = this.selectedUid === null ? 0 : Math.min(MAX_LINK_PILLS, highlighted.length);
    if (count === 0) {
      for (let i = 0; i < this.linkPillPool.length; i++) {
        const p = this.linkPillPool[i]!;
        if (p.container.visible) p.container.setVisible(false);
      }
      return;
    }

    this.pillXBuf.length = 0;
    this.pillYBuf.length = 0;
    for (let i = 0; i < count; i++) {
      const link = highlighted[i]!;
      let pill = this.linkPillPool[i];
      if (!pill) {
        const bg = this.scene.add.graphics();
        const text = createPixelText(this.scene, 0, 0, '', {
          size: 8,
          color: THEME_HEX.emberYellow,
          originX: 0.5,
          originY: 0.5,
        }).setScale(0.85);
        const container = this.scene.add
          .container(0, 0, [bg, text])
          .setDepth(DEPTH.FX + 12)
          .setVisible(false);
        pill = { container, bg, text, lastLabel: '', lastColor: -1, halfW: 16 };
        this.linkPillPool.push(pill);
      }

      const col = LINK_COLOR[link.kind];
      const hex = LINK_HEX[link.kind];
      if (link.label !== pill.lastLabel || col !== pill.lastColor) {
        pill.lastLabel = link.label;
        pill.lastColor = col;
        pill.text.setText(link.label).setColor(hex);
        const tw = Math.ceil(pill.text.width * pill.text.scaleX) + 6;
        const th = 11;
        pill.halfW = Math.ceil(tw / 2);
        pill.bg.clear();
        pill.bg.fillStyle(THEME_NUM.bgDeepest, 0.92);
        pill.bg.fillRect(-pill.halfW, -Math.floor(th / 2), tw, th);
        pill.bg.lineStyle(1, col, 0.95);
        pill.bg.strokeRect(-pill.halfW, -Math.floor(th / 2), tw, th);
      }

      const p1 = worldToScreen(link.fromPos.x, link.fromPos.y);
      const p2 = worldToScreen(link.toPos.x, link.toPos.y);
      let mx = Math.round((p1.x + p2.x) * 0.5);
      let my = Math.round((p1.y + p2.y) * 0.5) - 6;

      // Avoid overlapping pills when multiple link types share the same tower pair
      for (let j = 0; j < this.pillXBuf.length; j++) {
        const px = this.pillXBuf[j]!;
        const py = this.pillYBuf[j]!;
        if (Math.abs(mx - px) < pill.halfW + 18 && Math.abs(my - py) < 12) {
          my = py - 12 < MAP_Y + 8 ? py + 12 : py - 12;
        }
      }
      mx = Math.max(MAP_X + pill.halfW + 2, Math.min(MAP_X + MAP_W - pill.halfW - 2, mx));
      my = Math.max(MAP_Y + 7, Math.min(MAP_Y + MAP_H - 7, my));
      this.pillXBuf.push(mx);
      this.pillYBuf.push(my);

      if (pill.container.x !== mx || pill.container.y !== my) {
        pill.container.setPosition(mx, my);
      }
      if (!pill.container.visible) {
        pill.container.setVisible(true);
      }
    }

    for (let i = count; i < this.linkPillPool.length; i++) {
      const p = this.linkPillPool[i]!;
      if (p.container.visible) p.container.setVisible(false);
    }
  }

  playFireRecoil(
    fromWorld: Vec2,
    targetWorld?: Vec2,
    flashColor: number = THEME_NUM.emberYellow,
  ): void {
    const col = Math.floor(fromWorld.x);
    const row = Math.floor(fromWorld.y);
    for (const node of this.nodes.values()) {
      if (node.tile.col === col && node.tile.row === row) {
        const pScr = tileCenterToScreen(col, row);
        let dirX = 0;
        let dirY = -1;
        if (targetWorld) {
          const tScr = worldToScreen(targetWorld.x, targetWorld.y);
          const dx = tScr.x - pScr.x;
          const dy = tScr.y - pScr.y;
          const len = Math.hypot(dx, dy);
          if (len > 1) {
            dirX = dx / len;
            dirY = dy / len;
          }
          if (Math.abs(dx) > 2) {
            node.sprite.setFlipX(dx < 0);
          }
        }
        // Directional 2px recoil kick + squash-and-stretch recovery
        this.scene.tweens.killTweensOf(node.sprite);
        node.sprite.setPosition(pScr.x - dirX * 2.2, pScr.y - dirY * 2.2);
        node.sprite.setScale(1.16, 0.86);
        this.scene.tweens.add({
          targets: node.sprite,
          x: pScr.x,
          y: pScr.y,
          scaleX: 1,
          scaleY: 1,
          duration: 90,
          ease: 'Cubic.Out',
        });

        // Crisp additive muzzle flash at barrel tip
        const mx = pScr.x + dirX * 7;
        const my = pScr.y + dirY * 7 - 2;
        const flash = this.scene.add
          .circle(mx, my, 4.5, flashColor, 0.85)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(DEPTH.FX + 5);
        this.scene.tweens.add({
          targets: flash,
          scaleX: 1.7,
          scaleY: 1.7,
          alpha: 0,
          duration: 75,
          onComplete: () => flash.destroy(),
        });
        break;
      }
    }
  }

  playBuildPop(uid: number): void {
    const node = this.nodes.get(uid);
    if (!node) return;
    node.sprite.setScale(1.3);
    this.scene.tweens.add({
      targets: node.sprite,
      scaleX: 1,
      scaleY: 1,
      duration: 150,
      ease: 'Back.Out',
    });
  }

  playAttackRecoil(uid: number): void {
    const node = this.nodes.get(uid);
    if (!node || !node.sprite.scene) return;
    if (this.scene.tweens.isTweening(node.sprite)) return;
    node.sprite.setScale(1.12, 0.88);
    this.scene.tweens.add({
      targets: node.sprite,
      scaleX: 1,
      scaleY: 1,
      duration: 90,
      ease: 'Quad.Out',
    });
  }

  playUpgradeFlash(uid: number): void {
    const node = this.nodes.get(uid);
    if (!node) return;
    node.sprite.setTintFill(THEME_NUM.emberWhite);
    // Vertical upgrade light pillar
    const pillar = this.scene.add
      .rectangle(node.sprite.x, node.sprite.y + 6, 8, 22, THEME_NUM.emberYellow, 0.65)
      .setOrigin(0.5, 1)
      .setDepth(DEPTH.FX + 6);
    this.scene.tweens.add({
      targets: pillar,
      scaleX: 0.2,
      scaleY: 1.5,
      alpha: 0,
      duration: 360,
      onComplete: () => pillar.destroy(),
    });
    this.scene.time.delayedCall(100, () => {
      if (node.sprite.scene) {
        node.sprite.clearTint();
      }
    });
  }

  getScreenPos(uid: number): { x: number; y: number } | null {
    const node = this.nodes.get(uid);
    if (!node) return null;
    return { x: node.sprite.x, y: node.sprite.y };
  }

  destroy(): void {
    this.linkGfx.destroy();
    this.selectRingGfx.destroy();
    this.statusGfx.destroy();
    for (const pill of this.linkPillPool) {
      pill.container.destroy(true);
    }
    this.linkPillPool.length = 0;
    for (const node of this.nodes.values()) {
      node.sprite.destroy();
      node.rune?.destroy();
      node.tierGfx.destroy();
      node.slowBadge?.destroy(true);
    }
    this.nodes.clear();
  }
}
