import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import { lerp } from '../../core/math';
import type { Element, EnemyState, Vec2 } from '../../core/types';
import { DEPTH, MAP_X, MAP_Y, TILE, worldToScreen } from '../layout';
import { isTouchPointer } from '../input/inputMode';
import { PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';

const IMMUNE_ELEM_META: Readonly<
  Record<Element, { short: string; hex: string; num: number }>
> = {
  fire: { short: '火', hex: THEME_HEX.fireBright, num: THEME_NUM.fireMain },
  frost: { short: '冰', hex: THEME_HEX.frostBright, num: THEME_NUM.frostMain },
  lightning: { short: '雷', hex: THEME_HEX.lightningBright, num: THEME_NUM.lightningMain },
  physical: { short: '物', hex: THEME_HEX.textPrimary, num: THEME_NUM.copperHighlight },
  none: { short: '无', hex: THEME_HEX.hexBright, num: THEME_NUM.hexMain },
};

interface EnemyNode {
  sprite: Phaser.GameObjects.Sprite;
  shadow: Phaser.GameObjects.Ellipse;
  statusContainer: Phaser.GameObjects.Container;
  statusSig: string;
  hasStatusVisual: boolean;
  prevPos: Vec2;
  curPos: Vec2;
  facingLeft: boolean;
  flashUntilMs: number;
  knockOffsetY: number;
}

export class EnemyView {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly nodes = new Map<number, EnemyNode>();
  private readonly groundOverlayGfx: Phaser.GameObjects.Graphics;
  private readonly flyingOverlayGfx: Phaser.GameObjects.Graphics;
  private readonly bossBarContainer: Phaser.GameObjects.Container;
  private readonly bossBarGfx: Phaser.GameObjects.Graphics;
  private bossBarLabels: Phaser.GameObjects.Text[] = [];
  private lastBossBarSig = '';
  private readonly onHover: (e: EnemyState | null, wx: number, wy: number) => void;
  private readonly onTap?: (e: EnemyState, wx: number, wy: number) => void;
  private latestStates = new Map<number, EnemyState>();

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    onHover: (e: EnemyState | null, wx: number, wy: number) => void,
    onTap?: (e: EnemyState, wx: number, wy: number) => void,
  ) {
    this.scene = scene;
    this.config = config;
    this.onHover = onHover;
    this.onTap = onTap;

    // Two shared overlay layers (ground + flying) eliminate per-enemy Graphics WebGL batch flushes
    this.groundOverlayGfx = scene.add.graphics().setDepth(DEPTH.GROUND_ENEMY_BASE + 15);
    this.flyingOverlayGfx = scene.add.graphics().setDepth(DEPTH.FLYING_ENEMY_BASE + 14);

    this.bossBarContainer = scene.add.container(MAP_X + 140, MAP_Y + 6).setDepth(DEPTH.HUD + 2);
    this.bossBarGfx = scene.add.graphics();
    this.bossBarContainer.add(this.bossBarGfx);
  }

  flashEnemy(uid: number): void {
    const node = this.nodes.get(uid);
    if (!node) return;
    node.flashUntilMs = this.scene.time.now + 60;
    node.knockOffsetY = -1;
    node.sprite.setTintFill(THEME_NUM.emberWhite);
  }

  sync(
    enemies: readonly EnemyState[],
    alpha: number,
    isIlluminated?: (wx: number, wy: number) => boolean,
    colorblind = false,
  ): void {
    const alive = new Set<number>();
    const bosses: EnemyState[] = [];
    this.latestStates.clear();
    const now = this.scene.time.now;
    this.groundOverlayGfx.clear();
    this.flyingOverlayGfx.clear();

    for (const e of enemies) {
      if (!e.alive || e.hp <= 0) continue;
      alive.add(e.uid);
      this.latestStates.set(e.uid, e);
      const def = this.config.enemies.get(e.defId);
      if (def?.role === 'boss') bosses.push(e);

      let node = this.nodes.get(e.uid);
      if (!node) {
        const scr = worldToScreen(e.pos.x, e.pos.y);
        const key = def?.spriteKey ?? 'enemy_wisp';
        const sprite = this.scene.add.sprite(scr.x, scr.y, key, 0).setOrigin(0.5, 0.5);
        const walkAnim = this.scene.anims.get(`${key}_walk`);
        if (walkAnim && walkAnim.frames.length > 0) {
          sprite.play(walkAnim.key);
        }
        sprite.setInteractive();
        sprite.on('pointerover', (ptr: Phaser.Input.Pointer) => {
          if (isTouchPointer(ptr)) return;
          const cur = this.latestStates.get(e.uid) ?? null;
          this.onHover(cur, ptr.worldX, ptr.worldY);
        });
        sprite.on('pointerout', () => this.onHover(null, 0, 0));
        sprite.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
          if (ptr.rightButtonDown()) return;
          const cur = this.latestStates.get(e.uid);
          if (cur) this.onTap?.(cur, ptr.worldX, ptr.worldY);
        });

        const shadow = e.flying
          ? this.scene.add.ellipse(scr.x, scr.y + 9, 12, 5, THEME_NUM.bgDeepest, 0.55)
          : this.scene.add.ellipse(scr.x, scr.y + 7, 12, 4, THEME_NUM.bgDeepest, 0.42);
        const statusContainer = this.scene.add.container(scr.x, scr.y).setVisible(false);

        node = {
          sprite,
          shadow,
          statusContainer,
          statusSig: '',
          hasStatusVisual: false,
          prevPos: { x: e.pos.x, y: e.pos.y },
          curPos: { x: e.pos.x, y: e.pos.y },
          facingLeft: false,
          flashUntilMs: 0,
          knockOffsetY: 0,
        };
        this.nodes.set(e.uid, node);

        // Elite & Boss entry aura ring
        if (def?.role === 'boss' || e.elite) {
          const ring = this.scene.add
            .circle(scr.x, scr.y, def?.role === 'boss' ? 10 : 7, THEME_NUM.emberRed, 0.65)
            .setDepth(DEPTH.FX);
          this.scene.tweens.add({
            targets: ring,
            scaleX: 2.3,
            scaleY: 2.3,
            alpha: 0,
            duration: 380,
            ease: 'Cubic.Out',
            onComplete: () => ring.destroy(),
          });
        }
      }

      if (e.pos.x !== node.curPos.x || e.pos.y !== node.curPos.y) {
        const dx = e.pos.x - node.curPos.x;
        if (Math.abs(dx) > 0.004) {
          node.facingLeft = dx < 0;
        }
        node.prevPos = { x: node.curPos.x, y: node.curPos.y };
        node.curPos = { x: e.pos.x, y: e.pos.y };
      }

      const ix = lerp(node.prevPos.x, node.curPos.x, alpha);
      const iy = lerp(node.prevPos.y, node.curPos.y, alpha);
      const sx = Math.round(MAP_X + ix * TILE);
      const flyBob = e.flying ? Math.round(Math.sin(now * 0.007 + e.uid) * 1.5) : 0;
      const sy = Math.round(MAP_Y + iy * TILE) + flyBob;

      const burrowed = e.burrowedTicks > 0;
      const depthBase = e.flying ? DEPTH.FLYING_ENEMY_BASE : DEPTH.GROUND_ENEMY_BASE;
      const depth = depthBase + iy;

      node.sprite.setFlipX(node.facingLeft);
      const squash = burrowed ? 0 : Math.sin(now * 0.015 + e.uid * 1.7) * 0.05;
      node.sprite.setScale(1 + squash, 1 - squash);
      node.sprite.setPosition(sx, sy + (burrowed ? 2 : 0) + node.knockOffsetY);
      if (node.knockOffsetY !== 0 && now >= node.flashUntilMs) {
        node.knockOffsetY = 0;
      }
      node.sprite.setDepth(depth);
      node.sprite.setAlpha(burrowed ? 0.35 : 1);

      // Keep enemy shadows clearly visible above ground regardless of darkness mask
      node.shadow.setPosition(sx, sy + (e.flying ? 7 : 5));
      node.shadow.setDepth(e.flying ? DEPTH.FX - 1 : DEPTH.PATH_DECOR + 1);

      const litByBeam = isIlluminated ? isIlluminated(sx, sy) : false;

      // Status / flash tint
      if (now < node.flashUntilMs) {
        node.sprite.setTintFill(THEME_NUM.emberWhite);
      } else if (e.chill && e.chill.ticks > 0) {
        node.sprite.setTint(THEME_NUM.frostMain);
      } else if (e.burn && e.burn.ticks > 0) {
        node.sprite.setTint(THEME_NUM.fireMain);
      } else if (e.shockTicks > 0) {
        node.sprite.setTint(THEME_NUM.lightningMain);
      } else if (litByBeam) {
        node.sprite.setTint(THEME_NUM.emberWhite);
      } else {
        node.sprite.clearTint();
      }

      // Elite outline / Boss aura + HP/shield bar + channeling bar + hit-shield pips (shared Graphics layer)
      const overlay = e.flying ? this.flyingOverlayGfx : this.groundOverlayGfx;
      const half = def && (def.role === 'boss' || def.size >= 32) ? 18 : 9;
      const barW = def?.role === 'boss' ? 32 : 16;
      const barX = sx - Math.round(barW / 2);
      const barY = sy - half - 4;

      if (def?.role === 'boss') {
        overlay.lineStyle(1, THEME_NUM.emberOrange, 0.55);
        overlay.strokeCircle(sx, sy + 2, 21);
      } else if (e.elite) {
        overlay.lineStyle(1, THEME_NUM.emberRed, 0.9);
        overlay.strokeRect(sx - half - 1, sy - half - 1, half * 2 + 2, half * 2 + 2);
      } else if (litByBeam) {
        overlay.lineStyle(1, THEME_NUM.emberYellow, 0.55);
        overlay.strokeCircle(sx, sy, half + 1);
      }

      if (e.shield > 0) {
        overlay.lineStyle(1, THEME_NUM.shieldMain, 0.85);
        overlay.strokeCircle(sx, sy, half + 2);
      }

      if (e.phaseImmune && e.phaseImmune.ticks > 0) {
        const meta = IMMUNE_ELEM_META[e.phaseImmune.element];
        const pulse = 0.65 + 0.35 * Math.sin(now * 0.015 + e.uid);
        overlay.lineStyle(2, meta.num, pulse);
        overlay.strokeCircle(sx, sy, half + 4);
      }

      // Exposed Fog Stalker bright amber vulnerability halo
      if (e.litExposed) {
        const ep = 0.6 + 0.35 * Math.sin(now * 0.016 + e.uid);
        overlay.lineStyle(1.5, THEME_NUM.emberYellow, ep);
        overlay.strokeCircle(sx, sy, half + 3.5);
      }

      // Stagger break orbiting golden stars + golden flash ring
      if ((e.staggerTicks ?? 0) > 0) {
        overlay.lineStyle(1.5, THEME_NUM.emberYellow, 0.9);
        overlay.strokeCircle(sx, sy, half + 3);
        for (let k = 0; k < 3; k++) {
          const ang = now * 0.01 + k * ((Math.PI * 2) / 3);
          const ox = Math.round(sx + Math.cos(ang) * (half + 2));
          const oy = Math.round(sy - half + Math.sin(ang) * 3);
          overlay.fillStyle(THEME_NUM.emberYellow, 1);
          overlay.fillRect(ox - 1, oy - 1, 3, 3);
        }
      }

      // 2.5s Interruptible Channeling telegraph ring & wide red-gold progress bar with '!' marker
      let statusY = barY - 6;
      if (e.channeling) {
        const ch = e.channeling;
        const pct = Math.max(0, Math.min(1, 1 - ch.ticksLeft / Math.max(1, ch.totalTicks)));
        const pulse = 0.6 + 0.4 * Math.sin(now * 0.025);
        overlay.lineStyle(2, THEME_NUM.emberRed, pulse);
        overlay.strokeCircle(sx, sy, half + 5);
        const chW = def?.role === 'boss' ? 42 : 28;
        const chX = sx - Math.round(chW / 2);
        const chY = barY - 8;
        // Tiny left '!' alert badge flush against the channeling bar
        overlay.fillStyle(THEME_NUM.emberRed, 0.95);
        overlay.fillRect(chX - 7, chY - 1, 6, 6);
        overlay.lineStyle(1, THEME_NUM.emberYellow, pulse);
        overlay.strokeRect(chX - 7, chY - 1, 6, 6);
        overlay.fillStyle(THEME_NUM.emberWhite, 1);
        overlay.fillRect(chX - 5, chY, 2, 2);
        overlay.fillRect(chX - 5, chY + 3, 2, 1);
        // 4px-tall pulsing red-gold cast bar
        overlay.fillStyle(THEME_NUM.bgDeepest, 0.95);
        overlay.fillRect(chX - 1, chY - 1, chW + 2, 6);
        const fillW = Math.round(chW * pct);
        if (fillW > 0) {
          overlay.fillStyle(THEME_NUM.emberRed, 0.95);
          overlay.fillRect(chX, chY, fillW, 4);
          overlay.fillStyle(THEME_NUM.emberOrange, 1);
          overlay.fillRect(chX, chY, fillW, 2);
          overlay.fillStyle(THEME_NUM.emberYellow, pulse);
          overlay.fillRect(chX, chY, fillW, 1);
        }
        overlay.lineStyle(1, THEME_NUM.emberYellow, pulse);
        overlay.strokeRect(chX - 1, chY - 1, chW + 2, 6);
        // Lift status row cleanly above the channeling bar so neither overlaps
        statusY = chY - 7;
      }

      // Prismatic Hit-Shield high-contrast 4x4 pips with dark 1px outline & bright cyan-white core
      if ((e.hitShield ?? 0) > 0) {
        const count = Math.min(8, e.hitShield!);
        const pipGap = count > 5 ? 6 : 7;
        const totalPipW = (count - 1) * pipGap;
        const px0 = sx - Math.round(totalPipW / 2);
        const py = sy + half + 4;
        for (let p = 0; p < count; p++) {
          const px = px0 + p * pipGap;
          overlay.fillStyle(THEME_NUM.bgDeepest, 0.98);
          overlay.fillRect(px - 3, py - 3, 6, 6);
          overlay.fillStyle(PALETTE_NUM.cyan, 1);
          overlay.fillRect(px - 2, py - 2, 4, 4);
          overlay.fillStyle(THEME_NUM.emberWhite, 1);
          overlay.fillRect(px - 1, py - 1, 2, 2);
        }
      }

      // Frost shell: stays visible even when a burn/shock tint takes tint priority, and
      // signals "fire damage now triggers 1.5x thermal shock" on this enemy.
      if (e.chill && e.chill.ticks > 0) {
        const pulse = 0.65 + 0.3 * Math.sin(now * 0.012 + e.uid);
        const r = half + 3;
        overlay.lineStyle(1, THEME_NUM.frostBright, pulse);
        overlay.strokeRect(sx - r, sy - r, r * 2, r * 2);
        overlay.fillStyle(THEME_NUM.emberWhite, pulse);
        overlay.fillRect(sx - r - 1, sy - r - 1, 3, 3);
        overlay.fillRect(sx + r - 1, sy - r - 1, 3, 3);
        overlay.fillRect(sx - r - 1, sy + r - 1, 3, 3);
        overlay.fillRect(sx + r - 1, sy + r - 1, 3, 3);
      }

      const hpRatio = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      overlay.fillStyle(THEME_NUM.bgDeepest, 1);
      overlay.fillRect(barX - 1, barY - 1, barW + 2, 4);
      overlay.fillStyle(colorblind ? 0xe69f00 : THEME_NUM.hpMain, 1);
      overlay.fillRect(barX, barY, Math.round(barW * hpRatio), 2);
      if (e.shield > 0) {
        const shRatio = Math.min(1, e.shield / Math.max(1, e.maxHp));
        overlay.fillStyle(colorblind ? 0x56b4e9 : THEME_NUM.shieldBright, 1);
        overlay.fillRect(barX, barY, Math.round(barW * shRatio), 1);
        if (colorblind) {
          overlay.fillStyle(THEME_NUM.emberWhite, 0.9);
          overlay.fillRect(barX + Math.max(0, Math.round(barW * shRatio) - 1), barY - 1, 1, 3);
        }
      }

      // Icon + number status row above HP bar (or above channeling bar when casting)
      const hasChill = Boolean(e.chill && e.chill.ticks > 0);
      const burnStacks = e.burn && e.burn.ticks > 0 ? e.burn.stacks : 0;
      const hasShock = e.shockTicks > 0;
      const hexStacks = e.hex?.stacks ?? 0;
      const hasRoot = e.rootTicks > 0;
      const immuneElem =
        e.phaseImmune && e.phaseImmune.ticks > 0 ? e.phaseImmune.element : '';
      const immuneSec =
        e.phaseImmune && e.phaseImmune.ticks > 0 ? Math.ceil(e.phaseImmune.ticks / 20) : 0;
      const sig = `${hasChill ? 1 : 0}|${burnStacks}|${hasShock ? 1 : 0}|${hexStacks}|${hasRoot ? 1 : 0}|${immuneElem}:${immuneSec}`;
      node.statusContainer.setPosition(sx, statusY);
      node.statusContainer.setDepth(
        e.flying ? DEPTH.FLYING_ENEMY_BASE + 14.5 : DEPTH.GROUND_ENEMY_BASE + 15.5,
      );

      if (sig !== node.statusSig) {
        node.statusSig = sig;
        node.statusContainer.removeAll(true);
        const badges: Array<{ frame: number; count?: number; color: string }> = [];
        if (hasChill) badges.push({ frame: 0, color: THEME_HEX.frostBright });
        if (burnStacks > 0) badges.push({ frame: 1, count: burnStacks, color: THEME_HEX.emberOrange });
        if (hasShock) badges.push({ frame: 2, color: THEME_HEX.energyBright });
        if (hexStacks > 0) {
          badges.push({
            frame: 3,
            count: hexStacks,
            color: hexStacks >= 5 ? THEME_HEX.emberYellow : THEME_HEX.hexBright,
          });
        }
        if (hasRoot) badges.push({ frame: 4, color: THEME_HEX.hpBright });

        const hasIcons = this.scene.textures.exists('status_icons');
        const hasImmuneBadge = immuneElem !== '' && immuneSec > 0;
        node.hasStatusVisual = badges.length > 0 || hasImmuneBadge;
        node.statusContainer.setVisible(node.hasStatusVisual);
        const step = 11;
        const immuneExtraW = hasImmuneBadge ? 22 : 0;
        const totalW = Math.max(0, (badges.length - 1) * step) + immuneExtraW;
        const startX = -Math.round(totalW / 2);
        badges.forEach((b, idx) => {
          const bx = startX + idx * step;
          if (hasIcons) {
            node.statusContainer.add(
              this.scene.add.image(bx, 0, 'status_icons', b.frame).setScale(0.7).setOrigin(0.5, 0.5),
            );
          }
          if (b.count !== undefined && b.count > 0) {
            node.statusContainer.add(
              createPixelText(this.scene, bx + 4, 1, String(b.count), {
                size: 8,
                color: b.color,
                originX: 0,
                originY: 0.5,
              }).setScale(0.75),
            );
          }
        });

        if (hasImmuneBadge) {
          const meta = IMMUNE_ELEM_META[immuneElem];
          const ix = badges.length > 0 ? startX + badges.length * step + 4 : 0;
          const shieldGfx = this.scene.add.graphics();
          // Compact element-colored shield emblem
          shieldGfx.fillStyle(THEME_NUM.bgDeepest, 0.92);
          shieldGfx.fillRect(ix - 5, -5, 22, 10);
          shieldGfx.lineStyle(1, meta.num, 0.95);
          shieldGfx.strokeRect(ix - 5, -5, 22, 10);
          shieldGfx.fillStyle(meta.num, 1);
          shieldGfx.fillRect(ix - 3, -3, 5, 4);
          shieldGfx.fillRect(ix - 2, 1, 3, 2);
          node.statusContainer.add(shieldGfx);
          node.statusContainer.add(
            createPixelText(this.scene, ix + 3, 0, `${meta.short}${immuneSec}`, {
              size: 8,
              color: meta.hex,
              originX: 0,
              originY: 0.5,
            }).setScale(0.75),
          );
        }
      }
    }

    for (const [uid, node] of this.nodes.entries()) {
      if (!alive.has(uid)) {
        node.sprite.destroy();
        node.shadow.destroy();
        node.statusContainer.destroy(true);
        this.nodes.delete(uid);
      }
    }

    this.renderBossBars(bosses);
  }

  private renderBossBars(bosses: EnemyState[]): void {
    const sig = bosses
      .slice(0, 2)
      .map((b) => `${b.uid}:${Math.ceil(b.hp)}/${b.maxHp}:${Math.ceil(b.shield)}`)
      .join('|');
    if (sig === this.lastBossBarSig) return;
    this.lastBossBarSig = sig;
    this.bossBarGfx.clear();
    for (const t of this.bossBarLabels) t.destroy();
    this.bossBarLabels = [];
    if (bosses.length === 0) return;

    const totalW = 200;
    const gap = 8;
    const barW = bosses.length === 1 ? totalW : Math.floor((totalW - gap) / 2);
    const barH = 14;

    bosses.slice(0, 2).forEach((b, idx) => {
      const bx = idx * (barW + gap);
      const ratio = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
      this.bossBarGfx.fillStyle(THEME_NUM.bgDeepest, 0.92);
      this.bossBarGfx.fillRect(bx, 0, barW, barH);
      this.bossBarGfx.lineStyle(1, THEME_NUM.copperMid, 0.9);
      this.bossBarGfx.strokeRect(bx, 0, barW, barH);
      this.bossBarGfx.fillStyle(THEME_NUM.hpMain, 1);
      this.bossBarGfx.fillRect(bx + 1, 1, Math.round((barW - 2) * ratio), barH - 2);
      if (b.shield > 0) {
        const shRatio = Math.min(1, b.shield / Math.max(1, b.maxHp));
        this.bossBarGfx.fillStyle(THEME_NUM.shieldBright, 1);
        this.bossBarGfx.fillRect(bx + 1, 1, Math.round((barW - 2) * shRatio), 2);
      }
      const def = this.config.enemies.get(b.defId);
      // Draw phase threshold tick marks at each bossPhases atHpPct
      const bossPhasesAb = (def?.abilities ?? b.abilities).find((a) => a.kind === 'bossPhases');
      if (bossPhasesAb && bossPhasesAb.kind === 'bossPhases') {
        for (const phase of bossPhasesAb.phases) {
          const tickX = bx + 1 + Math.round((barW - 2) * phase.atHpPct);
          this.bossBarGfx.lineStyle(1, THEME_NUM.bgDeepest, 0.9);
          this.bossBarGfx.lineBetween(tickX + 1, 1, tickX + 1, barH - 1);
          this.bossBarGfx.lineStyle(1, THEME_NUM.emberYellow, 0.95);
          this.bossBarGfx.lineBetween(tickX, 1, tickX, barH - 1);
        }
      }
      const lbl = createPixelText(
        this.scene,
        bx + Math.round(barW / 2),
        Math.round(barH / 2),
        `${def?.name ?? b.defId} ${Math.ceil(b.hp)}/${b.maxHp}`,
        { size: 9, color: THEME_HEX.textPrimary, originX: 0.5, originY: 0.5 },
      );
      this.bossBarContainer.add(lbl);
      this.bossBarLabels.push(lbl);
    });
  }

  destroy(): void {
    this.groundOverlayGfx.destroy();
    this.flyingOverlayGfx.destroy();
    for (const node of this.nodes.values()) {
      node.sprite.destroy();
      node.shadow.destroy();
      node.statusContainer.destroy(true);
    }
    this.nodes.clear();
    this.bossBarContainer.destroy(true);
  }
}
