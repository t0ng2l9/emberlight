import Phaser from 'phaser';
import { type GameConfig, resolveCard } from '../../core/config/loadConfig';
import type { CardInstance, CardType, TowerDef } from '../../core/types';
import { getAppContext } from '../appContext';
import { isTouchPointer } from '../input/inputMode';
import { DEPTH, UI_CARD_H, UI_CARD_W } from '../layout';
import { PALETTE_HEX } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { getUiPointerPos } from '../uiCamera';
import type { Tooltip } from './Tooltip';

const CARD_TYPE_ACCENT: Readonly<Record<CardType, number>> = {
  tower: THEME_NUM.energyMain,
  spell: THEME_NUM.emberOrange,
  boost: THEME_NUM.copperHighlight,
  trap: THEME_NUM.frostMain,
  barricade: THEME_NUM.copperMid,
  curse: THEME_NUM.hexMain,
};

export function getTowerTraitTag(tDef: TowerDef): string {
  if (tDef.attack === 'aura') return '光环';
  if (tDef.attack === 'chain') return '连锁';
  if (tDef.attack === 'pierce') return '穿透';
  if (tDef.attack === 'splash') return tDef.hitsAir ? '溅射' : '溅射·仅对地';
  if (tDef.attack === 'pulse') {
    if (tDef.onHit.some((s) => s.type === 'chill')) return '减速';
    if (tDef.onHit.some((s) => s.type === 'hex')) return '咒印';
    return '脉冲';
  }
  if (tDef.onHit.some((s) => s.type === 'burn')) return '灼烧';
  if (tDef.cooldownTicks <= 11) return '速射';
  if ((tDef.lightRadius ?? 0) > 0) return '照明';
  return tDef.hitsAir ? '单体' : '仅对地';
}

export function buildCardSummary(
  def: ReturnType<typeof resolveCard>,
  config: GameConfig,
): string {
  if (def.type === 'tower') {
    const buildEff = def.effects.find((e) => e.kind === 'buildTower');
    if (buildEff && buildEff.kind === 'buildTower') {
      const tDef = config.towers.get(buildEff.towerId);
      if (tDef) {
        const tag = getTowerTraitTag(tDef);
        if (tDef.attack === 'aura') {
          return (tDef.lightRadius ?? 0) > 0 ? '光环增伤\n照明' : '光环增伤';
        }
        const rate = (20 / Math.max(1, tDef.cooldownTicks)).toFixed(1);
        return `攻${tDef.damage} ${rate}/s\n${tag}`;
      }
    }
  }
  const clean = def.description.replace(/[。！]/g, '');
  return clean.length > 15 ? `${clean.slice(0, 14)}…` : clean;
}

function buildTowerTooltipStats(
  def: ReturnType<typeof resolveCard>,
  config: GameConfig,
): string | null {
  if (def.type !== 'tower') return null;
  const buildEff = def.effects.find((e) => e.kind === 'buildTower');
  if (!buildEff || buildEff.kind !== 'buildTower') return null;
  const tDef = config.towers.get(buildEff.towerId);
  if (!tDef) return null;
  if (tDef.attack === 'aura') {
    const rad = tDef.aura?.radius ?? tDef.range;
    return `【光环塔 · 范围 ${rad.toFixed(1)} 格】`;
  }
  const rate = (20 / Math.max(1, tDef.cooldownTicks)).toFixed(1);
  const airTag = tDef.hitsAir ? '可对空' : '仅对地';
  return `【攻 ${tDef.damage} · 攻速 ${rate}/s · 范围 ${tDef.range.toFixed(1)} 格 · ${airTag}】`;
}

const KEYWORD_GLOSSARY: ReadonlyArray<[string, string]> = [
  ['冰冻', '冰冻：减速敌人，受火伤触发2.0×热震破50%盾甲并溅射'],
  ['燃烧', '燃烧：每秒火伤，叠满5层自动范围爆燃并扩散'],
  ['感电', '感电：全伤害+25%，法术/雷击触发50%导电弹跳'],
  ['咒印', '咒印：叠层增伤+破暗雾显形，≥8层坍缩6%真伤，死后传染'],
  ['定身', '定身：暂时无法移动，克制疾行与破障冲锋'],
  ['充能', '充能：每层法术+4%，满格超载下张法术×2并触发3塔齐射'],
  ['消耗', '消耗：本场战斗打出后移除'],
];

export function buildCardTooltipText(description: string, exhaust: boolean): string {
  const extra: string[] = [];
  const combined = exhaust ? `${description}（消耗）` : description;
  for (const [kw, hint] of KEYWORD_GLOSSARY) {
    if (combined.includes(kw)) {
      extra.push(hint);
    }
  }
  return extra.length > 0 ? `${combined}\n${extra.join('\n')}` : combined;
}

export interface CardViewOptions {
  id?: string;
  config: GameConfig;
  card: CardInstance;
  effectiveEnergy?: number;
  effectiveSupplies?: number;
  notEnoughEnergy?: boolean;
  notEnoughSupplies?: boolean;
  selected?: boolean;
  disabled?: boolean;
  hoverLiftY?: number;
  tooltip?: Tooltip;
  tapOnUp?: boolean;
  isTapAllowed?: (ptr: Phaser.Input.Pointer) => boolean;
  onClick?: () => void;
  onCycle?: () => void;
}

export class CardView extends Phaser.GameObjects.Container {
  readonly cardInstance: CardInstance;
  private readonly borderGfx: Phaser.GameObjects.Graphics;
  private readonly costGfx: Phaser.GameObjects.Graphics;
  private readonly energyTxt: Phaser.GameObjects.Text | null = null;
  private readonly supTxt: Phaser.GameObjects.Text | null = null;
  private readonly baseEnergyCost: number;
  private readonly unplayable: boolean;
  private readonly buttonId: string | undefined;
  private readonly tooltipRef: Tooltip | undefined;
  private baseY: number;
  private readonly hoverLiftY: number;
  private baseDepth = 0;
  private registered = false;
  private isSelected: boolean;
  private isDisabled: boolean;
  private isHovered = false;
  private lastCostSig = '';

  constructor(scene: Phaser.Scene, x: number, y: number, opts: CardViewOptions) {
    super(scene, Math.round(x), Math.round(y));
    this.baseY = Math.round(y);
    this.hoverLiftY = opts.hoverLiftY ?? 10;
    this.cardInstance = opts.card;
    this.buttonId = opts.id;
    this.tooltipRef = opts.tooltip;
    this.isSelected = Boolean(opts.selected);
    this.isDisabled = Boolean(opts.disabled);

    const def = resolveCard(opts.config, opts.card);
    this.baseEnergyCost = def.cost;
    this.unplayable = Boolean(def.unplayable);
    const accent = CARD_TYPE_ACCENT[def.type];
    const chassis = scene.add.graphics();
    // 96x124 crisp pixel chassis
    chassis.fillStyle(THEME_NUM.copperDark, 1);
    chassis.fillRect(0, 0, UI_CARD_W, UI_CARD_H);
    chassis.fillStyle(THEME_NUM.copperMid, 1);
    chassis.fillRect(1, 1, UI_CARD_W - 2, UI_CARD_H - 2);
    chassis.fillStyle(THEME_NUM.bgDark, 1);
    chassis.fillRect(3, 3, UI_CARD_W - 6, UI_CARD_H - 6);
    // Top type accent bar
    chassis.fillStyle(accent, 0.9);
    chassis.fillRect(3, 3, UI_CARD_W - 6, 4);
    // Recessed portrait frame (fits 32x32 icon cleanly in 102px card height)
    chassis.fillStyle(THEME_NUM.bgDeepest, 1);
    chassis.fillRect(22, 10, 52, 36);
    chassis.lineStyle(1, THEME_NUM.copperMid, 0.9);
    chassis.strokeRect(22, 10, 52, 36);
    // Bottom effect text recessed box
    chassis.fillStyle(THEME_NUM.bgDeepest, 0.92);
    chassis.fillRect(5, 70, UI_CARD_W - 10, 28);

    const icon = scene.add
      .image(UI_CARD_W / 2, 28, 'card_icons', def.iconFrame)
      .setScale(2)
      .setOrigin(0.5, 0.5);

    const eCost = opts.effectiveEnergy ?? def.cost;
    const sCost = opts.effectiveSupplies ?? def.supplyCost;

    this.costGfx = scene.add.graphics();
    const children: Phaser.GameObjects.GameObject[] = [chassis, icon, this.costGfx];

    if (!def.unplayable) {
      if (scene.textures.exists('ui_icons')) {
        children.push(scene.add.image(10, 11, 'ui_icons', 2).setOrigin(0.5, 0.5));
      }
      this.energyTxt = createPixelText(scene, 20, 11, String(eCost), {
        size: 10,
        color: THEME_HEX.textPrimary,
        originX: 0.5,
        originY: 0.5,
      });
      children.push(this.energyTxt);

      // Supply Gear (top-right when sCost > 0)
      if (sCost > 0) {
        if (scene.textures.exists('ui_icons')) {
          children.push(scene.add.image(UI_CARD_W - 24, 11, 'ui_icons', 1).setOrigin(0.5, 0.5));
        }
        this.supTxt = createPixelText(scene, UI_CARD_W - 11, 11, String(sCost), {
          size: 10,
          color: THEME_HEX.emberYellow,
          originX: 0.5,
          originY: 0.5,
        });
        children.push(this.supTxt);
      }
      this.redrawCostBadges(
        eCost,
        sCost,
        Boolean(opts.notEnoughEnergy),
        Boolean(opts.notEnoughSupplies),
      );
    }

    const typeLabels: Record<CardType, string> = {
      tower: '塔',
      spell: '法术',
      boost: '强化',
      trap: '陷阱',
      barricade: '路障',
      curse: '诅咒',
    };
    const titleStr = def.isUpgraded ? `${def.name}+` : def.name;
    const titleTxt = createPixelText(scene, UI_CARD_W / 2, 51, titleStr, {
      size: 10,
      color: def.isUpgraded ? PALETTE_HEX.lime : THEME_HEX.textPrimary,
      align: 'center',
      wordWrapWidth: UI_CARD_W - 8,
      originX: 0.5,
      originY: 0.5,
    });
    const maxTitleW = UI_CARD_W - 10;
    if (titleTxt.width > maxTitleW) {
      titleTxt.setScale(Math.max(0.65, maxTitleW / titleTxt.width));
    }
    const typeTxt = createPixelText(scene, UI_CARD_W / 2, 63, typeLabels[def.type], {
      size: 10,
      color: THEME_HEX.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    const summaryTxt = createPixelText(scene, UI_CARD_W / 2, 84, buildCardSummary(def, opts.config), {
      size: 9,
      color: THEME_HEX.emberWhite,
      align: 'center',
      wordWrapWidth: UI_CARD_W - 12,
      lineSpacing: 2,
      originX: 0.5,
      originY: 0.5,
    });

    this.borderGfx = scene.add.graphics();
    children.push(titleTxt, typeTxt, summaryTxt, this.borderGfx);

    const hit = scene.add.rectangle(
      UI_CARD_W / 2,
      UI_CARD_H / 2,
      UI_CARD_W,
      UI_CARD_H,
      0x000000,
      0,
    );
    hit.setInteractive({ useHandCursor: Boolean(opts.onClick) });

    hit.on('pointerover', (ptr: Phaser.Input.Pointer) => {
      if (isTouchPointer(ptr)) return;
      this.isHovered = true;
      this.baseDepth = this.depth;
      this.setDepth(DEPTH.HAND_HOVER);
      if (!this.isSelected) {
        this.setY(this.baseY - this.hoverLiftY);
      }
      this.redrawBorder();
      if (opts.tooltip) {
        const towerHeader = buildTowerTooltipStats(def, opts.config);
        const rawDesc = towerHeader ? `${towerHeader}\n${def.description}` : def.description;
        const baseDesc = buildCardTooltipText(rawDesc, def.exhaust);
        const fullDesc = opts.onCycle ? `${baseDesc}\n[右键 / R：1能重铸换牌]` : baseDesc;
        const p = getUiPointerPos(scene, ptr);
        opts.tooltip.show(p.x, p.y, titleStr, fullDesc);
      }
    });
    hit.on('pointerout', () => {
      if (!this.isHovered) return;
      this.isHovered = false;
      this.setY(this.baseY);
      this.setDepth(this.baseDepth);
      this.redrawBorder();
      opts.tooltip?.hide();
    });
    if (opts.onClick || opts.onCycle) {
      const cb = opts.onClick;
      const cycleCb = opts.onCycle;
      let downPos: { x: number; y: number } | null = null;
      hit.on(
        'pointerdown',
        (
          ptr: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          if (opts.tapOnUp) {
            // Allow parent ScrollList to also receive pointerdown for drag-scrolling
            if (opts.isTapAllowed && !opts.isTapAllowed(ptr)) return;
            downPos = getUiPointerPos(scene, ptr);
            return;
          }
          event.stopPropagation();
          if (ptr.rightButtonDown()) {
            cycleCb?.();
            return;
          }
          cb?.();
        },
      );
      if (opts.tapOnUp) {
        hit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (!downPos) return;
          const upPos = getUiPointerPos(scene, ptr);
          const dist = Math.hypot(upPos.x - downPos.x, upPos.y - downPos.y);
          downPos = null;
          if (dist > 10) return;
          if (opts.isTapAllowed && !opts.isTapAllowed(ptr)) return;
          cb?.();
        });
      }
      if (this.buttonId && cb) {
        try {
          getAppContext(scene).buttons.set(this.buttonId, () => cb());
          this.registered = true;
        } catch {
          // ignore
        }
      }
    }

    children.push(hit);
    this.add(children);
    this.redrawBorder();
    scene.add.existing(this);
  }

  setSelected(selected: boolean): void {
    this.isSelected = selected;
    this.redrawBorder();
  }

  setDisabled(disabled: boolean): void {
    this.isDisabled = disabled;
    this.setAlpha(disabled ? 0.62 : 1);
    this.redrawBorder();
  }

  /**
   * Incremental in-place refresh when energy, supplies, cost reductions, or selection
   * change — preserves hover lift & open Tooltip without destroying the CardView.
   */
  updateDynamicState(opts: {
    x: number;
    y: number;
    depth: number;
    effectiveEnergy: number;
    effectiveSupplies: number;
    notEnoughEnergy: boolean;
    notEnoughSupplies: boolean;
    selected: boolean;
    disabled: boolean;
  }): void {
    const nx = Math.round(opts.x);
    const ny = Math.round(opts.y);
    this.baseY = ny;
    this.baseDepth = opts.depth;
    if (this.x !== nx) this.setX(nx);
    const targetY = this.isHovered && !opts.selected ? ny - this.hoverLiftY : ny;
    if (this.y !== targetY) this.setY(targetY);
    if (!this.isHovered) this.setDepth(opts.depth);

    const stateChanged =
      this.isSelected !== opts.selected || this.isDisabled !== opts.disabled;
    this.isSelected = opts.selected;
    this.isDisabled = opts.disabled;
    this.setAlpha(opts.disabled ? 0.62 : 1);
    if (stateChanged) {
      this.redrawBorder();
    }
    if (!this.unplayable) {
      this.redrawCostBadges(
        opts.effectiveEnergy,
        opts.effectiveSupplies,
        opts.notEnoughEnergy,
        opts.notEnoughSupplies,
      );
    }
  }

  private redrawCostBadges(
    eCost: number,
    sCost: number,
    notEnoughEnergy: boolean,
    notEnoughSupplies: boolean,
  ): void {
    const sig = `${eCost}:${sCost}:${notEnoughEnergy ? 1 : 0}:${notEnoughSupplies ? 1 : 0}`;
    if (sig === this.lastCostSig) return;
    this.lastCostSig = sig;

    this.costGfx.clear();
    this.costGfx.fillStyle(notEnoughEnergy ? THEME_NUM.hpDark : THEME_NUM.energyDark, 0.98);
    this.costGfx.fillRect(4, 4, 24, 15);
    this.costGfx.lineStyle(1, THEME_NUM.energyMain, 0.85);
    this.costGfx.strokeRect(4, 4, 24, 15);
    if (this.energyTxt) {
      this.energyTxt.setText(String(eCost));
      this.energyTxt.setColor(
        notEnoughEnergy
          ? THEME_HEX.hpBright
          : eCost < this.baseEnergyCost
            ? PALETTE_HEX.lime
            : THEME_HEX.textPrimary,
      );
    }
    if (sCost > 0) {
      this.costGfx.fillStyle(notEnoughSupplies ? THEME_NUM.hpDark : THEME_NUM.copperDark, 0.98);
      this.costGfx.fillRect(UI_CARD_W - 30, 4, 26, 15);
      this.costGfx.lineStyle(1, THEME_NUM.copperBright, 0.85);
      this.costGfx.strokeRect(UI_CARD_W - 30, 4, 26, 15);
      if (this.supTxt) {
        this.supTxt.setText(String(sCost));
        this.supTxt.setColor(notEnoughSupplies ? THEME_HEX.hpBright : THEME_HEX.emberYellow);
      }
    }
  }

  private redrawBorder(): void {
    this.borderGfx.clear();
    if (this.isSelected) {
      this.borderGfx.lineStyle(2, THEME_NUM.emberOrange, 1);
      this.borderGfx.strokeRect(0, 0, UI_CARD_W, UI_CARD_H);
      this.borderGfx.lineStyle(1, THEME_NUM.emberYellow, 0.9);
      this.borderGfx.strokeRect(2, 2, UI_CARD_W - 4, UI_CARD_H - 4);
    } else if (this.isHovered && !this.isDisabled) {
      this.borderGfx.lineStyle(2, THEME_NUM.copperHighlight, 0.95);
      this.borderGfx.strokeRect(0, 0, UI_CARD_W, UI_CARD_H);
    } else if (this.isDisabled) {
      this.borderGfx.fillStyle(THEME_NUM.bgDeepest, 0.42);
      this.borderGfx.fillRect(0, 0, UI_CARD_W, UI_CARD_H);
    }
  }

  override destroy(fromScene?: boolean): void {
    this.tooltipRef?.hide();
    if (this.registered && this.buttonId && this.scene) {
      try {
        getAppContext(this.scene).buttons.delete(this.buttonId);
      } catch {
        // ignore
      }
      this.registered = false;
    }
    super.destroy(fromScene);
  }
}
