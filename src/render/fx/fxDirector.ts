import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { Element, Settings, TowerId, Vec2 } from '../../core/types';
import type { EnemyView } from '../battle/enemyView';
import type { FxCommand } from '../battle/eventMapper';
import type { HudView } from '../battle/hudView';
import type { MapView } from '../battle/mapView';
import type { SimLoop } from '../battle/simLoop';
import type { StructureView } from '../battle/structureView';
import type { TowerView } from '../battle/towerView';
import {
  DEPTH,
  GAME_HEIGHT,
  GAME_WIDTH,
  MAP_H,
  MAP_W,
  MAP_X,
  MAP_Y,
  TILE,
  tileCenterToScreen,
  worldToScreen,
} from '../layout';
import { PALETTE_HEX, PALETTE_NUM, paletteNumber } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { FloatingTextPool } from './floatingText';
import type { AtmosphericLighting } from './lighting';
import { ParticlePool } from './particles';
import { triggerScreenShake } from './screenShake';

function elementHex(el: Element): string {
  switch (el) {
    case 'fire':
      return THEME_HEX.fireBright;
    case 'frost':
      return THEME_HEX.frostBright;
    case 'lightning':
      return THEME_HEX.lightningBright;
    case 'physical':
      return THEME_HEX.textPrimary;
    case 'none':
      return THEME_HEX.hexBright;
  }
}

function elementNum(el: Element): number {
  switch (el) {
    case 'fire':
      return THEME_NUM.fireMain;
    case 'frost':
      return THEME_NUM.frostMain;
    case 'lightning':
      return THEME_NUM.lightningMain;
    case 'physical':
      return THEME_NUM.textPrimary;
    case 'none':
      return THEME_NUM.hexMain;
  }
}

const MAX_VECTOR_FX = 128;
const MAX_OVERLAY_FX = 32;
const MAX_GROUND_DECALS = 20;
const DECAL_HOLD_MS = 500;
const DECAL_FADE_MS = 800;
const DECAL_TOTAL_MS = DECAL_HOLD_MS + DECAL_FADE_MS;
const MAX_TRANSIENT_SPRITES = 48;
const HITSTOP_COOLDOWN_MS = 450;
const COMBUST_BURST_WINDOW_MS = 100;
const COMBUST_THROTTLE_THRESHOLD = 5;

type AdditiveVectorFx =
  | {
      kind: 'polyline';
      points: ReadonlyArray<{ x: number; y: number }>;
      width: number;
      color: number;
      alpha: number;
      outerWidth?: number;
      outerColor?: number;
      outerAlpha?: number;
      lifeMs: number;
      maxLifeMs: number;
    }
  | {
      kind: 'cross';
      x: number;
      y: number;
      radius: number;
      endScale: number;
      color: number;
      alpha: number;
      lifeMs: number;
      maxLifeMs: number;
    }
  | {
      kind: 'chainTether';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      lineColor: number;
      nodeColor: number;
      segs: number;
      lifeMs: number;
      maxLifeMs: number;
    };

interface OverlayVectorFx {
  kind: 'sporeCircle';
  x: number;
  y: number;
  radius: number;
  fillColor: number;
  fillAlpha: number;
  strokeColor: number;
  strokeAlpha: number;
  lifeMs: number;
  maxLifeMs: number;
}

interface GroundDecalSlot {
  ellipse: Phaser.GameObjects.Ellipse;
  active: boolean;
  ageMs: number;
  baseAlpha: number;
  spawnSeq: number;
}

export interface FxDirectorDeps {
  scene: Phaser.Scene;
  config: GameConfig;
  getSettings: () => Settings;
  simLoop: SimLoop;
  mapView: MapView;
  towerView: TowerView;
  structureView: StructureView;
  enemyView: EnemyView;
  hudView: HudView;
  lighting?: AtmosphericLighting;
}

export class FxDirector {
  private readonly deps: FxDirectorDeps;
  private readonly texts: FloatingTextPool;
  private readonly particles: ParticlePool;
  private readonly fxLineGfx: Phaser.GameObjects.Graphics;
  private readonly fxOverlayGfx: Phaser.GameObjects.Graphics;
  private readonly lineFx: AdditiveVectorFx[] = [];
  private readonly overlayFx: OverlayVectorFx[] = [];
  private fxLineHasContent = false;
  private fxOverlayHasContent = false;
  private readonly decalPool: GroundDecalSlot[] = [];
  private decalSeq = 1;
  private readonly transientSprites = new Set<Phaser.GameObjects.GameObject>();
  private readonly transientTimers = new Set<Phaser.Time.TimerEvent>();
  private readonly coreRedFrame: Phaser.GameObjects.Graphics;
  private readonly whiteFlash: Phaser.GameObjects.Rectangle;
  private readonly bannerText: Phaser.GameObjects.Text;
  private slowMoTimer: Phaser.Time.TimerEvent | null = null;
  private hitstopTimer: Phaser.Time.TimerEvent | null = null;
  private bossSlowMoActive = false;
  private hitstopActive = false;
  private destroyed = false;
  private lastHitstopMs = -Infinity;
  private readonly thermalLastMs = new Map<number, number>();
  private readonly immuneLastMs = new Map<number, number>();
  private readonly healLastMs = new Map<number, number>();
  private readonly comboTextLastMs = new Map<string, number>();
  private readonly combustRecentMs: number[] = [];

  constructor(deps: FxDirectorDeps) {
    this.deps = deps;
    const { scene } = deps;
    this.texts = new FloatingTextPool(scene);
    this.particles = new ParticlePool(scene);
    this.fxOverlayGfx = scene.add.graphics().setDepth(DEPTH.FX + 3);
    this.fxLineGfx = scene.add
      .graphics()
      .setDepth(DEPTH.FX + 7)
      .setBlendMode(Phaser.BlendModes.ADD);

    this.coreRedFrame = scene.add.graphics().setDepth(DEPTH.FX + 20).setAlpha(0);
    this.coreRedFrame.lineStyle(4, THEME_NUM.hpMain, 1);
    this.coreRedFrame.strokeRect(MAP_X + 2, MAP_Y + 2, MAP_W - 4, MAP_H - 4);

    this.whiteFlash = scene.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, THEME_NUM.emberWhite, 0)
      .setDepth(DEPTH.FX + 25);

    this.bannerText = createPixelText(scene, MAP_X + MAP_W / 2, MAP_Y + 34, '', {
      size: 13,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
      originY: 0.5,
    })
      .setDepth(DEPTH.FX + 22)
      .setVisible(false);
  }

  setHudView(hudView: HudView): void {
    this.deps.hudView = hudView;
  }

  update(deltaMs: number): void {
    this.particles.update(deltaMs);
    this.updateVectorFx(deltaMs);
    this.updateGroundDecals(deltaMs);
  }

  execute(commands: readonly FxCommand[]): void {
    const settings = this.deps.getSettings();
    const { scene } = this.deps;

    for (const cmd of commands) {
      switch (cmd.kind) {
        case 'enemyFlash':
          this.deps.enemyView.flashEnemy(cmd.uid);
          break;

        case 'damageNumber': {
          if (!settings.showDamageNumbers) break;
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          if (cmd.amount > 0) {
            const elemPrefix = settings.colorblindMode
              ? cmd.element === 'fire'
                ? '火'
                : cmd.element === 'frost'
                  ? '冰'
                  : cmd.element === 'lightning'
                    ? '雷'
                    : ''
              : '';
            const reactionSuffix =
              cmd.reactionKind === 'hexCollapse'
                ? ' 坍缩!'
                : cmd.reactionKind === 'overload'
                  ? '★'
                  : cmd.crit
                    ? '!'
                    : '';
            const label = `${elemPrefix}${cmd.amount}${reactionSuffix}`;
            const col =
              cmd.reactionKind === 'hexCollapse'
                ? THEME_HEX.hexBright
                : cmd.reactionKind === 'shockArc'
                  ? THEME_HEX.lightningBright
                  : cmd.reactionKind === 'combust'
                    ? THEME_HEX.fireBright
                    : cmd.reaction || cmd.crit
                      ? THEME_HEX.emberYellow
                      : elementHex(cmd.element);
            this.texts.spawn(
              scr.x,
              scr.y - 6,
              label,
              col,
              cmd.crit ? 1.35 : cmd.reaction ? 1.24 : 1,
            );
            if (cmd.crit) {
              this.spawnCritCross(scr.x, scr.y);
            }
          }
          if (cmd.shieldAbsorbed > 0) {
            this.texts.spawn(scr.x + 5, scr.y - 10, `-${cmd.shieldAbsorbed}`, THEME_HEX.shieldBright, 0.9);
          }
          break;
        }

        case 'thermalShock': {
          // Per-enemy throttle so sustained fire towers don't spam the effect
          const nowMs = scene.time.now;
          const prev = this.thermalLastMs.get(cmd.uid) ?? -Infinity;
          if (nowMs - prev < (cmd.big ? 150 : 420)) break;
          this.thermalLastMs.set(cmd.uid, nowMs);
          if (this.thermalLastMs.size > 64) this.thermalLastMs.clear();
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          // Hero VFX #2: Dual shockwave rings + crystalline frost shards + radial ember sparks + frost-scorch decal
          this.particles.burst(scr.x, scr.y, cmd.big ? 12 : 6, THEME_NUM.frostBright, 22, 62, 420, 22, {
            shape: 'shard',
            gravity: 110,
            drag: 1.2,
            scaleStart: 1.15,
            scaleEnd: 0.35,
            additive: true,
          });
          this.particles.burst(scr.x, scr.y, cmd.big ? 9 : 4, THEME_NUM.emberOrange, 26, 68, 320, 18, {
            shape: 'spark',
            drag: 2.2,
            gravity: 12,
            additive: true,
          });
          this.spawnRing(scr.x, scr.y, THEME_NUM.emberOrange, cmd.big ? 0.95 : 0.65);
          this.spawnRing(scr.x, scr.y, THEME_NUM.frostBright, cmd.big ? 1.45 : 0.95);
          this.spawnGroundDecal(scr.x, scr.y, 'frost', cmd.big ? 11 : 7);
          this.spawnGroundDecal(scr.x, scr.y, 'fire', cmd.big ? 7 : 4);
          this.deps.lighting?.addFlash(scr.x, scr.y, cmd.big ? 44 : 28, 220);
          if (settings.showDamageNumbers) {
            this.texts.spawn(scr.x, scr.y - 16, '热震!', THEME_HEX.frostBright, cmd.big ? 1.3 : 0.95, 'high');
          }
          if (cmd.big) {
            this.triggerBriefHitstop(45);
            triggerScreenShake(scene, settings.screenShake, 140, 0.004);
          }
          break;
        }

        case 'comboReactionFx': {
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          const nowMs = scene.time.now;
          const canShowLabel = (tag: string, minGapMs = 260): boolean => {
            if (!settings.showDamageNumbers) return false;
            const prev = this.comboTextLastMs.get(tag) ?? -Infinity;
            if (nowMs - prev < minGapMs) return false;
            this.comboTextLastMs.set(tag, nowMs);
            return true;
          };

          switch (cmd.reaction) {
            case 'combust': {
              // Throttle heavy rings/decals when 5+ combusts trigger within the same 100ms window
              while (
                this.combustRecentMs.length > 0 &&
                nowMs - this.combustRecentMs[0]! > COMBUST_BURST_WINDOW_MS
              ) {
                this.combustRecentMs.shift();
              }
              this.combustRecentMs.push(nowMs);
              const fullCombustVfx = this.combustRecentMs.length < COMBUST_THROTTLE_THRESHOLD;
              if (fullCombustVfx) {
                const rScale = Math.max(0.85, (cmd.radius ?? 1.4) * 0.72);
                this.spawnRing(scr.x, scr.y, THEME_NUM.fireMain, rScale);
                this.spawnRing(scr.x, scr.y, THEME_NUM.emberYellow, rScale * 0.65);
                this.particles.burst(scr.x, scr.y, 12, THEME_NUM.emberOrange, 24, 72, 340, 18, {
                  shape: 'spark',
                  drag: 2.0,
                  additive: true,
                });
                this.particles.burst(scr.x, scr.y, 5, THEME_NUM.emberYellow, 16, 48, 280, 14, {
                  shape: 'shard',
                  additive: true,
                });
                this.spawnGroundDecal(scr.x, scr.y, 'fire', Math.round((cmd.radius ?? 1.4) * 8));
                this.deps.lighting?.addFlash(scr.x, scr.y, 46, 220);
              } else {
                this.particles.burst(scr.x, scr.y, 4, THEME_NUM.emberOrange, 20, 56, 260, 14, {
                  shape: 'spark',
                  drag: 2.0,
                  additive: true,
                });
              }
              if (canShowLabel('combust', 220)) {
                const chainTxt = (cmd.comboChain ?? 1) >= 2 ? `连环爆燃×${cmd.comboChain}!` : '爆燃!';
                this.texts.spawn(scr.x, scr.y - 16, chainTxt, THEME_HEX.emberYellow, 1.25, 'high');
              }
              break;
            }
            case 'shockArc': {
              if (cmd.fromPos) {
                const src = worldToScreen(cmd.fromPos.x, cmd.fromPos.y);
                const midX = Math.round((src.x + scr.x) / 2 + (((src.y + scr.y) % 7) - 3) * 2);
                const midY = Math.round((src.y + scr.y) / 2 + (((src.x + scr.x) % 5) - 2) * 2);
                this.pushLineFx({
                  kind: 'polyline',
                  points: [src, { x: midX, y: midY }, scr],
                  outerWidth: 3.2,
                  outerColor: THEME_NUM.lightningMain,
                  outerAlpha: 0.45,
                  width: 1.3,
                  color: THEME_NUM.frostBright,
                  alpha: 0.98,
                  lifeMs: 160,
                  maxLifeMs: 160,
                });
              }
              this.particles.burst(scr.x, scr.y, 6, THEME_NUM.lightningBright, 18, 48, 220, 10, {
                shape: 'spark',
                additive: true,
              });
              if (canShowLabel('shockArc', 320)) {
                this.texts.spawn(scr.x, scr.y - 14, '导电!', THEME_HEX.lightningBright, 1.05);
              }
              break;
            }
            case 'hexPlague': {
              const rScale = Math.max(0.9, (cmd.radius ?? 2.0) * 0.55);
              this.spawnRing(scr.x, scr.y, THEME_NUM.hexBright, rScale);
              this.particles.burst(scr.x, scr.y, 9, THEME_NUM.hexBright, 14, 42, 360, 16, {
                shape: 'smoke',
                additive: true,
              });
              if (canShowLabel('hexPlague', 320)) {
                this.texts.spawn(scr.x, scr.y - 15, '咒印传染!', THEME_HEX.hexBright, 1.1);
              }
              break;
            }
            case 'trapChain': {
              if (cmd.fromPos) {
                const src = worldToScreen(cmd.fromPos.x, cmd.fromPos.y);
                this.pushLineFx({
                  kind: 'polyline',
                  points: [src, scr],
                  width: 2,
                  color: THEME_NUM.copperBright,
                  alpha: 0.92,
                  lifeMs: 210,
                  maxLifeMs: 210,
                });
              }
              this.spawnRing(scr.x, scr.y, THEME_NUM.copperBright, 0.95);
              this.particles.burst(scr.x, scr.y, 8, THEME_NUM.emberOrange, 16, 44, 260, 12, {
                shape: 'shard',
                additive: true,
              });
              if (canShowLabel('trapChain', 280)) {
                this.texts.spawn(scr.x, scr.y - 14, '连环陷阱!', THEME_HEX.emberOrange, 1.1);
              }
              break;
            }
            case 'overloadVolley': {
              this.spawnRing(scr.x, scr.y, THEME_NUM.emberYellow, 1.65);
              this.spawnRing(scr.x, scr.y, THEME_NUM.lightningBright, 1.2);
              this.particles.burst(scr.x, scr.y, 16, THEME_NUM.emberYellow, 24, 80, 380, 20, {
                shape: 'spark',
                additive: true,
              });
              this.whiteFlash.setAlpha(0.14);
              scene.tweens.add({ targets: this.whiteFlash, alpha: 0, duration: 110 });
              this.triggerBriefHitstop(42);
              if (canShowLabel('overload', 350)) {
                this.texts.spawn(scr.x, scr.y - 18, '★ 超载爆发!', THEME_HEX.emberYellow, 1.35, 'high');
              }
              break;
            }
            case 'spellPulse': {
              if (cmd.fromPos) {
                const src = worldToScreen(cmd.fromPos.x, cmd.fromPos.y);
                this.pushLineFx({
                  kind: 'polyline',
                  points: [src, scr],
                  width: 1.5,
                  color: THEME_NUM.lightningBright,
                  alpha: 0.72,
                  lifeMs: 240,
                  maxLifeMs: 240,
                });
              }
              this.spawnRing(scr.x, scr.y, THEME_NUM.lightningBright, 0.65);
              break;
            }
            case 'thermalShock':
              this.spawnRing(scr.x, scr.y, THEME_NUM.frostBright, 1.15);
              break;
            case 'hitShieldBreak':
              this.spawnRing(scr.x, scr.y, THEME_NUM.frostBright, 1.15);
              this.particles.burst(scr.x, scr.y, 10, THEME_NUM.frostBright, 18, 56, 300, 14, {
                shape: 'shard',
                additive: true,
              });
              if (canShowLabel('hitShieldBreak', 240)) {
                this.texts.spawn(scr.x, scr.y - 16, '破膜!', THEME_HEX.frostBright, 1.2, 'high');
              }
              break;
            case 'staggerBreak':
              this.spawnRing(scr.x, scr.y, THEME_NUM.emberYellow, 1.55);
              this.spawnRing(scr.x, scr.y, THEME_NUM.emberOrange, 1.1);
              this.particles.burst(scr.x, scr.y, 14, THEME_NUM.emberYellow, 22, 68, 360, 18, {
                shape: 'spark',
                additive: true,
              });
              this.whiteFlash.setAlpha(0.12);
              scene.tweens.add({ targets: this.whiteFlash, alpha: 0, duration: 95 });
              this.triggerBriefHitstop(48);
              if (canShowLabel('staggerBreak', 180)) {
                this.texts.spawn(scr.x, scr.y - 20, '★ 打断破防 +40%!', THEME_HEX.emberYellow, 1.38, 'high');
              }
              break;
            case 'ramCrash':
              this.spawnRing(scr.x, scr.y, THEME_NUM.copperBright, 1.2);
              this.particles.burst(scr.x, scr.y, 9, THEME_NUM.emberOrange, 16, 48, 300, 14, {
                shape: 'shard',
                gravity: 90,
              });
              if (canShowLabel('ramCrash', 260)) {
                this.texts.spawn(scr.x, scr.y - 16, '冲锋摔倒!', THEME_HEX.emberOrange, 1.22, 'high');
              }
              break;
            case 'fogExpose':
              this.spawnRing(scr.x, scr.y, THEME_NUM.emberYellow, 1.0);
              this.particles.burst(scr.x, scr.y, 6, THEME_NUM.emberYellow, 12, 34, 240, 10, {
                shape: 'spark',
                additive: true,
              });
              if (canShowLabel('fogExpose', 380)) {
                this.texts.spawn(scr.x, scr.y - 14, '见光失衡!', THEME_HEX.emberYellow, 1.05, 'high');
              }
              break;
          }
          break;
        }

        case 'enemyImmuneText': {
          if (!settings.showDamageNumbers) break;
          const nowMs = scene.time.now;
          const prev = this.immuneLastMs.get(cmd.uid) ?? -Infinity;
          if (nowMs - prev < 450) break;
          this.immuneLastMs.set(cmd.uid, nowMs);
          if (this.immuneLastMs.size > 64) this.immuneLastMs.clear();
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          this.texts.spawn(scr.x, scr.y - 12, '免疫', THEME_HEX.textSecondary, 0.9);
          break;
        }

        case 'enemyHealText': {
          if (!settings.showDamageNumbers || cmd.amount <= 0) break;
          const nowMs = scene.time.now;
          const prev = this.healLastMs.get(cmd.uid) ?? -Infinity;
          if (nowMs - prev < 450) break;
          this.healLastMs.set(cmd.uid, nowMs);
          if (this.healLastMs.size > 64) this.healLastMs.clear();
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          this.texts.spawn(scr.x, scr.y - 10, `+${cmd.amount}`, PALETTE_HEX.lime, 0.85);
          break;
        }

        case 'enemyDeathBurst': {
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          const def = this.deps.config.enemies.get(cmd.defId);
          const tint = def ? paletteNumber(def.color) : THEME_NUM.emberOrange;
          this.particles.burst(scr.x, scr.y, 7, tint, 16, 52, 420, 22, { shape: 'shard', gravity: 85 });
          this.particles.burst(scr.x, scr.y, 5, THEME_NUM.emberOrange, 10, 34, 480, 28, { shape: 'spark', additive: true });
          const corePos = this.deps.lighting?.getCoreScreenPos();
          if (def?.role === 'elite' || def?.role === 'boss') {
            this.triggerBriefHitstop(50);
            if (corePos) {
              this.particles.flyTo(scr.x, scr.y, corePos.x, corePos.y, def.role === 'boss' ? 8 : 5, THEME_NUM.emberYellow, 580);
            }
          } else if (corePos && cmd.supplies >= 4) {
            this.particles.flyTo(scr.x, scr.y, corePos.x, corePos.y, 2, THEME_NUM.emberYellow, 460);
          }
          if (cmd.supplies > 0) {
            this.texts.spawn(scr.x, scr.y - 4, `+${cmd.supplies}`, THEME_HEX.emberYellow);
          }
          break;
        }

        case 'projectile': {
          const tDef = this.deps.config.towers.get(cmd.towerDefId);
          const elCol = tDef ? elementNum(tDef.element) : THEME_NUM.emberYellow;
          this.deps.towerView.playFireRecoil(cmd.from, cmd.targets[0], elCol);
          const muzzle = worldToScreen(cmd.from.x, cmd.from.y);
          this.particles.burst(muzzle.x, muzzle.y - 2, 3, elCol, 14, 30, 150, 4, {
            shape: 'spark',
            additive: true,
          });
          this.spawnTowerVisual(cmd.towerDefId, cmd.from, cmd.targets);
          break;
        }

        case 'towerBuildFx': {
          this.deps.towerView.playBuildPop(cmd.uid);
          const scr = tileCenterToScreen(cmd.tile.col, cmd.tile.row);
          this.particles.burst(scr.x, scr.y, 4, PALETTE_NUM.silver, 10, 26, 260);
          break;
        }

        case 'towerUpgradeFx': {
          this.deps.towerView.playUpgradeFlash(cmd.uid);
          const pos = this.deps.towerView.getScreenPos(cmd.uid);
          if (pos) {
            this.particles.burst(pos.x, pos.y, 8, PALETTE_NUM.yellow, 10, 28, 380, 24);
          }
          break;
        }

        case 'structurePlaceFx': {
          const scr = tileCenterToScreen(cmd.tile.col, cmd.tile.row);
          this.particles.burst(scr.x, scr.y + 4, 3, PALETTE_NUM.silver, 8, 20, 220);
          break;
        }

        case 'structureTriggerFx': {
          const pos = this.deps.structureView.getScreenPos(cmd.uid);
          const tx = pos ? pos.x : MAP_X + MAP_W / 2;
          const ty = pos ? pos.y : MAP_Y + 96;
          this.particles.burst(tx, ty, 6, PALETTE_NUM.purple, 10, 28, 220, 6, {
            shape: 'spark',
            additive: true,
          });
          break;
        }

        case 'structureDamageFx':
          this.deps.structureView.shakeBarricade(cmd.uid);
          break;

        case 'structureDestroyFx': {
          const pos = this.deps.structureView.getScreenPos(cmd.uid);
          if (pos) {
            this.particles.burst(pos.x, pos.y, 10, PALETTE_NUM.slate);
          }
          break;
        }

        case 'enemyAbilityFx': {
          const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
          switch (cmd.ability) {
            case 'blink':
              this.spawnRing(scr.x, scr.y, PALETTE_NUM.purple, 1.0);
              this.particles.burst(scr.x, scr.y, 5, THEME_NUM.hexBright, 12, 32, 240, 14);
              break;
            case 'healAura': {
              const scale = Math.max(0.9, (cmd.radius ?? 2) * 0.65);
              this.spawnRing(scr.x, scr.y, PALETTE_NUM.lime, scale);
              this.particles.burst(scr.x, scr.y, 6, PALETTE_NUM.lime, 8, 26, 320, 18);
              break;
            }
            case 'regen':
              this.particles.burst(scr.x, scr.y, 3, PALETTE_NUM.lime, 6, 16, 260, 12);
              break;
            case 'shieldAura':
            case 'backlineAnchor': {
              const scale = Math.max(0.9, (cmd.radius ?? 2) * 0.65);
              this.spawnRing(scr.x, scr.y, THEME_NUM.shieldBright, scale);
              this.particles.burst(scr.x, scr.y, 5, THEME_NUM.shieldMain, 8, 22, 260, 10);
              break;
            }
            case 'burrow':
              this.particles.burst(scr.x, scr.y + 4, 8, THEME_NUM.copperMid, 10, 34, 340, 22);
              this.particles.burst(scr.x, scr.y + 4, 4, THEME_NUM.parchmentEdge, 8, 24, 280, 16);
              break;
            case 'phaseImmune': {
              const col = elementNum(cmd.element ?? 'none');
              this.spawnRing(scr.x, scr.y, col, 1.35);
              this.particles.burst(scr.x, scr.y, 8, col, 12, 34, 340, 18);
              break;
            }
            case 'summon':
            case 'splitAtHp':
            case 'onDeathSpawn': {
              this.spawnRing(scr.x, scr.y, THEME_NUM.hexBright, 1.2);
              this.particles.burst(scr.x, scr.y, 8, THEME_NUM.hexMain, 12, 36, 340, 16);
              this.pushLineFx({
                kind: 'polyline',
                points: [
                  { x: scr.x, y: scr.y - 10 },
                  { x: scr.x + 3, y: scr.y - 2 },
                  { x: scr.x - 3, y: scr.y + 3 },
                  { x: scr.x, y: scr.y + 10 },
                ],
                width: 2,
                color: THEME_NUM.hexBright,
                alpha: 0.95,
                lifeMs: 280,
                maxLifeMs: 280,
              });
              break;
            }
            case 'enrage':
              this.spawnRing(scr.x, scr.y, THEME_NUM.hpMain, 1.3);
              this.particles.burst(scr.x, scr.y, 10, THEME_NUM.hpMain, 14, 42, 360, 22);
              this.particles.burst(scr.x, scr.y, 5, THEME_NUM.emberOrange, 10, 30, 300, 18);
              break;
            case 'sporeCloud': {
              const rPx = Math.max(12, Math.round((cmd.radius ?? 1.8) * TILE));
              this.pushOverlayFx({
                kind: 'sporeCircle',
                x: scr.x,
                y: scr.y,
                radius: rPx,
                fillColor: THEME_NUM.sporeGreen,
                fillAlpha: 0.24,
                strokeColor: THEME_NUM.sporeLime,
                strokeAlpha: 0.78,
                lifeMs: 700,
                maxLifeMs: 700,
              });
              this.particles.burst(scr.x, scr.y, 10, THEME_NUM.sporeLime, 8, rPx * 1.0, 560, 14, {
                shape: 'smoke',
                additive: false,
              });
              break;
            }
            case 'disableTowers': {
              const targets = cmd.targetPositions ?? [];
              for (const tPos of targets) {
                const dst = worldToScreen(tPos.x, tPos.y);
                this.pushLineFx({
                  kind: 'chainTether',
                  x1: scr.x,
                  y1: scr.y,
                  x2: dst.x,
                  y2: dst.y,
                  lineColor: THEME_NUM.debuffLock,
                  nodeColor: THEME_NUM.debuffLockBright,
                  segs: 5,
                  lifeMs: 300,
                  maxLifeMs: 300,
                });
                this.particles.burst(dst.x, dst.y, 6, THEME_NUM.debuffLock, 12, 32, 300, 12, {
                  shape: 'spark',
                });
              }
              break;
            }
            case 'flying':
            case 'bossPhases':
            case 'hitShield':
            case 'fogStalker':
            case 'chargeRam':
              break;
          }
          break;
        }

        case 'bossPhaseSlowMo': {
          this.bossSlowMoActive = true;
          this.syncFxScale();
          if (this.slowMoTimer) this.slowMoTimer.remove(false);
          this.slowMoTimer = scene.time.delayedCall(400, () => {
            this.slowMoTimer = null;
            this.bossSlowMoActive = false;
            this.syncFxScale();
          });
          break;
        }

        case 'coreHitFx': {
          this.deps.mapView.flashCoreDamage();
          this.coreRedFrame.setAlpha(0.5);
          scene.tweens.add({
            targets: this.coreRedFrame,
            alpha: 0,
            duration: 300,
          });
          break;
        }

        case 'banner': {
          const col =
            cmd.color === 'red'
              ? THEME_HEX.hpBright
              : cmd.color === 'cyan'
                ? THEME_HEX.frostBright
                : THEME_HEX.emberYellow;
          this.bannerText.setText(cmd.text).setColor(col).setAlpha(1).setVisible(true);
          scene.tweens.killTweensOf(this.bannerText);
          scene.tweens.add({
            targets: this.bannerText,
            alpha: 0,
            delay: 900,
            duration: 350,
            onComplete: () => {
              if (this.bannerText.scene) this.bannerText.setVisible(false);
            },
          });
          break;
        }

        case 'spellCastFx': {
          if (cmd.pos) {
            const scr = worldToScreen(cmd.pos.x, cmd.pos.y);
            this.spawnRing(scr.x, scr.y, elementNum(cmd.element), Math.max(1, cmd.radius));
            this.particles.burst(scr.x, scr.y, 8, elementNum(cmd.element));
            this.spawnGroundDecal(scr.x, scr.y, cmd.element, Math.round(cmd.radius * 10));
            this.deps.lighting?.addFlash(scr.x, scr.y, Math.max(40, cmd.radius * 28), 320);
          }
          break;
        }

        case 'relicFlash':
          this.deps.hudView.flashRelic(cmd.sourceId);
          break;

        case 'phoenixReviveFx': {
          this.whiteFlash.setAlpha(0.85);
          scene.tweens.add({
            targets: this.whiteFlash,
            alpha: 0,
            duration: 240,
          });
          this.particles.burst(MAP_X + MAP_W / 2, MAP_Y + 96, 30, PALETTE_NUM.yellow, 20, 75, 500);
          break;
        }

        case 'shake':
          triggerScreenShake(scene, settings.screenShake, cmd.durationMs, cmd.intensity);
          break;
      }
    }
  }

  private pushLineFx(item: AdditiveVectorFx): void {
    if (this.lineFx.length >= MAX_VECTOR_FX) {
      this.lineFx.shift();
    }
    this.lineFx.push(item);
  }

  private pushOverlayFx(item: OverlayVectorFx): void {
    if (this.overlayFx.length >= MAX_OVERLAY_FX) {
      this.overlayFx.shift();
    }
    this.overlayFx.push(item);
  }

  private updateVectorFx(deltaMs: number): void {
    if (this.lineFx.length > 0) {
      this.fxLineGfx.clear();
      this.fxLineHasContent = true;
      let write = 0;
      for (let i = 0; i < this.lineFx.length; i++) {
        const item = this.lineFx[i]!;
        const fade = Math.max(0, Math.min(1, item.lifeMs / item.maxLifeMs));
        if (item.kind === 'polyline') {
          const pts = item.points;
          if (pts.length >= 2) {
            if (
              item.outerWidth !== undefined &&
              item.outerColor !== undefined &&
              item.outerAlpha !== undefined
            ) {
              this.fxLineGfx.lineStyle(item.outerWidth, item.outerColor, item.outerAlpha * fade);
              this.fxLineGfx.beginPath();
              this.fxLineGfx.moveTo(pts[0]!.x, pts[0]!.y);
              for (let p = 1; p < pts.length; p++) {
                this.fxLineGfx.lineTo(pts[p]!.x, pts[p]!.y);
              }
              this.fxLineGfx.strokePath();
            }
            this.fxLineGfx.lineStyle(item.width, item.color, item.alpha * fade);
            this.fxLineGfx.beginPath();
            this.fxLineGfx.moveTo(pts[0]!.x, pts[0]!.y);
            for (let p = 1; p < pts.length; p++) {
              this.fxLineGfx.lineTo(pts[p]!.x, pts[p]!.y);
            }
            this.fxLineGfx.strokePath();
          }
        } else if (item.kind === 'cross') {
          const progress = 1 - fade;
          const r = item.radius * (1 + (item.endScale - 1) * progress);
          this.fxLineGfx.lineStyle(1, item.color, item.alpha * fade);
          this.fxLineGfx.beginPath();
          this.fxLineGfx.moveTo(item.x - r, item.y);
          this.fxLineGfx.lineTo(item.x + r, item.y);
          this.fxLineGfx.moveTo(item.x, item.y - r);
          this.fxLineGfx.lineTo(item.x, item.y + r);
          this.fxLineGfx.strokePath();
        } else {
          this.fxLineGfx.lineStyle(2, item.lineColor, 0.92 * fade);
          this.fxLineGfx.lineBetween(item.x1, item.y1, item.x2, item.y2);
          this.fxLineGfx.fillStyle(item.nodeColor, 0.95 * fade);
          for (let s = 1; s < item.segs; s++) {
            const lx = Math.round(item.x1 + ((item.x2 - item.x1) * s) / item.segs);
            const ly = Math.round(item.y1 + ((item.y2 - item.y1) * s) / item.segs);
            this.fxLineGfx.fillRect(lx - 1, ly - 1, 3, 3);
          }
        }

        item.lifeMs -= deltaMs;
        if (item.lifeMs > 0) {
          this.lineFx[write++] = item;
        }
      }
      this.lineFx.length = write;
    } else if (this.fxLineHasContent) {
      this.fxLineGfx.clear();
      this.fxLineHasContent = false;
    }

    if (this.overlayFx.length > 0) {
      this.fxOverlayGfx.clear();
      this.fxOverlayHasContent = true;
      let write = 0;
      for (let i = 0; i < this.overlayFx.length; i++) {
        const item = this.overlayFx[i]!;
        const fade = Math.max(0, Math.min(1, item.lifeMs / item.maxLifeMs));
        this.fxOverlayGfx.fillStyle(item.fillColor, item.fillAlpha * fade);
        this.fxOverlayGfx.fillCircle(item.x, item.y, item.radius);
        this.fxOverlayGfx.lineStyle(1, item.strokeColor, item.strokeAlpha * fade);
        this.fxOverlayGfx.strokeCircle(item.x, item.y, item.radius);

        item.lifeMs -= deltaMs;
        if (item.lifeMs > 0) {
          this.overlayFx[write++] = item;
        }
      }
      this.overlayFx.length = write;
    } else if (this.fxOverlayHasContent) {
      this.fxOverlayGfx.clear();
      this.fxOverlayHasContent = false;
    }
  }

  private updateGroundDecals(deltaMs: number): void {
    for (let i = 0; i < this.decalPool.length; i++) {
      const slot = this.decalPool[i]!;
      if (!slot.active) continue;
      slot.ageMs += deltaMs;
      if (slot.ageMs >= DECAL_TOTAL_MS) {
        slot.active = false;
        slot.ellipse.setVisible(false);
      } else if (slot.ageMs > DECAL_HOLD_MS) {
        const progress = (slot.ageMs - DECAL_HOLD_MS) / DECAL_FADE_MS;
        slot.ellipse.setAlpha(slot.baseAlpha * Math.max(0, 1 - progress));
      }
    }
  }

  private disposeTransient(obj: Phaser.GameObjects.GameObject): void {
    this.transientSprites.delete(obj);
    if (obj.scene) obj.destroy();
  }

  private spawnRing(x: number, y: number, tint: number, scale = 1): void {
    if (this.transientSprites.size >= MAX_TRANSIENT_SPRITES) return;
    const { scene } = this.deps;
    const spr = scene.add
      .sprite(Math.round(x), Math.round(y), 'fx_ring', 0)
      .setTint(tint)
      .setScale(scale)
      .setDepth(DEPTH.FX + 4);
    this.transientSprites.add(spr);
    if (scene.anims.exists('fx_ring_play')) {
      spr.play('fx_ring_play');
      spr.once('animationcomplete', () => this.disposeTransient(spr));
    } else {
      const timer = scene.time.delayedCall(200, () => {
        this.transientTimers.delete(timer);
        this.disposeTransient(spr);
      });
      this.transientTimers.add(timer);
    }
  }

  private spawnBurst(x: number, y: number): void {
    if (this.transientSprites.size >= MAX_TRANSIENT_SPRITES) return;
    const { scene } = this.deps;
    const spr = scene.add
      .sprite(Math.round(x), Math.round(y), 'fx_burst', 0)
      .setDepth(DEPTH.FX + 6);
    this.transientSprites.add(spr);
    if (scene.anims.exists('fx_burst_play')) {
      spr.play('fx_burst_play');
      spr.once('animationcomplete', () => this.disposeTransient(spr));
    } else {
      const timer = scene.time.delayedCall(220, () => {
        this.transientTimers.delete(timer);
        this.disposeTransient(spr);
      });
      this.transientTimers.add(timer);
    }
  }

  private syncFxScale(): void {
    if (this.hitstopActive) {
      this.deps.simLoop.fxScale = 0.08;
    } else if (this.bossSlowMoActive) {
      this.deps.simLoop.fxScale = 0.3;
    } else {
      this.deps.simLoop.fxScale = 1;
    }
  }

  private triggerBriefHitstop(durationMs: number): void {
    if (this.hitstopTimer) return;
    const nowMs = this.deps.scene.time.now;
    if (nowMs - this.lastHitstopMs < HITSTOP_COOLDOWN_MS) return;
    this.lastHitstopMs = nowMs;
    this.hitstopActive = true;
    this.syncFxScale();
    this.hitstopTimer = this.deps.scene.time.delayedCall(durationMs, () => {
      this.hitstopTimer = null;
      this.hitstopActive = false;
      this.syncFxScale();
    });
  }

  private spawnCritCross(x: number, y: number): void {
    this.pushLineFx({
      kind: 'cross',
      x,
      y,
      radius: 6,
      endScale: 1.4,
      color: THEME_NUM.emberWhite,
      alpha: 0.95,
      lifeMs: 140,
      maxLifeMs: 140,
    });
  }

  private spawnGroundDecal(x: number, y: number, el: Element, radius: number): void {
    if (el === 'physical') return;
    const { scene } = this.deps;
    const col =
      el === 'fire'
        ? THEME_NUM.emberDarkRed
        : el === 'frost'
          ? THEME_NUM.frostBright
          : el === 'lightning'
            ? THEME_NUM.lightningDark
            : THEME_NUM.hexDark;
    const baseAlpha = el === 'frost' ? 0.32 : 0.45;

    let slot = this.decalPool.find((d) => !d.active);
    if (!slot) {
      if (this.decalPool.length < MAX_GROUND_DECALS) {
        const ellipse = scene.add
          .ellipse(-100, -100, 20, 20, col, 1)
          .setDepth(DEPTH.PATH_DECOR + 1)
          .setVisible(false);
        slot = { ellipse, active: false, ageMs: 0, baseAlpha, spawnSeq: 0 };
        this.decalPool.push(slot);
      } else {
        // Recycle oldest active decal when pool cap (20) is reached
        let oldest = this.decalPool[0]!;
        for (let i = 1; i < this.decalPool.length; i++) {
          if (this.decalPool[i]!.spawnSeq < oldest.spawnSeq) {
            oldest = this.decalPool[i]!;
          }
        }
        slot = oldest;
      }
    }

    slot.active = true;
    slot.ageMs = 0;
    slot.baseAlpha = baseAlpha;
    slot.spawnSeq = this.decalSeq++;
    slot.ellipse
      .setPosition(Math.round(x), Math.round(y + 3))
      .setScale((radius * 1.6) / 20, (radius * 0.9) / 20)
      .setFillStyle(col, 1)
      .setAlpha(baseAlpha)
      .setVisible(true);
  }

  private spawnTowerVisual(defId: TowerId, from: Vec2, targets: Vec2[]): void {
    const { scene } = this.deps;
    const src = worldToScreen(from.x, from.y);

    if (defId === 'frost_totem' || defId === 'hex_obelisk' || defId === 'dusk_censer') {
      const col =
        defId === 'frost_totem'
          ? THEME_NUM.frostMain
          : defId === 'dusk_censer'
            ? THEME_NUM.hexBright
            : THEME_NUM.hexMain;
      this.spawnRing(src.x, src.y, col, defId === 'dusk_censer' ? 1.65 : 1.5);
      if (defId === 'frost_totem') {
        this.spawnGroundDecal(src.x, src.y, 'frost', 10);
        this.particles.burst(src.x, src.y, 6, THEME_NUM.frostBright, 16, 38, 280, 10, { shape: 'shard' });
      } else if (defId === 'dusk_censer') {
        this.particles.burst(src.x, src.y, 7, THEME_NUM.hexBright, 12, 34, 420, 14, { shape: 'smoke', additive: false });
      }
      return;
    }

    if (targets.length === 0) return;

    if (defId === 'flame_brazier' || defId === 'prism_relay') {
      const dst = worldToScreen(targets[0]!.x, targets[0]!.y);
      if (defId === 'prism_relay') {
        this.pushLineFx({
          kind: 'polyline',
          points: [src, dst],
          outerWidth: 3,
          outerColor: THEME_NUM.emberOrange,
          outerAlpha: 0.45,
          width: 1,
          color: THEME_NUM.emberWhite,
          alpha: 0.95,
          lifeMs: 100,
          maxLifeMs: 100,
        });
      }
      this.particles.burst(dst.x, dst.y, 6, THEME_NUM.fireMain, 14, 38, 260, 20, { shape: 'spark' });
      this.spawnGroundDecal(dst.x, dst.y, 'fire', 6);
      this.deps.lighting?.addFlash(dst.x, dst.y, defId === 'prism_relay' ? 38 : 30, 180);
      return;
    }

    // Hero VFX #3: Dual-layer lightning chain (outer glow halo + jagged hot core + impact sparks)
    if (
      defId === 'tesla_coil' ||
      defId === 'storm_spire' ||
      defId === 'arc_pylon' ||
      defId === 'spirit_lantern'
    ) {
      const outerCol = defId === 'spirit_lantern' ? THEME_NUM.hexMain : THEME_NUM.lightningMain;
      const coreCol = defId === 'spirit_lantern' ? THEME_NUM.hexBright : THEME_NUM.frostBright;
      let prev = src;
      for (const t of targets) {
        const dst = worldToScreen(t.x, t.y);
        const jitterA = (((prev.y + dst.y) % 7) - 3) * 1.4;
        const jitterB = (((prev.x + dst.x) % 5) - 2) * 1.4;
        const p1x = Math.round(prev.x + (dst.x - prev.x) * 0.35 + jitterA);
        const p1y = Math.round(prev.y + (dst.y - prev.y) * 0.35 - 2);
        const p2x = Math.round(prev.x + (dst.x - prev.x) * 0.7 - jitterB);
        const p2y = Math.round(prev.y + (dst.y - prev.y) * 0.7 + 2);

        this.pushLineFx({
          kind: 'polyline',
          points: [prev, { x: p1x, y: p1y }, { x: p2x, y: p2y }, dst],
          outerWidth: 3.5,
          outerColor: outerCol,
          outerAlpha: 0.42,
          width: 1.3,
          color: coreCol,
          alpha: 0.98,
          lifeMs: 115,
          maxLifeMs: 115,
        });

        this.particles.burst(dst.x, dst.y, 4, coreCol, 18, 46, 170, 6, { shape: 'spark', additive: true });
        prev = dst;
      }
      if (defId !== 'spirit_lantern') {
        this.whiteFlash.setAlpha(0.045);
        scene.tweens.add({ targets: this.whiteFlash, alpha: 0, duration: 55 });
      }
      return;
    }

    // Hero VFX #3b: Parabolic arcing mortar & cannon shells with ember smoke trail
    if (defId === 'cannon_tower' || defId === 'forge_cannon' || defId === 'beacon_mortar') {
      const isFlare = defId === 'beacon_mortar';
      const dst = worldToScreen(targets[0]!.x, targets[0]!.y);
      const proj = scene.add.image(src.x, src.y, 'fx_ball', 0).setDepth(DEPTH.PROJECTILE);
      if (isFlare) proj.setTint(THEME_NUM.emberYellow).setScale(1.15);
      this.transientSprites.add(proj);
      const arcH = isFlare ? 26 : 16;
      const state = { t: 0 };
      let trailTick = 0;
      scene.tweens.add({
        targets: state,
        t: 1,
        duration: isFlare ? 220 : 175,
        ease: 'Linear',
        onUpdate: () => {
          if (this.destroyed || !proj.scene) return;
          const u = state.t;
          const px = src.x + (dst.x - src.x) * u;
          const py = src.y + (dst.y - src.y) * u - Math.sin(u * Math.PI) * arcH;
          proj.setPosition(px, py);
          trailTick += 1;
          if (trailTick % 2 === 0) {
            this.particles.burst(px, py, 1, isFlare ? THEME_NUM.emberYellow : THEME_NUM.textSecondary, 2, 8, 170, 4, {
              shape: 'smoke',
              additive: isFlare,
              scaleStart: 0.45,
              scaleEnd: 1.0,
            });
          }
        },
        onComplete: () => {
          this.disposeTransient(proj);
          if (!this.destroyed && scene.sys.isActive()) {
            this.spawnBurst(dst.x, dst.y);
            this.particles.burst(dst.x, dst.y, isFlare ? 10 : 7, isFlare ? THEME_NUM.emberYellow : THEME_NUM.emberOrange, 18, 56, 300, 14, {
              shape: 'spark',
              additive: true,
            });
            this.particles.burst(dst.x, dst.y, 4, THEME_NUM.textSecondary, 8, 22, 380, 10, {
              shape: 'smoke',
              additive: false,
            });
            if (isFlare) {
              this.spawnRing(dst.x, dst.y, THEME_NUM.emberYellow, 1.5);
            }
            this.spawnGroundDecal(dst.x, dst.y, 'fire', isFlare ? 10 : 8);
            this.deps.lighting?.addFlash(dst.x, dst.y, isFlare ? 56 : 36, isFlare ? 320 : 200);
          }
        },
      });
      return;
    }

    // arrow_tower / repeater_tower / ballista_tower / bastion_turret — fast tracer bolt + impact sparks
    const dst = worldToScreen(targets[0]!.x, targets[0]!.y);
    const proj = scene.add.image(src.x, src.y, 'fx_arrow', 0).setDepth(DEPTH.PROJECTILE);
    if (defId === 'bastion_turret') proj.setTint(THEME_NUM.emberYellow).setScale(1.1);
    proj.setRotation(Math.atan2(dst.y - src.y, dst.x - src.x));
    this.transientSprites.add(proj);
    this.pushLineFx({
      kind: 'polyline',
      points: [src, { x: Math.round((src.x + dst.x) / 2), y: Math.round((src.y + dst.y) / 2) }],
      width: defId === 'bastion_turret' ? 1.5 : 1,
      color: defId === 'bastion_turret' ? THEME_NUM.emberYellow : THEME_NUM.shieldMain,
      alpha: 0.52,
      lifeMs: 110,
      maxLifeMs: 110,
    });
    scene.tweens.add({
      targets: proj,
      x: dst.x,
      y: dst.y,
      duration: Math.max(55, Math.min(115, Math.round(TILE * 5.5))),
      onComplete: () => {
        this.disposeTransient(proj);
        if (!this.destroyed && scene.sys.isActive()) {
          this.particles.burst(dst.x, dst.y, 4, defId === 'bastion_turret' ? THEME_NUM.emberYellow : THEME_NUM.shieldMain, 14, 30, 160, 4, {
            shape: 'spark',
            additive: true,
          });
        }
      },
    });
  }

  destroy(): void {
    this.destroyed = true;
    if (this.slowMoTimer) this.slowMoTimer.remove(false);
    if (this.hitstopTimer) this.hitstopTimer.remove(false);
    for (const t of this.transientTimers) t.remove(false);
    this.transientTimers.clear();
    for (const obj of this.transientSprites) {
      if (obj.scene) {
        this.deps.scene.tweens.killTweensOf(obj);
        obj.destroy();
      }
    }
    this.transientSprites.clear();
    for (const slot of this.decalPool) {
      slot.ellipse.destroy();
    }
    this.decalPool.length = 0;
    this.lineFx.length = 0;
    this.overlayFx.length = 0;
    this.combustRecentMs.length = 0;
    this.bossSlowMoActive = false;
    this.hitstopActive = false;
    this.deps.simLoop.fxScale = 1;
    this.texts.destroy();
    this.particles.destroy();
    this.fxLineGfx.destroy();
    this.fxOverlayGfx.destroy();
    this.coreRedFrame.destroy();
    this.whiteFlash.destroy();
    this.bannerText.destroy();
  }
}
