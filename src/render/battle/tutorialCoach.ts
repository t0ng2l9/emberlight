import Phaser from 'phaser';
import { getTileLight } from '../../core/sim/light';
import type { BattleSim } from '../../core/sim/battleSim';
import type { TileCoord } from '../../core/types';
import {
  DEPTH,
  MAP_COLS,
  MAP_ROWS,
  MAP_X,
  MAP_Y,
  TILE,
} from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics, worldToSceneUi } from '../uiCamera';
import type { HandView } from './handView';
import type { HudView } from './hudView';
import type { TowerPanel } from './towerPanel';

export interface TutorialCoachContext {
  sim: BattleSim;
  stepIndex: number;
  targetingCardId: string | null;
  handView: HandView;
  hudView: HudView;
  towerPanel: TowerPanel;
  pausedByOverlay: boolean;
}

/**
 * Non-blocking in-world spatial tutorial coach rendered on the crisp 960x540 UI camera.
 * Draws bouncing golden arrows, floating callout pills, animated Bezier drag arcs,
 * dynamic lit-tile build beacons, and live chilled-enemy combo reticles.
 */
export class TutorialCoach {
  private readonly scene: Phaser.Scene;
  private readonly gfx: Phaser.GameObjects.Graphics;
  private readonly primaryPillBg: Phaser.GameObjects.Graphics;
  private readonly primaryPillText: Phaser.GameObjects.Text;
  private readonly primaryPill: Phaser.GameObjects.Container;
  private readonly secondaryPillBg: Phaser.GameObjects.Graphics;
  private readonly secondaryPillText: Phaser.GameObjects.Text;
  private readonly secondaryPill: Phaser.GameObjects.Container;
  private lastPrimaryStr = '';
  private lastSecondaryStr = '';
  private elapsedMs = 0;
  private step3WaitMs = 0;
  private step5ShownMs = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.gfx = addToUiLayer(scene, scene.add.graphics().setDepth(DEPTH.HUD + 24));

    this.primaryPillBg = scene.add.graphics();
    this.primaryPillText = createPixelText(scene, 0, 0, '', {
      size: 11,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
      originY: 0.5,
    });
    this.primaryPill = addToUiLayer(
      scene,
      scene.add
        .container(0, 0, [this.primaryPillBg, this.primaryPillText])
        .setDepth(DEPTH.HUD + 25)
        .setVisible(false),
    );

    this.secondaryPillBg = scene.add.graphics();
    this.secondaryPillText = createPixelText(scene, 0, 0, '', {
      size: 10,
      color: THEME_HEX.textPrimary,
      originX: 0.5,
      originY: 0.5,
    });
    this.secondaryPill = addToUiLayer(
      scene,
      scene.add
        .container(0, 0, [this.secondaryPillBg, this.secondaryPillText])
        .setDepth(DEPTH.HUD + 25)
        .setVisible(false),
    );
  }

  spawnComboPop(wx: number, wy: number, text: string): void {
    const ui = worldToSceneUi(this.scene, wx, wy);
    const label = addToUiLayer(
      this.scene,
      createPixelText(this.scene, ui.x, ui.y - 16, text, {
        size: 15,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
        originY: 0.5,
        stroke: true,
      }).setDepth(DEPTH.HUD + 28),
    );
    this.scene.tweens.add({
      targets: label,
      y: ui.y - 54,
      alpha: 0,
      scaleX: 1.15,
      scaleY: 1.15,
      duration: 1350,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  update(deltaMs: number, ctx: TutorialCoachContext): void {
    this.elapsedMs += deltaMs;
    this.gfx.clear();
    this.primaryPill.setVisible(false);
    this.secondaryPill.setVisible(false);

    if (ctx.pausedByOverlay) return;

    const pulse = 0.5 + 0.5 * Math.sin(this.elapsedMs * 0.006);
    const bounce = Math.sin(this.elapsedMs * 0.008) * 5;

    if (ctx.stepIndex === 0) {
      this.renderStepBeam(ctx.sim, pulse);
    } else if (ctx.stepIndex === 1) {
      this.renderStepBuildTowers(ctx, pulse, bounce);
    } else if (ctx.stepIndex === 2) {
      this.renderStepStartWave(ctx, pulse, bounce);
    } else if (ctx.stepIndex === 3) {
      this.step3WaitMs += deltaMs;
      this.renderStepCombo(ctx, pulse, bounce);
    } else if (ctx.stepIndex === 4) {
      this.renderStepUpgrade(ctx, pulse, bounce);
    } else if (ctx.stepIndex >= 5) {
      this.step5ShownMs += deltaMs;
      this.renderStepFinale(ctx, pulse, bounce);
    }
  }

  private renderStepBeam(sim: BattleSim, pulse: number): void {
    const coreWx = MAP_X + (sim.map.core.col + 0.5) * TILE;
    const coreWy = MAP_Y + (sim.map.core.row + 0.5) * TILE;
    const coreUi = worldToSceneUi(this.scene, coreWx, coreWy);
    const curRad = ((sim.state.light.beamAngleDeg10 / 10) * Math.PI) / 180;
    const radius = getUiMetrics(this.scene).isPortrait ? 132 : 210;
    const sweep = 0.42;

    // Draw dashed arc illustrating rotational drag on the map
    const steps = 14;
    this.gfx.lineStyle(2.5, THEME_NUM.emberYellow, 0.5 + 0.35 * pulse);
    for (let i = 0; i < steps; i++) {
      const a0 = curRad - sweep + ((sweep * 2) * i) / steps;
      const a1 = curRad - sweep + ((sweep * 2) * (i + 0.55)) / steps;
      this.gfx.beginPath();
      this.gfx.moveTo(coreUi.x + Math.cos(a0) * radius, coreUi.y + Math.sin(a0) * radius);
      this.gfx.lineTo(coreUi.x + Math.cos(a1) * radius, coreUi.y + Math.sin(a1) * radius);
      this.gfx.strokePath();
    }

    // Animated ghost cursor dot sweeping along the arc
    const phase = Math.sin(this.elapsedMs * 0.003);
    const dotAngle = curRad + phase * sweep;
    const dotX = coreUi.x + Math.cos(dotAngle) * radius;
    const dotY = coreUi.y + Math.sin(dotAngle) * radius;
    this.gfx.fillStyle(THEME_NUM.emberYellow, 0.9);
    this.gfx.fillCircle(dotX, dotY, 6);
    this.gfx.lineStyle(2, 0xffffff, 0.85);
    this.gfx.strokeCircle(dotX, dotY, 10 + pulse * 4);

    // Floating callout pill near the arc midpoint
    const midX = coreUi.x + Math.cos(curRad) * (radius + 10);
    const midY = coreUi.y + Math.sin(curRad) * (radius + 10) - 34;
    this.showPill('primary', midX, midY, '⇆ 按住地图空白处拖动旋转灯束（或按 A/D）');
  }

  private renderStepBuildTowers(ctx: TutorialCoachContext, pulse: number, bounce: number): void {
    const hasArrow = ctx.sim.state.towers.some((t) => t.defId === 'arrow_tower');
    const hasFrost = ctx.sim.state.towers.some((t) => t.defId === 'frost_totem');

    let targetCardId: string | null = null;
    let cardLabel = '点这里选防御塔';
    let tileLabel = '点此亮格建造！';

    if (!hasArrow && ctx.handView.getCardUiBounds('arrow_tower')) {
      targetCardId = 'arrow_tower';
      cardLabel = '① 点选【箭塔】';
      tileLabel = '点此建【箭塔】（高台+15%）';
    } else if (!hasFrost && ctx.handView.getCardUiBounds('frost_totem')) {
      targetCardId = 'frost_totem';
      cardLabel = '② 点选【霜冻图腾】';
      tileLabel = '点此建【霜冻图腾】（减速）';
    } else {
      const anyCard =
        ctx.handView.getCardUiBounds('arrow_tower') ??
        ctx.handView.getCardUiBounds('frost_totem') ??
        ctx.handView.getCardUiBounds('flame_brazier');
      if (anyCard) {
        targetCardId =
          ctx.sim.state.deck.hand[anyCard.index]?.replace(/\+$/, '') ?? null;
      }
    }

    const bestTile = this.pickBestLitBuildTile(ctx.sim, targetCardId === 'frost_totem');
    const tileUi = bestTile
      ? worldToSceneUi(this.scene, MAP_X + (bestTile.col + 0.5) * TILE, MAP_Y + (bestTile.row + 0.5) * TILE)
      : null;
    const cardBounds = targetCardId ? ctx.handView.getCardUiBounds(targetCardId) : null;

    if (tileUi) {
      this.drawTileBeacon(tileUi.x, tileUi.y, pulse, THEME_NUM.emberYellow);
    }

    if (targetCardId && ctx.targetingCardId === targetCardId && tileUi) {
      // Card already selected — direct player's eyes straight onto the build tile
      this.drawBouncingArrow(tileUi.x, tileUi.y - 24 + bounce, 'down', THEME_NUM.emberYellow);
      this.showPill('primary', tileUi.x, tileUi.y - 46 + bounce * 0.5, tileLabel);
      return;
    }

    if (cardBounds) {
      const cx = cardBounds.x + cardBounds.w / 2;
      const cy = cardBounds.y;
      this.drawGlowBox(
        cardBounds.x - 3,
        cardBounds.y - 3,
        cardBounds.w + 6,
        cardBounds.h + 6,
        pulse,
        THEME_NUM.emberYellow,
      );
      this.drawBouncingArrow(cx, cy - 10 + bounce, 'down', THEME_NUM.emberYellow);
      this.showPill('primary', cx, cy - 34 + bounce * 0.4, cardLabel);

      if (tileUi) {
        this.drawAnimatedArc(cx, cy - 4, tileUi.x, tileUi.y + 16, THEME_NUM.emberYellow, pulse);
        this.showPill('secondary', tileUi.x, tileUi.y - 28, '推荐亮格');
      }
    }
  }

  private renderStepStartWave(ctx: TutorialCoachContext, pulse: number, bounce: number): void {
    const b = ctx.hudView.getStartWaveUiBounds();
    this.drawGlowBox(b.x - 3, b.y - 3, b.w + 6, b.h + 6, pulse, THEME_NUM.emberYellow);
    this.drawBouncingArrow(b.x + b.w / 2, b.y - 10 + bounce, 'down', THEME_NUM.emberYellow);
    this.showPill('primary', b.x + b.w / 2, b.y - 34 + bounce * 0.4, '点击【开始波次】开启雾潮');
  }

  private renderStepCombo(ctx: TutorialCoachContext, pulse: number, bounce: number): void {
    const chilled = ctx.sim.state.enemies.find((e) => e.alive && e.chill !== null);
    const fireballBounds = ctx.handView.getCardUiBounds('fireball');

    if (chilled) {
      const eUi = worldToSceneUi(this.scene, MAP_X + chilled.pos.x * TILE, MAP_Y + chilled.pos.y * TILE);
      this.drawComboReticle(eUi.x, eUi.y, pulse);

      if (ctx.targetingCardId === 'fireball') {
        this.drawBouncingArrow(eUi.x, eUi.y - 26 + bounce, 'down', THEME_NUM.emberOrange);
        this.showPill('primary', eUi.x, eUi.y - 50 + bounce * 0.4, '★ 砸向冰冻怪！触发 1.5× 热震！');
        return;
      }

      this.showPill('secondary', eUi.x, eUi.y - 32, '★ 已冰冻！1.5× 热震目标');
      if (fireballBounds) {
        const cx = fireballBounds.x + fireballBounds.w / 2;
        const cy = fireballBounds.y;
        this.drawGlowBox(
          fireballBounds.x - 3,
          fireballBounds.y - 3,
          fireballBounds.w + 6,
          fireballBounds.h + 6,
          pulse,
          THEME_NUM.emberOrange,
        );
        this.drawBouncingArrow(cx, cy - 10 + bounce, 'down', THEME_NUM.emberOrange);
        this.showPill('primary', cx, cy - 34 + bounce * 0.4, '点【火球术】砸冰冻怪！(0.25×慢放)');
        this.drawAnimatedArc(cx, cy - 4, eUi.x, eUi.y + 18, THEME_NUM.emberOrange, pulse);
      }
      return;
    }

    // Waiting for frost_totem to chill incoming enemies
    const frostTower = ctx.sim.state.towers.find((t) => t.defId === 'frost_totem');
    const metrics = getUiMetrics(this.scene);
    if (this.step3WaitMs > 10000) {
      this.showPill(
        'primary',
        metrics.isPortrait ? metrics.width * 0.5 : metrics.width * 0.38,
        metrics.isPortrait ? 110 : 52,
        '提示：确认【霜冻图腾】在路径旁且被光照亮，或直接清波进入下一阶段',
      );
    } else if (frostTower) {
      const tUi = worldToSceneUi(
        this.scene,
        MAP_X + (frostTower.tile.col + 0.5) * TILE,
        MAP_Y + (frostTower.tile.row + 0.5) * TILE,
      );
      this.showPill('secondary', tUi.x, tUi.y - 28, '等待【霜冻图腾】冻住敌人...');
    }
    if (fireballBounds) {
      this.drawGlowBox(
        fireballBounds.x - 2,
        fireballBounds.y - 2,
        fireballBounds.w + 4,
        fireballBounds.h + 4,
        pulse * 0.6,
        THEME_NUM.emberOrange,
      );
    }
  }

  private renderStepUpgrade(ctx: TutorialCoachContext, pulse: number, bounce: number): void {
    const actionBounds = ctx.towerPanel.getActionUiBounds();
    if (actionBounds) {
      this.drawGlowBox(
        actionBounds.x - 3,
        actionBounds.y - 3,
        actionBounds.w + 6,
        actionBounds.h + 6,
        pulse,
        THEME_NUM.emberYellow,
      );
      const ax = actionBounds.x - 10 + bounce;
      const ay = actionBounds.y + actionBounds.h / 2;
      this.drawBouncingArrow(ax, ay, 'right', THEME_NUM.emberYellow);
      this.showPill(
        'primary',
        actionBounds.x - 94,
        ay,
        actionBounds.isAwakening ? '任选 A/B 觉醒分支！' : '点此升级至 Lv.3！',
      );
      return;
    }

    // No tower selected yet — point directly at an upgradable tower on the map
    const candidate =
      ctx.sim.state.towers
        .filter((t) => t.level < 3)
        .sort((a, b) => b.level - a.level || (a.defId === 'arrow_tower' ? -1 : 1))[0] ??
      ctx.sim.state.towers[0];

    if (candidate) {
      const tUi = worldToSceneUi(
        this.scene,
        MAP_X + (candidate.tile.col + 0.5) * TILE,
        MAP_Y + (candidate.tile.row + 0.5) * TILE,
      );
      this.drawTileBeacon(tUi.x, tUi.y, pulse, THEME_NUM.emberYellow);
      this.drawBouncingArrow(tUi.x, tUi.y - 24 + bounce, 'down', THEME_NUM.emberYellow);
      this.showPill('primary', tUi.x, tUi.y - 46 + bounce * 0.4, '点击这座塔，升至 Lv.3 觉醒！');
    }

    const repairBounds = ctx.handView.getCardUiBounds('field_repair');
    if (repairBounds) {
      this.drawGlowBox(
        repairBounds.x - 2,
        repairBounds.y - 2,
        repairBounds.w + 4,
        repairBounds.h + 4,
        pulse * 0.7,
        THEME_NUM.frostMain,
      );
      this.showPill(
        'secondary',
        repairBounds.x + repairBounds.w / 2,
        repairBounds.y - 16,
        '也可打【现场检修】免费升1级',
      );
    }
  }

  private renderStepFinale(ctx: TutorialCoachContext, pulse: number, bounce: number): void {
    if (this.step5ShownMs > 9000) return;
    const flareBounds = ctx.handView.getCardUiBounds('flare_pylon_card');
    if (flareBounds && ctx.targetingCardId !== 'flare_pylon_card') {
      const cx = flareBounds.x + flareBounds.w / 2;
      const cy = flareBounds.y;
      this.drawGlowBox(
        flareBounds.x - 2,
        flareBounds.y - 2,
        flareBounds.w + 4,
        flareBounds.h + 4,
        pulse * 0.75,
        THEME_NUM.frostMain,
      );
      this.drawBouncingArrow(cx, cy - 10 + bounce, 'down', THEME_NUM.frostMain);
      this.showPill('primary', cx, cy - 34 + bounce * 0.4, '【照明桩】可扩视野 · 右键牌可花1能重铸');
    }
  }

  private pickBestLitBuildTile(sim: BattleSim, preferNearBrazier: boolean): TileCoord | null {
    const preferred: TileCoord[] = [];
    for (const st of sim.map.specialTiles) {
      if (st.kind === 'highground' || st.kind === 'brazier_slot') {
        preferred.push({ col: st.col, row: st.row });
      }
    }
    if (preferNearBrazier) {
      preferred.sort((a, b) => {
        const ka = sim.map.getSpecialTile(a) === 'brazier_slot' ? 0 : 1;
        const kb = sim.map.getSpecialTile(b) === 'brazier_slot' ? 0 : 1;
        return ka - kb;
      });
    } else {
      preferred.sort((a, b) => {
        const ka = sim.map.getSpecialTile(a) === 'highground' ? 0 : 1;
        const kb = sim.map.getSpecialTile(b) === 'highground' ? 0 : 1;
        return ka - kb;
      });
    }

    const isFreeLitBuildable = (t: TileCoord): boolean => {
      if (!sim.map.isBuildable(t)) return false;
      if (getTileLight(sim.state, t.col, t.row) === 0) return false;
      if (sim.state.towers.some((tw) => tw.tile.col === t.col && tw.tile.row === t.row)) return false;
      return true;
    };

    for (const t of preferred) {
      if (isFreeLitBuildable(t)) return t;
    }

    // Fallback: any lit buildable tile near the middle of the map
    let fallback: TileCoord | null = null;
    let bestDist = Infinity;
    for (let row = 1; row < MAP_ROWS - 1; row++) {
      for (let col = 2; col < MAP_COLS - 2; col++) {
        const t = { col, row };
        if (!isFreeLitBuildable(t)) continue;
        const d = Math.hypot(col - 9, row - 4);
        if (d < bestDist) {
          bestDist = d;
          fallback = t;
        }
      }
    }
    return fallback;
  }

  private drawGlowBox(
    x: number,
    y: number,
    w: number,
    h: number,
    pulse: number,
    color: number,
  ): void {
    this.gfx.lineStyle(4, color, 0.25 + 0.25 * pulse);
    this.gfx.strokeRoundedRect(x - 2, y - 2, w + 4, h + 4, 4);
    this.gfx.lineStyle(2, color, 0.65 + 0.35 * pulse);
    this.gfx.strokeRoundedRect(x, y, w, h, 3);
  }

  private drawTileBeacon(x: number, y: number, pulse: number, color: number): void {
    const rOuter = 17 + pulse * 6;
    this.gfx.lineStyle(2.5, color, 0.85);
    this.gfx.strokeCircle(x, y, 16);
    this.gfx.lineStyle(1.5, color, 0.7 - pulse * 0.45);
    this.gfx.strokeCircle(x, y, rOuter);
    this.gfx.fillStyle(color, 0.14 + pulse * 0.1);
    this.gfx.fillCircle(x, y, 15);
  }

  private drawComboReticle(x: number, y: number, pulse: number): void {
    const r = 18 + pulse * 3;
    const rot = this.elapsedMs * 0.003;
    this.gfx.lineStyle(2.5, THEME_NUM.emberOrange, 0.92);
    this.gfx.strokeCircle(x, y, r);
    // 4 rotating tick marks
    for (let i = 0; i < 4; i++) {
      const a = rot + (i * Math.PI) / 2;
      this.gfx.beginPath();
      this.gfx.moveTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4));
      this.gfx.lineTo(x + Math.cos(a) * (r + 6), y + Math.sin(a) * (r + 6));
      this.gfx.strokePath();
    }
  }

  private drawBouncingArrow(
    x: number,
    y: number,
    dir: 'down' | 'right',
    color: number,
  ): void {
    this.gfx.fillStyle(color, 1);
    this.gfx.lineStyle(2, 0x1a0c06, 0.9);
    this.gfx.beginPath();
    if (dir === 'down') {
      this.gfx.moveTo(x, y + 6);
      this.gfx.lineTo(x - 8, y - 5);
      this.gfx.lineTo(x + 8, y - 5);
    } else {
      this.gfx.moveTo(x + 6, y);
      this.gfx.lineTo(x - 5, y - 8);
      this.gfx.lineTo(x - 5, y + 8);
    }
    this.gfx.closePath();
    this.gfx.fillPath();
    this.gfx.strokePath();
  }

  private drawAnimatedArc(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: number,
    pulse: number,
  ): void {
    const cx = (x0 + x1) * 0.5;
    const cy = Math.min(y0, y1) - 55;
    const segs = 18;
    const phase = (this.elapsedMs * 0.004) % 1;
    this.gfx.lineStyle(2.5, color, 0.55 + 0.35 * pulse);
    for (let i = 0; i < segs; i++) {
      const t0 = Math.min(1, (i + phase) / segs);
      const t1 = Math.min(1, (i + phase + 0.45) / segs);
      if (t0 >= 1) continue;
      const p0 = quadPoint(x0, y0, cx, cy, x1, y1, t0);
      const p1 = quadPoint(x0, y0, cx, cy, x1, y1, t1);
      this.gfx.beginPath();
      this.gfx.moveTo(p0.x, p0.y);
      this.gfx.lineTo(p1.x, p1.y);
      this.gfx.strokePath();
    }
  }

  private showPill(kind: 'primary' | 'secondary', x: number, y: number, text: string): void {
    const pill = kind === 'primary' ? this.primaryPill : this.secondaryPill;
    const bg = kind === 'primary' ? this.primaryPillBg : this.secondaryPillBg;
    const label = kind === 'primary' ? this.primaryPillText : this.secondaryPillText;
    const prev = kind === 'primary' ? this.lastPrimaryStr : this.lastSecondaryStr;

    if (prev !== text) {
      if (kind === 'primary') this.lastPrimaryStr = text;
      else this.lastSecondaryStr = text;
      label.setText(text);
      const padX = 10;
      const padY = 5;
      const w = Math.max(64, Math.ceil(label.width) + padX * 2);
      const h = Math.ceil(label.height) + padY * 2;
      bg.clear();
      bg.fillStyle(THEME_NUM.bgDark, 0.94);
      bg.fillRoundedRect(-w / 2, -h / 2, w, h, 4);
      bg.lineStyle(
        kind === 'primary' ? 1.5 : 1,
        kind === 'primary' ? THEME_NUM.emberOrange : THEME_NUM.copperHighlight,
        0.95,
      );
      bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 4);
    }

    const metrics = getUiMetrics(this.scene);
    const halfW = Math.ceil(label.width) / 2 + 14;
    const halfH = Math.ceil(label.height) / 2 + 10;
    const clampedX = Math.max(halfW + 6, Math.min(metrics.width - halfW - 6, Math.round(x)));
    const clampedY = Math.max(halfH + 6, Math.min(metrics.height - halfH - 6, Math.round(y)));
    pill.setPosition(clampedX, clampedY);
    pill.setVisible(true);
  }

  destroy(): void {
    this.gfx.destroy();
    this.primaryPill.destroy(true);
    this.secondaryPill.destroy(true);
  }
}

function quadPoint(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  t: number,
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * x0 + 2 * u * t * cx + t * t * x1,
    y: u * u * y0 + 2 * u * t * cy + t * t * y1,
  };
}
