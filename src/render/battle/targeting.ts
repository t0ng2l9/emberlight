import Phaser from 'phaser';
import { type GameConfig, resolveCard } from '../../core/config/loadConfig';
import { dist } from '../../core/math';
import type { BattleSim } from '../../core/sim/battleSim';
import { getTileLight } from '../../core/sim/light';
import {
  type ActiveTowerLink,
  previewTowerLinksForPlacement,
  type TowerLinkKind,
} from '../../core/sim/synergy';
import type { CardTarget, TargetType } from '../../core/types';
import {
  DEPTH,
  MAP_COLS,
  MAP_H,
  MAP_ROWS,
  MAP_W,
  MAP_X,
  MAP_Y,
  TILE,
  tileCenterToScreen,
  tileToScreen,
  worldToScreen,
} from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, isPortraitLayout } from '../uiCamera';
import { PORTRAIT_MAP_UI_Y } from '../viewport';
import { Button } from '../ui/Button';

const PREVIEW_LINK_COLOR: Readonly<Record<TowerLinkKind, number>> = {
  emberEnchant: THEME_NUM.emberOrange,
  thermalResonance: THEME_NUM.frostBright,
  arcCircuit: THEME_NUM.lightningBright,
  killboxCross: THEME_NUM.copperBright,
  soulMark: THEME_NUM.hexBright,
  chargeRelay: THEME_NUM.emberYellow,
};

export const TOUCH_AIM_OFFSET_Y = 28;

export type TargetingSource =
  | { kind: 'card'; handIndex: number; targetType: TargetType }
  | { kind: 'consumable'; slot: number; targetType: TargetType };

export class TargetingController {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private ghostSprite: Phaser.GameObjects.Image | null = null;
  private synergyBadge: Phaser.GameObjects.Container | null = null;
  private synergyBadgeText: Phaser.GameObjects.Text | null = null;
  private synergyBadgeBg: Phaser.GameObjects.Graphics | null = null;
  private cancelBtn: Button | null = null;
  private active: TargetingSource | null = null;

  constructor(scene: Phaser.Scene, config: GameConfig) {
    this.scene = scene;
    this.config = config;
    this.gfx = scene.add.graphics().setDepth(DEPTH.FX + 5);
  }

  get current(): TargetingSource | null {
    return this.active;
  }

  start(source: TargetingSource, sim: BattleSim, onCancel: () => void): void {
    this.cancel();
    this.active = source;

    // Ghost tower sprite for tile targeting
    if (source.kind === 'card' && source.targetType === 'tile') {
      const inst = sim.state.deck.hand[source.handIndex];
      if (inst) {
        const card = resolveCard(this.config, inst);
        const bt = card.effects.find((e) => e.kind === 'buildTower');
        if (bt && bt.kind === 'buildTower') {
          const tDef = this.config.towers.get(bt.towerId);
          if (tDef && this.scene.textures.exists(tDef.spriteKey)) {
            this.ghostSprite = this.scene.add
              .image(-100, -100, tDef.spriteKey, 0)
              .setAlpha(0.6)
              .setDepth(DEPTH.FX + 6);
          }
        }
      }
    }

    // Touch-friendly UI-layer cancel button (top-right inside active map viewport)
    const portrait = isPortraitLayout(this.scene);
    this.cancelBtn = addToUiLayer(
      this.scene,
      new Button(this.scene, portrait ? 444 : 640, portrait ? PORTRAIT_MAP_UI_Y + 6 : 12, {
        id: 'battle.cancelTarget',
        label: '✕ 取消',
        width: portrait ? 88 : 78,
        height: portrait ? 34 : 28,
        fontSize: portrait ? 12 : 11,
        variant: 'danger',
        onClick: () => {
          this.cancel();
          onCancel();
        },
      }),
    );
    this.cancelBtn.setDepth(DEPTH.HUD + 25);
    // Immediately render valid/dark tile highlights (even when selected via keyboard 1-9)
    this.updatePreview(-100, -100, sim);
  }

  cancel(): void {
    this.active = null;
    this.gfx.clear();
    if (this.ghostSprite) {
      this.ghostSprite.destroy();
      this.ghostSprite = null;
    }
    if (this.synergyBadge) {
      this.synergyBadge.destroy(true);
      this.synergyBadge = null;
      this.synergyBadgeText = null;
      this.synergyBadgeBg = null;
    }
    if (this.cancelBtn) {
      this.cancelBtn.destroy();
      this.cancelBtn = null;
    }
  }

  private resolveAimPoint(wx: number, wy: number, touchOffset: boolean): { x: number; y: number } {
    if (!touchOffset) return { x: wx, y: wy };
    return {
      x: wx,
      y: Math.max(MAP_Y + 2, wy - TOUCH_AIM_OFFSET_Y),
    };
  }

  screenToMapTarget(
    wx: number,
    wy: number,
    sim: BattleSim,
    touchOffset = false,
  ): CardTarget | null {
    if (!this.active) return null;
    const aim = this.resolveAimPoint(wx, wy, touchOffset);
    if (aim.x < MAP_X || aim.x >= MAP_X + MAP_W || aim.y < MAP_Y || aim.y >= MAP_Y + MAP_H) {
      return null;
    }

    const col = Math.floor((aim.x - MAP_X) / TILE);
    const row = Math.floor((aim.y - MAP_Y) / TILE);
    const tx = (aim.x - MAP_X) / TILE;
    const ty = (aim.y - MAP_Y) / TILE;

    switch (this.active.targetType) {
      case 'tile':
        return { kind: 'tile', col, row };
      case 'pathTile':
        return { kind: 'pathTile', col, row };
      case 'point':
        return { kind: 'point', x: tx, y: ty };
      case 'tower': {
        const t = sim.state.towers.find((tw) => tw.tile.col === col && tw.tile.row === row);
        return t ? { kind: 'tower', uid: t.uid } : null;
      }
      default:
        return null;
    }
  }

  updatePreview(wx: number, wy: number, sim: BattleSim, touchOffset = false): void {
    this.gfx.clear();
    if (!this.active) return;

    const src = this.active;
    // Show subtle build grid ONLY during tile/pathTile targeting
    if (src.targetType === 'tile' || src.targetType === 'pathTile') {
      this.gfx.lineStyle(1, THEME_NUM.copperBright, 0.14);
      for (let c = 1; c < MAP_COLS; c++) {
        this.gfx.lineBetween(MAP_X + c * TILE, MAP_Y, MAP_X + c * TILE, MAP_Y + MAP_H);
      }
      for (let r = 1; r < MAP_ROWS; r++) {
        this.gfx.lineBetween(MAP_X, MAP_Y + r * TILE, MAP_X + MAP_W, MAP_Y + r * TILE);
      }
    }

    if (src.targetType === 'tile') {
      for (let r = 0; r < MAP_ROWS; r++) {
        for (let c = 0; c < MAP_COLS; c++) {
          const tile = { col: c, row: r };
          if (
            sim.map.isBuildable(tile) &&
            !sim.state.towers.some((tw) => tw.tile.col === c && tw.tile.row === r)
          ) {
            const p = tileToScreen(c, r);
            const lit = getTileLight(sim.state, c, r) >= 1;
            this.gfx.fillStyle(lit ? THEME_NUM.emberOrange : THEME_NUM.hexDark, lit ? 0.14 : 0.22);
            this.gfx.fillRect(p.x + 1, p.y + 1, TILE - 2, TILE - 2);
          }
        }
      }
    } else if (src.targetType === 'pathTile') {
      for (let r = 0; r < MAP_ROWS; r++) {
        for (let c = 0; c < MAP_COLS; c++) {
          if (
            sim.map.isPlaceablePath({ col: c, row: r }) &&
            !sim.state.structures.some((s) => s.tile.col === c && s.tile.row === r)
          ) {
            const p = tileToScreen(c, r);
            this.gfx.fillStyle(THEME_NUM.emberOrange, 0.22);
            this.gfx.fillRect(p.x + 1, p.y + 1, TILE - 2, TILE - 2);
          }
        }
      }
    } else if (src.targetType === 'tower') {
      for (const t of sim.state.towers) {
        const p = tileToScreen(t.tile.col, t.tile.row);
        const valid =
          src.kind === 'card'
            ? sim.validatePlay(src.handIndex, { kind: 'tower', uid: t.uid }) === null
            : true;
        this.gfx.lineStyle(1, valid ? THEME_NUM.emberYellow : THEME_NUM.hpMain, 0.9);
        this.gfx.strokeRect(p.x, p.y, TILE, TILE);
      }
    }

    const aim = this.resolveAimPoint(wx, wy, touchOffset);
    const target = this.screenToMapTarget(wx, wy, sim, touchOffset);
    if (!target) {
      this.ghostSprite?.setVisible(false);
      this.synergyBadge?.setVisible(false);
      return;
    }

    const valid =
      src.kind === 'card' ? sim.validatePlay(src.handIndex, target) === null : true;
    const color = valid ? THEME_NUM.emberYellow : THEME_NUM.hpMain;

    // Touch-offset sightline connecting finger position up to previewed aim point
    if (touchOffset && wy - aim.y > 4) {
      this.gfx.lineStyle(1, color, 0.72);
      const steps = 6;
      for (let s = 0; s < steps; s += 2) {
        const y0 = wy - ((wy - aim.y) * s) / steps;
        const y1 = wy - ((wy - aim.y) * Math.min(steps, s + 1)) / steps;
        this.gfx.lineBetween(Math.round(wx), Math.round(y0), Math.round(aim.x), Math.round(y1));
      }
      this.gfx.lineStyle(1, THEME_NUM.emberWhite, 0.5);
      this.gfx.strokeCircle(Math.round(wx), Math.round(wy), 4);
    }

    if (target.kind === 'tile' || target.kind === 'pathTile') {
      const p = tileToScreen(target.col, target.row);
      const center = tileCenterToScreen(target.col, target.row);
      this.gfx.fillStyle(color, 0.35);
      this.gfx.fillRect(p.x, p.y, TILE, TILE);
      this.gfx.lineStyle(1, color, 1);
      this.gfx.strokeRect(p.x, p.y, TILE, TILE);

      if (this.ghostSprite) {
        this.ghostSprite.setPosition(center.x, center.y).setVisible(true);
        if (src.kind === 'card') {
          const inst = sim.state.deck.hand[src.handIndex];
          if (inst) {
            const card = resolveCard(this.config, inst);
            const bt = card.effects.find((e) => e.kind === 'buildTower');
            if (bt && bt.kind === 'buildTower') {
              const tDef = this.config.towers.get(bt.towerId);
              const sp = sim.map.getSpecialTile({ col: target.col, row: target.row });
              const hgAdd = sp === 'highground' ? 0.6 : 0;
              const range = tDef
                ? tDef.attack === 'aura' && tDef.aura
                  ? tDef.aura.radius + sim.modifiers.auraRadiusAdd + hgAdd
                  : tDef.range + sim.modifiers.towerRangeAdd + hgAdd
                : 0;
              if (range > 0) {
                this.gfx.lineStyle(1, color, 0.6);
                this.gfx.strokeCircle(center.x, center.y, range * TILE);
              }
              const previewLinks = previewTowerLinksForPlacement(
                bt.towerId,
                { col: target.col, row: target.row },
                sim.state.towers,
                sim.state.structures,
                this.config,
              );
              this.drawPlacementSynergyLinks(center.x, center.y, previewLinks, valid);
            }
          }
        }
      } else if (target.kind === 'pathTile' && src.kind === 'card') {
        const inst = sim.state.deck.hand[src.handIndex];
        if (inst) {
          const card = resolveCard(this.config, inst);
          const bs = card.effects.find((e) => e.kind === 'buildStructure');
          if (bs && bs.kind === 'buildStructure') {
            const sDef = this.config.structures.get(bs.structureId);
            if (sDef && (sDef.kind === 'trap' || sDef.kind === 'barricade')) {
              const candPos = { x: target.col + 0.5, y: target.row + 0.5 };
              const trapLinks: ActiveTowerLink[] = [];
              for (const tw of sim.state.towers) {
                const tDef = this.config.towers.get(tw.defId);
                if (!tDef || (tDef.attack !== 'splash' && tDef.id !== 'bastion_turret')) continue;
                const twPos = { x: tw.tile.col + 0.5, y: tw.tile.row + 0.5 };
                if (dist(twPos, candPos) <= 2.8) {
                  trapLinks.push({
                    kind: 'killboxCross',
                    fromUid: tw.uid,
                    toUid: -1,
                    toIsStructure: true,
                    fromPos: twPos,
                    toPos: candPos,
                    label: '火力交叉网',
                    desc: '',
                  });
                }
              }
              this.drawPlacementSynergyLinks(center.x, center.y, trapLinks, valid);
            } else {
              this.synergyBadge?.setVisible(false);
            }
          }
        }
      } else {
        this.synergyBadge?.setVisible(false);
      }
    } else if (target.kind === 'point') {
      this.synergyBadge?.setVisible(false);
      let radius = 1.5;
      if (src.kind === 'card') {
        const inst = sim.state.deck.hand[src.handIndex];
        if (inst) {
          const card = resolveCard(this.config, inst);
          for (const eff of card.effects) {
            if ('radius' in eff && typeof eff.radius === 'number') {
              radius = Math.max(radius, eff.radius);
            } else if ('searchRadius' in eff && typeof eff.searchRadius === 'number') {
              radius = Math.max(radius, eff.searchRadius);
            }
          }
        }
      }
      this.gfx.fillStyle(color, 0.2);
      this.gfx.fillCircle(Math.round(aim.x), Math.round(aim.y), Math.round(radius * TILE));
      this.gfx.lineStyle(1, color, 0.9);
      this.gfx.strokeCircle(Math.round(aim.x), Math.round(aim.y), Math.round(radius * TILE));
    }
  }

  private drawPlacementSynergyLinks(
    cx: number,
    cy: number,
    links: readonly ActiveTowerLink[],
    valid: boolean,
  ): void {
    if (links.length === 0) {
      this.synergyBadge?.setVisible(false);
      return;
    }

    const alphaScale = valid ? 1 : 0.45;
    const labels: string[] = [];
    for (const l of links) {
      const p1 = worldToScreen(l.fromPos.x, l.fromPos.y);
      const p2 = worldToScreen(l.toPos.x, l.toPos.y);
      const col = PREVIEW_LINK_COLOR[l.kind];
      // Dashed bright synergy tether
      const segs = 7;
      this.gfx.lineStyle(2, col, 0.88 * alphaScale);
      for (let s = 0; s < segs; s += 2) {
        const u0 = s / segs;
        const u1 = Math.min(1, (s + 1.2) / segs);
        this.gfx.lineBetween(
          p1.x + (p2.x - p1.x) * u0,
          p1.y + (p2.y - p1.y) * u0,
          p1.x + (p2.x - p1.x) * u1,
          p1.y + (p2.y - p1.y) * u1,
        );
      }
      const partner = Math.hypot(p1.x - cx, p1.y - cy) > 4 ? p1 : p2;
      this.gfx.lineStyle(1.5, col, 0.95 * alphaScale);
      this.gfx.strokeCircle(partner.x, partner.y, 10);
      if (!labels.includes(l.label)) labels.push(l.label);
    }

    const badgeText = `✦ ${labels.slice(0, 2).join(' + ')}`;
    if (!this.synergyBadge) {
      this.synergyBadgeBg = this.scene.add.graphics();
      this.synergyBadgeText = createPixelText(this.scene, 0, 0, badgeText, {
        size: 8,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
        originY: 0.5,
      });
      this.synergyBadge = this.scene.add
        .container(cx, cy - 18, [this.synergyBadgeBg, this.synergyBadgeText])
        .setDepth(DEPTH.FX + 12);
    } else if (this.synergyBadgeText) {
      this.synergyBadgeText.setText(badgeText);
    }
    if (this.synergyBadgeBg && this.synergyBadgeText && this.synergyBadge) {
      const tw = Math.ceil(this.synergyBadgeText.width) + 8;
      const th = 13;
      this.synergyBadgeBg.clear();
      this.synergyBadgeBg.fillStyle(THEME_NUM.bgDeepest, 0.92);
      this.synergyBadgeBg.fillRect(-tw / 2, -th / 2, tw, th);
      this.synergyBadgeBg.lineStyle(1, THEME_NUM.emberYellow, 0.95);
      this.synergyBadgeBg.strokeRect(-tw / 2, -th / 2, tw, th);
      const bx = Math.max(MAP_X + tw / 2 + 2, Math.min(MAP_X + MAP_W - tw / 2 - 2, cx));
      const by = cy - 18 < MAP_Y + 10 ? cy + 18 : cy - 18;
      this.synergyBadge.setPosition(Math.round(bx), Math.round(by)).setVisible(true);
    }
  }

  destroy(): void {
    this.cancel();
    this.gfx.destroy();
  }
}
