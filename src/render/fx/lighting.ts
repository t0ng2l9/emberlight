import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import { tileKey } from '../../core/math';
import type { BattleMap } from '../../core/sim/battleMap';
import type { Element, LightState, TowerState } from '../../core/types';
import { DEPTH, MAP_H, MAP_W, MAP_X, MAP_Y, TILE, tileCenterToScreen } from '../layout';
import { getActTheme, THEME_NUM } from '../theme';

const LIGHT_TEX_KEY = 'fx_soft_light_disc';
const MIST_TEX_KEY = 'fx_mist_ribbon';

interface TransientLight {
  x: number;
  y: number;
  radius: number;
  lifeMs: number;
  maxLifeMs: number;
}

export class AtmosphericLighting {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly maskRt: Phaser.GameObjects.RenderTexture;
  private readonly glowLayer: Phaser.GameObjects.Graphics;
  private readonly beamGfx: Phaser.GameObjects.Graphics;
  private readonly beamShadowGfx: Phaser.GameObjects.Graphics;
  private readonly mistSprites: Phaser.GameObjects.TileSprite[] = [];
  private readonly ashParticles: Array<{ rect: Phaser.GameObjects.Rectangle; vx: number; vy: number }> = [];
  private readonly beamMotes: Array<{
    rect: Phaser.GameObjects.Rectangle;
    distNorm: number;
    angleOffsetNorm: number;
    speed: number;
    phase: number;
  }> = [];
  private readonly fogPulseGfx: Phaser.GameObjects.Graphics;
  private lastFogTideLevel = -1;
  private fogPulseMs = 0;
  private readonly vignetteGfx: Phaser.GameObjects.Graphics;
  private readonly clipBorderGfx: Phaser.GameObjects.Graphics;
  private readonly stampImg: Phaser.GameObjects.Image;
  private readonly beamEraseGfx: Phaser.GameObjects.Graphics;
  private readonly transientLights: TransientLight[] = [];
  private lastMaskSig = '';
  private lastBeamDrawAngle = Number.NaN;
  private lastBeamDrawHalfRad = Number.NaN;
  private lastFlashRedrawMs = -100;
  private hadVisualFlash = false;

  private readonly corePos: { x: number; y: number };
  private readonly brazierTiles: Array<{ col: number; row: number; key: string }> = [];
  private readonly brazierKeySet = new Set<string>();
  private readonly blockedScreens: Array<{ x: number; y: number }> = [];
  private readonly darknessAlpha: number;
  private readonly darknessTint: number;
  private beamAngle = -0.5;
  private beamHalfRad = (220 * Math.PI) / 1800;
  private elapsedMs = 0;

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    coreCol: number,
    coreRow: number,
    act: number,
    map?: BattleMap,
  ) {
    this.scene = scene;
    this.config = config;
    if (map) {
      for (const st of map.specialTiles) {
        if (st.kind === 'brazier_slot') {
          const k = tileKey(st);
          this.brazierTiles.push({ col: st.col, row: st.row, key: k });
          this.brazierKeySet.add(k);
        }
      }
      for (const bk of map.blockedTiles) {
        const [cStr, rStr] = bk.split(',');
        const col = Number(cStr);
        const row = Number(rStr);
        if (Number.isFinite(col) && Number.isFinite(row)) {
          this.blockedScreens.push(tileCenterToScreen(col, row));
        }
      }
    }
    const theme = getActTheme(act);
    this.darknessAlpha = theme.darknessAlpha;
    this.darknessTint = theme.darknessTint;

    const cp = tileCenterToScreen(coreCol, coreRow);
    this.corePos = { x: cp.x, y: cp.y - 6 };

    this.ensureTextures();
    this.stampImg = scene.make.image({ key: LIGHT_TEX_KEY, add: false });
    this.beamEraseGfx = scene.make.graphics({}, false);

    // Darkness mask over battle map area
    this.maskRt = scene.add
      .renderTexture(MAP_X, MAP_Y, MAP_W, MAP_H)
      .setOrigin(0, 0)
      .setDepth(DEPTH.FX - 4);

    // Warm/elemental additive ground glow halos
    this.glowLayer = scene.add
      .graphics()
      .setDepth(DEPTH.PATH_DECOR + 2)
      .setBlendMode(Phaser.BlendModes.ADD);

    // Rotating lighthouse beam (soft 3-cone additive sweep) + 2D rock shadow wedges
    this.beamGfx = scene.add
      .graphics()
      .setDepth(DEPTH.FX - 3)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.beamShadowGfx = scene.add
      .graphics()
      .setDepth(DEPTH.FX - 2.5);

    // Opaque outer margin frame around map (replaces expensive WebGL GeometryMask stencil passes)
    this.clipBorderGfx = scene.add.graphics().setDepth(DEPTH.FX + 1);
    this.clipBorderGfx.fillStyle(THEME_NUM.bgDeepest, 1);
    this.clipBorderGfx.fillRect(0, 0, 640, MAP_Y);
    this.clipBorderGfx.fillRect(0, 0, MAP_X, 360);
    this.clipBorderGfx.fillRect(MAP_X + MAP_W, 0, 640 - (MAP_X + MAP_W), 360);
    this.clipBorderGfx.fillRect(0, MAP_Y + MAP_H, 640, 360 - (MAP_Y + MAP_H));

    // 2 counter-drifting mist layers (strictly below HUD)
    const mist1 = scene.add
      .tileSprite(MAP_X, MAP_Y, MAP_W, MAP_H, MIST_TEX_KEY)
      .setOrigin(0, 0)
      .setAlpha(theme.mistAlpha)
      .setTint(Phaser.Display.Color.HexStringToColor(theme.envMist).color)
      .setDepth(DEPTH.FX - 2);
    const mist2 = scene.add
      .tileSprite(MAP_X, MAP_Y, MAP_W, MAP_H, MIST_TEX_KEY)
      .setOrigin(0, 0)
      .setAlpha(theme.mistAlpha * 0.72)
      .setTileScale(1.4, 1.2)
      .setTint(Phaser.Display.Color.HexStringToColor(theme.envMist).color)
      .setDepth(DEPTH.FX - 2);
    this.mistSprites.push(mist1, mist2);

    // Act-4 / subtle ember motes drifting across map
    const moteCount = theme.isAsh ? 18 : 7;
    for (let i = 0; i < moteCount; i++) {
      const mx = MAP_X + ((i * 53 + 17) % MAP_W);
      const my = MAP_Y + ((i * 37 + 11) % MAP_H);
      const col = theme.isAsh
        ? i % 3 === 0
          ? THEME_NUM.emberOrange
          : THEME_NUM.textMuted
        : THEME_NUM.emberYellow;
      const rect = scene.add
        .rectangle(mx, my, i % 4 === 0 ? 2 : 1, 1, col, theme.isAsh ? 0.42 : 0.25)
        .setDepth(DEPTH.FX - 1);
      this.ashParticles.push({
        rect,
        vx: (theme.isAsh ? -8 : 4) + (i % 3) * 2,
        vy: theme.isAsh ? 5 + (i % 4) : -(2 + (i % 3)),
      });
    }

    // Volumetric God-Ray Motes drifting inside the live main lighthouse beam cone
    for (let i = 0; i < 10; i++) {
      const rect = scene.add
        .rectangle(this.corePos.x, this.corePos.y, i % 3 === 0 ? 2 : 1, 1, THEME_NUM.emberWhite, 0.35)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(DEPTH.FX - 2);
      this.beamMotes.push({
        rect,
        distNorm: 0.14 + (i * 0.083) % 0.82,
        angleOffsetNorm: ((i * 37) % 100) / 50 - 1,
        speed: 0.04 + (i % 4) * 0.014,
        phase: i * 1.1,
      });
    }

    // Fog-tide contraction wave ripple overlay
    this.fogPulseGfx = scene.add.graphics().setDepth(DEPTH.FX - 1.5);

    // Subtle map corner vignette
    this.vignetteGfx = scene.add.graphics().setDepth(DEPTH.FX - 1);
    this.drawVignette();
  }

  private ensureTextures(): void {
    if (!this.scene.textures.exists(LIGHT_TEX_KEY)) {
      const size = 128;
      const tex = this.scene.textures.createCanvas(LIGHT_TEX_KEY, size, size);
      if (tex) {
        const ctx = tex.getContext();
        const imgData = ctx.createImageData(size, size);
        const data = imgData.data;
        const r = size / 2;
        const bayer4 = [
          [0, 8, 2, 10],
          [12, 4, 14, 6],
          [3, 11, 1, 9],
          [15, 7, 13, 5],
        ];
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const distNorm = Math.hypot(x - r + 0.5, y - r + 0.5) / r;
            let alphaByte = 0;
            if (distNorm < 0.26) {
              alphaByte = 255;
            } else if (distNorm < 1) {
              const raw = Math.max(0, 1 - (distNorm - 0.26) / 0.74);
              const level = raw * 5;
              const floor = Math.floor(level);
              const threshold = bayer4[y & 3]![x & 3]! / 16;
              const q = Math.min(5, floor + (level - floor > threshold ? 1 : 0));
              alphaByte = Math.round((q / 5) * 255);
            }
            const idx = (y * size + x) * 4;
            data[idx] = 255;
            data[idx + 1] = 255;
            data[idx + 2] = 255;
            data[idx + 3] = alphaByte;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        tex.refresh();
      }
    }

    if (!this.scene.textures.exists(MIST_TEX_KEY)) {
      const w = 128;
      const h = 96;
      const tex = this.scene.textures.createCanvas(MIST_TEX_KEY, w, h);
      if (tex) {
        const ctx = tex.getContext();
        ctx.clearRect(0, 0, w, h);
        const puffs = [
          [22, 24, 28, 0.22],
          [78, 18, 34, 0.18],
          [52, 58, 38, 0.2],
          [108, 66, 28, 0.16],
          [14, 76, 24, 0.14],
        ];
        for (const [px, py, pr, pa] of puffs) {
          for (const ox of [-w, 0, w]) {
            const g = ctx.createRadialGradient(px! + ox, py!, 0, px! + ox, py!, pr!);
            g.addColorStop(0, `rgba(255,255,255,${pa})`);
            g.addColorStop(0.6, `rgba(255,255,255,${pa! * 0.4})`);
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          }
        }
        tex.refresh();
      }
    }
  }

  private drawVignette(): void {
    const g = this.vignetteGfx;
    g.clear();
    const layers = [
      { inset: 0, alpha: 0.26 },
      { inset: 4, alpha: 0.16 },
      { inset: 10, alpha: 0.08 },
    ];
    for (const l of layers) {
      g.lineStyle(l.inset === 0 ? 4 : 6, this.darknessTint, l.alpha);
      g.strokeRect(
        MAP_X + l.inset,
        MAP_Y + l.inset,
        MAP_W - l.inset * 2,
        MAP_H - l.inset * 2,
      );
    }
  }

  getCoreScreenPos(): { x: number; y: number } {
    return { x: this.corePos.x, y: this.corePos.y };
  }

  addFlash(worldScreenX: number, worldScreenY: number, radius = 44, durationMs = 280): void {
    this.transientLights.push({
      x: worldScreenX,
      y: worldScreenY,
      radius,
      lifeMs: durationMs,
      maxLifeMs: durationMs,
    });
  }

  isIlluminatedByBeam(wx: number, wy: number): boolean {
    const dx = wx - this.corePos.x;
    const dy = wy - this.corePos.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 260) return false;
    const ang = Math.atan2(dy, dx);
    let diff = ang - this.beamAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) <= this.beamHalfRad;
  }

  private elementGlowColor(el: Element): number {
    switch (el) {
      case 'fire':
        return THEME_NUM.emberOrange;
      case 'frost':
        return THEME_NUM.frostMain;
      case 'lightning':
        return THEME_NUM.lightningMain;
      case 'none':
        return THEME_NUM.hexMain;
      default:
        return THEME_NUM.emberYellow;
    }
  }

  update(deltaMs: number, towers: readonly TowerState[], lightState?: LightState): void {
    this.elapsedMs += deltaMs;
    const dt = deltaMs / 1000;

    // CR-01: Beam angle & width are strictly read-only from core deterministic LightState
    if (lightState) {
      this.beamAngle = (lightState.beamAngleDeg10 * Math.PI) / 1800;
      this.beamHalfRad = ((lightState.beamHalfAngleDeg10 ?? 220) * Math.PI) / 1800;
      if (this.lastFogTideLevel >= 0 && lightState.fogTideLevel > this.lastFogTideLevel) {
        this.fogPulseMs = 450;
      }
      this.lastFogTideLevel = lightState.fogTideLevel;
    }

    // Volumetric beam dust motes shimmering inside the live beam cone
    const maxBeamPx = Math.min(MAP_W, 13 * TILE);
    for (const m of this.beamMotes) {
      m.distNorm += m.speed * dt;
      if (m.distNorm > 0.96) m.distNorm = 0.12;
      const sway = Math.sin(this.elapsedMs * 0.0018 + m.phase) * 0.14;
      const ang = this.beamAngle + (m.angleOffsetNorm * 0.78 + sway) * this.beamHalfRad;
      const r = m.distNorm * maxBeamPx;
      const mx = this.corePos.x + Math.cos(ang) * r;
      const my = this.corePos.y + Math.sin(ang) * r;
      const inMap = mx > MAP_X + 2 && mx < MAP_X + MAP_W - 2 && my > MAP_Y + 2 && my < MAP_Y + MAP_H - 2;
      m.rect.setVisible(inMap);
      if (inMap) {
        m.rect.setPosition(Math.round(mx), Math.round(my));
        const edgeFade = Math.sin(m.distNorm * Math.PI);
        const twinkle = 0.55 + 0.45 * Math.sin(this.elapsedMs * 0.004 + m.phase);
        m.rect.setAlpha(0.38 * edgeFade * twinkle);
      }
    }

    // Fog-tide contraction pulse ring on wave transitions
    if (this.fogPulseMs > 0) {
      this.fogPulseMs = Math.max(0, this.fogPulseMs - deltaMs);
      const t = 1 - this.fogPulseMs / 450;
      const fogShrink = (lightState?.fogTideLevel ?? 0) * 0.45 * (lightState?.fogTideStepMul ?? 1);
      const targetR = Math.max(3.2, 6.5 - fogShrink) * TILE;
      const curR = targetR + (1 - t) * 44;
      this.fogPulseGfx.clear();
      if (this.fogPulseMs > 0) {
        this.fogPulseGfx.lineStyle(2, THEME_NUM.hexBright, 0.48 * (1 - t));
        this.fogPulseGfx.strokeCircle(this.corePos.x, this.corePos.y, curR);
        this.fogPulseGfx.lineStyle(5, this.darknessTint, 0.32 * (1 - t));
        this.fogPulseGfx.strokeCircle(this.corePos.x, this.corePos.y, curR + 4);
      }
    }

    // Mist drift
    if (this.mistSprites[0]) {
      this.mistSprites[0].tilePositionX += dt * 4.5;
    }
    if (this.mistSprites[1]) {
      this.mistSprites[1].tilePositionX -= dt * 7.5;
    }

    // Drifting ember/ash motes
    for (const p of this.ashParticles) {
      p.rect.x += p.vx * dt;
      p.rect.y += p.vy * dt;
      if (p.rect.x < MAP_X) p.rect.x += MAP_W;
      if (p.rect.x >= MAP_X + MAP_W) p.rect.x -= MAP_W;
      if (p.rect.y < MAP_Y) p.rect.y += MAP_H;
      if (p.rect.y >= MAP_Y + MAP_H) p.rect.y -= MAP_H;
    }

    // Expire visual flash lights
    for (let i = this.transientLights.length - 1; i >= 0; i--) {
      this.transientLights[i]!.lifeMs -= deltaMs;
      if (this.transientLights[i]!.lifeMs <= 0) {
        this.transientLights.splice(i, 1);
      }
    }

    // Compute light signature so we only redraw the RenderTexture when light actually changes
    let maskSig = lightState
      ? `${lightState.beamAngleDeg10}:${lightState.beamHalfAngleDeg10 ?? 220}:${lightState.fogTideLevel}:${lightState.fogTideStepMul ?? 1}:${lightState.litBraziers.length}:${lightState.transientLights.length}:${towers.length}`
      : 'fallback';
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i]!;
      maskSig += `|${t.uid}:${t.level}:${t.extinguishedTicks ?? 0}`;
    }
    const hasVisualFlash = this.transientLights.length > 0;
    const flashEnded = this.hadVisualFlash && !hasVisualFlash;
    const flashTickDue = hasVisualFlash && this.elapsedMs - this.lastFlashRedrawMs >= 66;
    const shouldRedrawMask = maskSig !== this.lastMaskSig || flashTickDue || flashEnded;

    if (shouldRedrawMask) {
      this.lastMaskSig = maskSig;
      this.hadVisualFlash = hasVisualFlash;
      if (hasVisualFlash) this.lastFlashRedrawMs = this.elapsedMs;
      this.maskRt.clear();
      this.maskRt.fill(this.darknessTint, Math.min(0.72, this.darknessAlpha + 0.14));

      const punch = (wx: number, wy: number, radiusPx: number, alpha = 1): void => {
        const scale = (radiusPx * 2) / 128;
        this.stampImg.setScale(scale).setAlpha(alpha);
        this.maskRt.erase(this.stampImg, wx - MAP_X, wy - MAP_Y);
      };

      const fogShrink =
        (lightState?.fogTideLevel ?? 0) * 0.45 * (lightState?.fogTideStepMul ?? 1);
      const coreDimPx = Math.max(3.2, 6.5 - fogShrink) * TILE;
      punch(this.corePos.x, this.corePos.y, coreDimPx, 0.96);

      // Erase main lighthouse beam cone in ONE draw call instead of 100+ tile stamps
      const bLen = 24 * TILE;
      const localCoreX = this.corePos.x - MAP_X;
      const localCoreY = this.corePos.y - MAP_Y;
      const ba1 = this.beamAngle - this.beamHalfRad;
      const ba2 = this.beamAngle + this.beamHalfRad;
      this.beamEraseGfx.clear();
      this.beamEraseGfx.fillStyle(0xffffff, 0.94);
      this.beamEraseGfx.beginPath();
      this.beamEraseGfx.moveTo(localCoreX, localCoreY);
      this.beamEraseGfx.lineTo(localCoreX + Math.cos(ba1) * bLen, localCoreY + Math.sin(ba1) * bLen);
      this.beamEraseGfx.lineTo(localCoreX + Math.cos(ba2) * bLen, localCoreY + Math.sin(ba2) * bLen);
      this.beamEraseGfx.closePath();
      this.beamEraseGfx.fillPath();
      this.maskRt.erase(this.beamEraseGfx, 0, 0);

      if (lightState) {
        for (const ctl of lightState.transientLights) {
          const sx = MAP_X + ctl.x * TILE;
          const sy = MAP_Y + ctl.y * TILE;
          punch(sx, sy, ctl.radius * TILE, 0.95);
        }
      }

      this.glowLayer.clear();
      // Lighthouse warm ground halo
      this.glowLayer.fillStyle(THEME_NUM.emberOrange, 0.14);
      this.glowLayer.fillCircle(this.corePos.x, this.corePos.y, 56);
      this.glowLayer.fillStyle(THEME_NUM.emberYellow, 0.12);
      this.glowLayer.fillCircle(this.corePos.x, this.corePos.y, 26);

      // Empty ancient brazier spark pools
      const litSet = new Set(lightState?.litBraziers ?? []);
      for (const bz of this.brazierTiles) {
        const bp = tileCenterToScreen(bz.col, bz.row);
        const isLit = litSet.has(bz.key);
        punch(bp.x, bp.y, isLit ? TILE * 2.8 : 18, isLit ? 0.95 : 0.35);
        this.glowLayer.fillStyle(THEME_NUM.emberOrange, isLit ? 0.22 : 0.09);
        this.glowLayer.fillCircle(bp.x, bp.y, isLit ? 32 : 12);
      }

      // Tower light pools
      for (const t of towers) {
        const tp = tileCenterToScreen(t.tile.col, t.tile.row);
        const def = this.config.towers.get(t.defId);
        const el = def?.element ?? 'physical';
        const baseR = el === 'fire' ? 38 : el === 'physical' ? 24 : 32;
        const onBrazier = this.brazierKeySet.has(tileKey(t.tile));
        const radius = (baseR + (t.level - 1) * 7) * (onBrazier ? 1.85 : 1);
        punch(tp.x, tp.y, radius, onBrazier ? 0.95 : el === 'physical' ? 0.65 : 0.85);

        const glowCol = this.elementGlowColor(el);
        const alpha =
          (el === 'physical' ? 0.06 : 0.11) + (t.level >= 3 ? 0.05 : 0) + (onBrazier ? 0.06 : 0);
        this.glowLayer.fillStyle(glowCol, alpha);
        this.glowLayer.fillCircle(tp.x, tp.y, Math.round(radius * 0.65));
        if (onBrazier) {
          this.glowLayer.fillStyle(THEME_NUM.emberYellow, 0.08);
          this.glowLayer.fillCircle(tp.x, tp.y, Math.round(radius * 0.9));
        }
      }

      for (const fl of this.transientLights) {
        const ratio = fl.lifeMs / fl.maxLifeMs;
        punch(fl.x, fl.y, fl.radius * (0.7 + 0.3 * ratio), ratio);
        this.glowLayer.fillStyle(THEME_NUM.emberYellow, 0.18 * ratio);
        this.glowLayer.fillCircle(fl.x, fl.y, fl.radius * 0.6);
      }
    }

    // Only redraw beam cones & rock shadows when beam angle or beam width actually changes
    if (
      this.beamAngle !== this.lastBeamDrawAngle ||
      this.beamHalfRad !== this.lastBeamDrawHalfRad
    ) {
      this.lastBeamDrawAngle = this.beamAngle;
      this.lastBeamDrawHalfRad = this.beamHalfRad;
      // Soft 3-cone lighthouse beam (matches core beamHalfAngleDeg10 & 24-tile full-map range)
      this.beamGfx.clear();
      const len = 24 * TILE;
      const drawCone = (halfSpread: number, alpha: number, color: number): void => {
        const a1 = this.beamAngle - halfSpread;
        const a2 = this.beamAngle + halfSpread;
        this.beamGfx.fillStyle(color, alpha);
        this.beamGfx.beginPath();
        this.beamGfx.moveTo(this.corePos.x, this.corePos.y);
        this.beamGfx.lineTo(
          this.corePos.x + Math.cos(a1) * len,
          this.corePos.y + Math.sin(a1) * len,
        );
        this.beamGfx.lineTo(
          this.corePos.x + Math.cos(a2) * len,
          this.corePos.y + Math.sin(a2) * len,
        );
        this.beamGfx.closePath();
        this.beamGfx.fillPath();
      };
      drawCone(this.beamHalfRad, 0.06, THEME_NUM.emberOrange);
      drawCone(this.beamHalfRad * 0.625, 0.075, THEME_NUM.emberYellow);
      drawCone(this.beamHalfRad * 0.29, 0.085, THEME_NUM.emberWhite);

      // 2D rock shadow wedges cast behind blocked tiles when illuminated by beam
      this.beamShadowGfx.clear();
      for (const rk of this.blockedScreens) {
        const dx = rk.x - this.corePos.x;
        const dy = rk.y - this.corePos.y;
        const d = Math.hypot(dx, dy);
        if (d < 18 || d > 24 * TILE) continue;
        const ang = Math.atan2(dy, dx);
        let diff = ang - this.beamAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) > this.beamHalfRad) continue;

        const halfAng = Math.atan2(7, d);
        const a1 = ang - halfAng;
        const a2 = ang + halfAng;
        const far = 25 * TILE;
        const x2 = rk.x - Math.sin(ang) * 7;
        const y2 = rk.y + Math.cos(ang) * 7;
        const x3 = rk.x + Math.sin(ang) * 7;
        const y3 = rk.y - Math.cos(ang) * 7;
        this.beamShadowGfx.fillStyle(this.darknessTint, 0.28);
        this.beamShadowGfx.beginPath();
        this.beamShadowGfx.moveTo(x2, y2);
        this.beamShadowGfx.lineTo(this.corePos.x + Math.cos(a2) * far, this.corePos.y + Math.sin(a2) * far);
        this.beamShadowGfx.lineTo(this.corePos.x + Math.cos(a1) * far, this.corePos.y + Math.sin(a1) * far);
        this.beamShadowGfx.lineTo(x3, y3);
        this.beamShadowGfx.closePath();
        this.beamShadowGfx.fillPath();
      }
    }
  }

  destroy(): void {
    this.stampImg.destroy();
    this.beamEraseGfx.destroy();
    this.maskRt.destroy();
    this.glowLayer.destroy();
    this.beamGfx.destroy();
    this.beamShadowGfx.destroy();
    this.clipBorderGfx.destroy();
    for (const m of this.mistSprites) m.destroy();
    for (const p of this.ashParticles) p.rect.destroy();
    for (const bm of this.beamMotes) bm.rect.destroy();
    this.fogPulseGfx.destroy();
    this.vignetteGfx.destroy();
  }
}
