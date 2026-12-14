import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { BattleSim } from '../../core/sim/battleSim';
import type { ActiveTowerLink } from '../../core/sim/synergy';
import type { TowerDef, TowerState, TowerTargetMode } from '../../core/types';
import { isTouchInputMode } from '../input/inputMode';
import { DEPTH, UI_HUD_INFO_Y, UI_PANEL_W, UI_PANEL_X } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiPointerPos, isPortraitLayout } from '../uiCamera';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import type { Tooltip } from '../ui/Tooltip';

const TARGET_MODE_ORDER: readonly TowerTargetMode[] = ['first', 'strong', 'weak', 'air'];
const TARGET_MODE_LABELS: Readonly<Record<TowerTargetMode, string>> = {
  first: '目标:最前[T]',
  strong: '目标:最强[T]',
  weak: '目标:残血[T]',
  air: '目标:防空[T]',
};
const TARGET_MODE_TIPS: Readonly<Record<TowerTargetMode, string>> = {
  first: '优先攻击最接近灯塔核心的敌人。点击或按 T 切换。',
  strong: '优先攻击当前生命值最高的精英或重甲目标。点击或按 T 切换。',
  weak: '优先收割残血敌人以减少场上漏怪压力。点击或按 T 切换。',
  air: '优先拦截飞行单位，无飞行单位时攻击最前目标。点击或按 T 切换。',
};

export interface TowerPanelCallbacks {
  onUpgrade: (uid: number, branch?: 'A' | 'B') => void;
  onSell: (uid: number) => void;
  onCycleTargetMode: (uid: number, mode: TowerTargetMode) => void;
}

export class TowerPanel {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly tooltip: Tooltip | null;
  private readonly isPortrait: boolean;
  private readonly callbacks: TowerPanelCallbacks;
  private readonly container: Phaser.GameObjects.Container;
  private readonly titleText: Phaser.GameObjects.Text;
  private readonly statsText: Phaser.GameObjects.Text;
  private readonly statsHitZone: Phaser.GameObjects.Rectangle;
  private awakenCompareBox: Phaser.GameObjects.Container | null = null;
  private targetBtn: Button | null = null;
  private upgradeBtn: Button | null = null;
  private awakenABtn: Button | null = null;
  private awakenBBtn: Button | null = null;
  private sellBtn: Button | null = null;
  private selectedUid: number | null = null;
  private lastAwakeningMode = false;
  private lastAwakenSig = '';
  private armedBranch: 'A' | 'B' | null = null;
  private hoveredAwakenBranch: 'A' | 'B' | null = null;
  private previewAwakenPinned = false;
  private lastAwakenCtx: { def: TowerDef; costStr: string; canUpgrade: boolean } | null = null;
  private nextTargetMode: TowerTargetMode = 'strong';
  private sellArmUntilMs = 0;
  private lastTextSig = '';
  private lastTowerDetail: { title: string; body: string } | null = null;
  private lastAwakenTips: { A: { title: string; body: string }; B: { title: string; body: string } } | null = null;
  private lastTargetMode: TowerTargetMode = 'first';

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    callbacks: TowerPanelCallbacks,
    tooltip?: Tooltip,
  ) {
    this.scene = scene;
    this.config = config;
    this.tooltip = tooltip ?? null;
    this.isPortrait = isPortraitLayout(scene);
    this.callbacks = callbacks;

    const baseX = this.isPortrait ? 18 : UI_PANEL_X + 10;
    const baseY = this.isPortrait ? 416 : UI_HUD_INFO_Y + 42;
    this.container = addToUiLayer(
      scene,
      scene.add.container(baseX, baseY).setDepth(DEPTH.HUD + 3),
    );
    this.titleText = createPixelText(scene, 0, this.isPortrait ? 4 : 0, '', {
      size: this.isPortrait ? 13 : 10,
      color: THEME_HEX.emberYellow,
      wordWrapWidth: this.isPortrait ? 222 : UI_PANEL_W - 20,
    });
    this.statsText = createPixelText(scene, 0, this.isPortrait ? 42 : 18, '', {
      size: this.isPortrait ? 11 : 10,
      color: THEME_HEX.textPrimary,
      wordWrapWidth: this.isPortrait ? 222 : UI_PANEL_W - 20,
      lineSpacing: this.isPortrait ? 5 : 3,
    });

    const statsW = this.isPortrait ? 222 : UI_PANEL_W - 20;
    const statsH = this.isPortrait ? 128 : 62;
    this.statsHitZone = scene.add
      .rectangle(statsW / 2, statsH / 2, statsW, statsH, 0x000000, 0)
      .setInteractive();
    this.statsHitZone.on('pointerover', (ptr: Phaser.Input.Pointer) => {
      if (!this.tooltip || !this.lastTowerDetail) return;
      const p = getUiPointerPos(scene, ptr);
      this.tooltip.show(p.x, p.y, this.lastTowerDetail.title, this.lastTowerDetail.body);
    });
    this.statsHitZone.on('pointerout', () => {
      this.tooltip?.hide();
    });
    this.statsHitZone.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (!this.tooltip || !this.lastTowerDetail) return;
      const p = getUiPointerPos(scene, ptr);
      this.tooltip.show(p.x, p.y, this.lastTowerDetail.title, this.lastTowerDetail.body);
    });

    this.container.add([this.statsHitZone, this.titleText, this.statsText]);
    this.container.setVisible(false);
  }

  setSelected(uid: number | null): void {
    if (this.selectedUid !== uid) {
      this.selectedUid = uid;
      this.sellArmUntilMs = 0;
      this.armedBranch = null;
      this.hoveredAwakenBranch = null;
      this.previewAwakenPinned = false;
      this.lastAwakenCtx = null;
      this.tooltip?.hide();
      if (uid === null) {
        this.destroyAwakenCompareBox();
      } else {
        this.awakenCompareBox?.setVisible(false);
      }
    }
  }

  focusAwakenPreview(): void {
    if (this.selectedUid === null || !this.lastAwakeningMode || !this.lastAwakenCtx) return;
    this.previewAwakenPinned = true;
    this.updateAwakenCompareVisibility();
  }

  getSelected(): number | null {
    return this.selectedUid;
  }

  getActionUiBounds(): {
    x: number;
    y: number;
    w: number;
    h: number;
    isAwakening: boolean;
  } | null {
    if (this.selectedUid === null || !this.container.visible) return null;
    if (this.isPortrait) {
      if (this.lastAwakeningMode && this.awakenABtn) {
        return {
          x: this.container.x + 236,
          y: this.container.y + 44,
          w: 268,
          h: 64,
          isAwakening: true,
        };
      }
      if (this.upgradeBtn) {
        return {
          x: this.container.x + 236,
          y: this.container.y + 48,
          w: 164,
          h: 42,
          isAwakening: false,
        };
      }
      return null;
    }
    if (this.lastAwakeningMode && this.awakenABtn) {
      return {
        x: this.container.x,
        y: this.container.y + 98,
        w: 202,
        h: 51,
        isAwakening: true,
      };
    }
    if (this.upgradeBtn) {
      return {
        x: this.container.x,
        y: this.container.y + 100,
        w: 112,
        h: 30,
        isAwakening: false,
      };
    }
    return null;
  }

  requestSell(): void {
    if (this.selectedUid === null) return;
    const now = this.scene.time.now;
    if (now <= this.sellArmUntilMs) {
      const uid = this.selectedUid;
      this.sellArmUntilMs = 0;
      this.selectedUid = null;
      this.tooltip?.hide();
      this.callbacks.onSell(uid);
    } else {
      this.sellArmUntilMs = now + 1500;
    }
  }

  private buildTowerDetailTooltip(
    tower: TowerState,
    def: TowerDef | undefined,
    stats: ReturnType<BattleSim['getTowerStats']>,
    myLinks: readonly ActiveTowerLink[],
  ): { title: string; body: string } {
    const title = `${def?.name ?? tower.defId} · Lv.${tower.level}`;
    const lines: string[] = [];
    if (def?.attack === 'aura') {
      const bonus = Math.round((def.aura?.damageBonus[tower.level - 1] ?? 0) * 100);
      lines.push(`光环范围：${stats.range.toFixed(1)} 格 · 周围友塔伤害 +${bonus}%`);
    } else {
      const rate = (20 / Math.max(1, stats.cooldownTicks)).toFixed(1);
      const airText = def?.hitsAir ? '可对空' : '仅对地';
      lines.push(`攻击：${stats.damage} · 攻速：${rate}/秒 · 范围：${stats.range.toFixed(1)} 格（${airText}）`);
    }
    if (def && def.critChance > 0) {
      lines.push(`暴击率：${Math.round(def.critChance * 100)}%（×${def.critMult}）`);
    }
    if ((tower.litFocusTicks ?? 0) >= 40) {
      lines.push('✦ 炽光聚焦：主光束照射已满，暴击+20% 且攻速+15%');
    }
    if ((tower.spellPulseTicks ?? 0) > 0) {
      lines.push(`✦ 法术共振：伤害+25%（剩余 ${(tower.spellPulseTicks! / 20).toFixed(1)}s）`);
    }
    if (myLinks.length > 0) {
      const seenKinds = new Set<string>();
      for (const l of myLinks) {
        if (seenKinds.has(l.kind)) continue;
        seenKinds.add(l.kind);
        lines.push(`✦ 联携【${l.label}】：${l.desc}`);
      }
    }
    if (tower.level === 3 && tower.awakening && def?.awakenings) {
      if (tower.awakening === 'AB') {
        lines.push(`双觉醒：${def.awakenings.A.name} / ${def.awakenings.B.name}`);
      } else {
        const branch = def.awakenings[tower.awakening];
        lines.push(`已觉醒 [${branch.name}]：${branch.description}`);
      }
    }
    const maxBoosts = this.config.balance.battle.boostLimit;
    if (tower.boosts.length > 0) {
      const names = tower.boosts
        .map((b) => this.config.cards.get(b.cardId)?.name ?? b.cardId)
        .join('、');
      lines.push(`已强化 (${tower.boosts.length}/${maxBoosts})：${names}`);
    } else if (def?.attack !== 'aura') {
      lines.push(`强化槽位：0/${maxBoosts}（可对其打出强化牌）`);
    }
    return { title, body: lines.join('\n') };
  }

  private renderAwakenCompareBox(
    def: TowerDef,
    costStr: string,
    canUpgrade: boolean,
  ): void {
    if (!def.awakenings) return;
    const isVisible =
      this.previewAwakenPinned || this.armedBranch !== null || this.hoveredAwakenBranch !== null;
    const sig = `${def.id}|${costStr}|${canUpgrade ? 1 : 0}|${this.armedBranch ?? ''}|${this.hoveredAwakenBranch ?? ''}|${this.previewAwakenPinned ? 1 : 0}|${this.isPortrait ? 'p' : 'l'}`;
    if (sig === this.lastAwakenSig && this.awakenCompareBox) {
      this.awakenCompareBox.setVisible(isVisible);
      return;
    }
    this.lastAwakenSig = sig;
    this.destroyAwakenCompareBox();

    const awA = def.awakenings.A;
    const awB = def.awakenings.B;
    const box = this.scene.add.container(0, 0).setDepth(DEPTH.HUD + 6).setVisible(isVisible);
    const previewBoth =
      this.previewAwakenPinned && this.armedBranch === null && this.hoveredAwakenBranch === null;

    if (this.isPortrait) {
      // Dock cleanly directly above the portrait info band (y = -114.. -4, width 504)
      const bw = 504;
      const bh = 108;
      const colW = 244;
      box.setPosition(0, -114);
      const panel = new Panel(this.scene, 0, 0, bw, bh, {
        bgColor: THEME_NUM.bgDark,
        innerBorderColor: THEME_NUM.emberOrange,
      });
      const hdr = createPixelText(
        this.scene,
        10,
        6,
        canUpgrade
          ? `3级觉醒二选一（消耗 ${costStr} 物资 · 点击选择 A 或 B）`
          : `3级觉醒预览（需 ${costStr} 物资解锁）`,
        { size: 10, color: THEME_HEX.emberYellow },
      );

      const drawCard = (
        x: number,
        tag: 'A' | 'B',
        name: string,
        desc: string,
      ): Phaser.GameObjects.GameObject[] => {
        const armed = this.armedBranch === tag;
        const hovered = this.hoveredAwakenBranch === tag;
        const g = this.scene.add.graphics();
        g.fillStyle(armed || hovered ? THEME_NUM.copperDark : THEME_NUM.bgDeepest, 0.96);
        g.fillRect(x, 24, colW, 76);
        g.lineStyle(
          hovered || armed || previewBoth ? 2 : 1,
          armed || hovered ? THEME_NUM.emberYellow : tag === 'A' ? THEME_NUM.emberOrange : THEME_NUM.frostMain,
          0.95,
        );
        g.strokeRect(x, 24, colW, 76);
        const t = createPixelText(this.scene, x + 8, 29, `${tag}·${name}${armed ? ' [再点确认]' : ''}`, {
          size: 11,
          color: tag === 'A' ? THEME_HEX.emberYellow : THEME_HEX.frostMain,
        });
        const d = createPixelText(this.scene, x + 8, 48, desc, {
          size: 10,
          color: THEME_HEX.textPrimary,
          wordWrapWidth: colW - 16,
          lineSpacing: 3,
        });
        return [g, t, d];
      };

      box.add([
        panel,
        hdr,
        ...drawCard(6, 'A', awA.name, awA.description),
        ...drawCard(254, 'B', awB.name, awB.description),
      ]);
    } else {
      // Landscape: float neatly to the immediate left of TowerPanel (world edge, never overlaps buttons)
      const bw = 252;
      const bh = 166;
      box.setPosition(-bw - 14, 10);
      const panel = new Panel(this.scene, 0, 0, bw, bh, {
        bgColor: THEME_NUM.bgDark,
        innerBorderColor: THEME_NUM.emberOrange,
      });
      const hdr = createPixelText(
        this.scene,
        10,
        8,
        canUpgrade ? `3级觉醒分支对比（费用 ${costStr} · 点击 A/B）` : `3级觉醒预览（需 ${costStr} 物资）`,
        { size: 11, color: THEME_HEX.emberYellow },
      );

      const drawRow = (
        y: number,
        tag: 'A' | 'B',
        name: string,
        desc: string,
      ): Phaser.GameObjects.GameObject[] => {
        const armed = this.armedBranch === tag;
        const hovered = this.hoveredAwakenBranch === tag;
        const g = this.scene.add.graphics();
        g.fillStyle(armed || hovered ? THEME_NUM.copperDark : THEME_NUM.bgDeepest, 0.96);
        g.fillRect(8, y, bw - 16, 64);
        g.lineStyle(
          hovered || armed || previewBoth ? 2 : 1,
          armed || hovered ? THEME_NUM.emberYellow : tag === 'A' ? THEME_NUM.emberOrange : THEME_NUM.frostMain,
          0.95,
        );
        g.strokeRect(8, y, bw - 16, 64);
        const t = createPixelText(this.scene, 14, y + 6, `${tag}：${name}${armed ? ' [再点确认]' : ''}`, {
          size: 11,
          color: tag === 'A' ? THEME_HEX.emberYellow : THEME_HEX.frostMain,
        });
        const d = createPixelText(this.scene, 14, y + 24, desc, {
          size: 10,
          color: THEME_HEX.textPrimary,
          wordWrapWidth: bw - 28,
          lineSpacing: 3,
        });
        return [g, t, d];
      };

      box.add([
        panel,
        hdr,
        ...drawRow(28, 'A', awA.name, awA.description),
        ...drawRow(96, 'B', awB.name, awB.description),
      ]);
    }

    this.container.add(box);
    this.awakenCompareBox = box;
  }

  private updateAwakenCompareVisibility(): void {
    const show =
      this.previewAwakenPinned || this.armedBranch !== null || this.hoveredAwakenBranch !== null;
    if (!show) {
      this.awakenCompareBox?.setVisible(false);
      return;
    }
    if (this.lastAwakenCtx) {
      this.renderAwakenCompareBox(
        this.lastAwakenCtx.def,
        this.lastAwakenCtx.costStr,
        this.lastAwakenCtx.canUpgrade,
      );
    }
    this.awakenCompareBox?.setVisible(true);
  }

  private destroyAwakenCompareBox(): void {
    this.awakenCompareBox?.destroy(true);
    this.awakenCompareBox = null;
    this.lastAwakenSig = '';
  }

  sync(sim: BattleSim, activeLinks?: readonly ActiveTowerLink[]): void {
    const tower =
      this.selectedUid !== null
        ? sim.state.towers.find((t) => t.uid === this.selectedUid)
        : undefined;

    if (!tower) {
      this.selectedUid = null;
      this.armedBranch = null;
      this.hoveredAwakenBranch = null;
      this.previewAwakenPinned = false;
      this.lastAwakenCtx = null;
      this.container.setVisible(false);
      this.destroyButtons();
      this.destroyAwakenCompareBox();
      return;
    }

    this.container.setVisible(true);
    const def = this.config.towers.get(tower.defId);
    const stats = sim.getTowerStats(tower.uid);
    const allLinks = activeLinks ?? sim.getActiveTowerLinks();
    const myLinks = allLinks.filter(
      (l) => l.fromUid === tower.uid || (!l.toIsStructure && l.toUid === tower.uid),
    );
    this.lastTowerDetail = this.buildTowerDetailTooltip(tower, def, stats, myLinks);

    const uniqueLinkLabels: string[] = [];
    const seenKinds = new Set<string>();
    for (const l of myLinks) {
      if (seenKinds.has(l.kind)) continue;
      seenKinds.add(l.kind);
      uniqueLinkLabels.push(l.label);
    }
    const linkLine =
      uniqueLinkLabels.length > 0
        ? `\n联携:${uniqueLinkLabels.length <= 3 ? uniqueLinkLabels.join('·') : `${uniqueLinkLabels.slice(0, 2).join('·')}+${uniqueLinkLabels.length - 2}`}`
        : '';

    const buffBadges: string[] = [];
    if ((tower.litFocusTicks ?? 0) >= 40) buffBadges.push('[聚焦]');
    if ((tower.spellPulseTicks ?? 0) > 0) buffBadges.push('[共振]');
    const buffTag = buffBadges.length > 0 ? ` ${buffBadges.join('')}` : '';

    const specialTile = sim.map.getSpecialTile(tower.tile);
    const tileBadge =
      specialTile === 'highground'
        ? ' [高台]'
        : specialTile === 'brazier_slot'
          ? ' [古灯座]'
          : '';
    const awakeTag =
      tower.level === 3 && tower.awakening && def?.awakenings
        ? tower.awakening === 'AB'
          ? ' [双觉醒]'
          : ` [${def.awakenings[tower.awakening].name}]`
        : '';
    const titleStr = `${def?.name ?? tower.defId} Lv.${tower.level}${tileBadge}${awakeTag}`;
    const maxBoosts = this.config.balance.battle.boostLimit;
    const statsLine1 =
      def?.attack === 'aura'
        ? `光环:+${Math.round((def.aura?.damageBonus[tower.level - 1] ?? 0) * 100)}% 照明${buffTag}`
        : `攻:${stats.damage} 攻速:${(20 / Math.max(1, stats.cooldownTicks)).toFixed(1)}/s${def?.hitsAir === false ? ' 仅对地' : ''}${buffTag}`;
    const statsStr = `${statsLine1}\n总伤:${tower.stats.damage} 击杀:${tower.stats.kills} 强化:${tower.boosts.length}/${maxBoosts}${linkLine}`;
    const textSig = `${titleStr}|${statsStr}`;
    if (textSig !== this.lastTextSig) {
      this.lastTextSig = textSig;
      this.titleText.setText(titleStr);
      this.statsText.setText(statsStr);
    }

    const curMode: TowerTargetMode = tower.targetMode ?? 'first';
    this.lastTargetMode = curMode;
    this.nextTargetMode =
      TARGET_MODE_ORDER[(TARGET_MODE_ORDER.indexOf(curMode) + 1) % TARGET_MODE_ORDER.length]!;
    if (!this.targetBtn) {
      this.targetBtn = new Button(this.scene, this.isPortrait ? 236 : 0, this.isPortrait ? 4 : 66, {
        id: 'tower.targetMode',
        label: TARGET_MODE_LABELS[curMode],
        width: this.isPortrait ? 268 : 202,
        height: this.isPortrait ? 34 : 28,
        fontSize: this.isPortrait ? 12 : 10,
        variant: 'secondary',
        onHover: (ptr) => {
          if (!this.tooltip) return;
          const p = getUiPointerPos(this.scene, ptr);
          this.tooltip.show(p.x, p.y, TARGET_MODE_LABELS[this.lastTargetMode], TARGET_MODE_TIPS[this.lastTargetMode]);
        },
        onHoverOut: () => this.tooltip?.hide(),
        onClick: () => {
          if (this.selectedUid !== null) {
            this.callbacks.onCycleTargetMode(this.selectedUid, this.nextTargetMode);
          }
        },
      });
      this.container.add(this.targetBtn);
    } else {
      this.targetBtn.setLabel(TARGET_MODE_LABELS[curMode]);
    }

    const canUpgrade =
      stats.upgradeCost !== null &&
      (sim.state.freeUpgrades > 0 || sim.state.supplies >= stats.upgradeCost);
    const upgLabel =
      stats.upgradeCost === null
        ? '已满级'
        : sim.state.freeUpgrades > 0
          ? '升级(免费)'
          : `升级(${stats.upgradeCost})`;
    const sellArmed = this.scene.time.now <= this.sellArmUntilMs;
    const isAwakeningStep = tower.level === 2 && Boolean(def?.awakenings);
    if (isAwakeningStep !== this.lastAwakeningMode) {
      this.destroyUpgradeButtons();
      this.armedBranch = null;
      this.previewAwakenPinned = false;
      this.lastAwakeningMode = isAwakeningStep;
    }

    if (isAwakeningStep && def?.awakenings) {
      const costStr = sim.state.freeUpgrades > 0 ? '免费' : `${stats.upgradeCost ?? 0}`;
      const awA = def.awakenings.A;
      const awB = def.awakenings.B;
      this.lastAwakenTips = {
        A: {
          title: `分支 A · ${awA.name}（${costStr} 物资）`,
          body: `${awA.description}\n3级基础伤害额外提升，觉醒后锁定本分支。`,
        },
        B: {
          title: `分支 B · ${awB.name}（${costStr} 物资）`,
          body: `${awB.description}\n3级基础伤害额外提升，觉醒后锁定本分支。`,
        },
      };
      this.lastAwakenCtx = { def, costStr, canUpgrade };
      this.updateAwakenCompareVisibility();

      const labelA =
        this.armedBranch === 'A' ? `确认 A:${awA.name}(${costStr})` : `A:${awA.name}(${costStr})`;
      const labelB =
        this.armedBranch === 'B' ? `确认 B:${awB.name}(${costStr})` : `B:${awB.name}(${costStr})`;

      const handleAwakenClick = (branch: 'A' | 'B'): void => {
        if (this.selectedUid === null) return;
        if (isTouchInputMode() && this.armedBranch !== branch) {
          this.armedBranch = branch;
          this.updateAwakenCompareVisibility();
          return;
        }
        this.armedBranch = null;
        this.hoveredAwakenBranch = null;
        this.previewAwakenPinned = false;
        this.tooltip?.hide();
        this.callbacks.onUpgrade(this.selectedUid, branch);
      };

      if (!this.awakenABtn) {
        this.awakenABtn = new Button(
          this.scene,
          this.isPortrait ? 236 : 0,
          this.isPortrait ? 44 : 98,
          {
            id: 'tower.upgrade.A',
            label: labelA,
            width: this.isPortrait ? 268 : 202,
            height: this.isPortrait ? 30 : 24,
            fontSize: this.isPortrait ? 11 : 10,
            variant: 'primary',
            onHover: () => {
              this.hoveredAwakenBranch = 'A';
              this.updateAwakenCompareVisibility();
            },
            onHoverOut: () => {
              if (this.hoveredAwakenBranch === 'A') {
                this.hoveredAwakenBranch = null;
                this.updateAwakenCompareVisibility();
              }
            },
            onDisabledClick: () => {
              this.hoveredAwakenBranch = this.hoveredAwakenBranch === 'A' ? null : 'A';
              this.updateAwakenCompareVisibility();
            },
            onClick: () => handleAwakenClick('A'),
          },
        );
        this.container.add(this.awakenABtn);
      } else {
        this.awakenABtn.setLabel(labelA);
      }
      this.awakenABtn.setDisabled(!canUpgrade);

      if (!this.awakenBBtn) {
        this.awakenBBtn = new Button(
          this.scene,
          this.isPortrait ? 236 : 0,
          this.isPortrait ? 78 : 125,
          {
            id: 'tower.upgrade.B',
            label: labelB,
            width: this.isPortrait ? 268 : 202,
            height: this.isPortrait ? 30 : 24,
            fontSize: this.isPortrait ? 11 : 10,
            variant: 'secondary',
            onHover: () => {
              this.hoveredAwakenBranch = 'B';
              this.updateAwakenCompareVisibility();
            },
            onHoverOut: () => {
              if (this.hoveredAwakenBranch === 'B') {
                this.hoveredAwakenBranch = null;
                this.updateAwakenCompareVisibility();
              }
            },
            onDisabledClick: () => {
              this.hoveredAwakenBranch = this.hoveredAwakenBranch === 'B' ? null : 'B';
              this.updateAwakenCompareVisibility();
            },
            onClick: () => handleAwakenClick('B'),
          },
        );
        this.container.add(this.awakenBBtn);
      } else {
        this.awakenBBtn.setLabel(labelB);
      }
      this.awakenBBtn.setDisabled(!canUpgrade);
    } else {
      this.lastAwakenCtx = null;
      this.hoveredAwakenBranch = null;
      this.previewAwakenPinned = false;
      this.destroyAwakenCompareBox();
      if (!this.upgradeBtn) {
        this.upgradeBtn = new Button(
          this.scene,
          this.isPortrait ? 236 : 0,
          this.isPortrait ? 48 : 100,
          {
            id: 'tower.upgrade',
            label: upgLabel,
            width: this.isPortrait ? 164 : 112,
            height: this.isPortrait ? 42 : 30,
            fontSize: this.isPortrait ? 12 : 10,
            variant: 'primary',
            onHover: (ptr) => {
              if (!this.tooltip) return;
              const p = getUiPointerPos(this.scene, ptr);
              const tipBody =
                stats.upgradeCost === null
                  ? '该防御塔已达最高等级。'
                  : '提升防御塔等级：提高基础伤害与攻击范围；升至 3 级可二选一觉醒分支。';
              this.tooltip.show(p.x, p.y, upgLabel, tipBody);
            },
            onHoverOut: () => this.tooltip?.hide(),
            onClick: () => {
              if (this.selectedUid !== null) this.callbacks.onUpgrade(this.selectedUid);
            },
          },
        );
        this.container.add(this.upgradeBtn);
      } else {
        this.upgradeBtn.setLabel(upgLabel);
      }
      this.upgradeBtn.setDisabled(!canUpgrade);
    }

    if (!this.sellBtn) {
      const sellX = this.isPortrait ? (isAwakeningStep ? 236 : 406) : isAwakeningStep ? 0 : 118;
      const sellY = this.isPortrait ? (isAwakeningStep ? 112 : 48) : isAwakeningStep ? 152 : 100;
      const sellW = this.isPortrait ? (isAwakeningStep ? 268 : 98) : isAwakeningStep ? 202 : 84;
      const sellH = this.isPortrait ? (isAwakeningStep ? 28 : 42) : isAwakeningStep ? 22 : 30;
      this.sellBtn = new Button(this.scene, sellX, sellY, {
        id: 'tower.sell',
        label: sellArmed ? '确认出售' : '出售',
        width: sellW,
        height: sellH,
        fontSize: this.isPortrait ? 12 : 10,
        variant: 'danger',
        onHover: (ptr) => {
          if (!this.tooltip) return;
          const p = getUiPointerPos(this.scene, ptr);
          this.tooltip.show(
            p.x,
            p.y,
            '拆除并回收防御塔',
            '点击两次（或连按 Delete/Backspace）确认出售，返还部分物资与 1 点能量。',
          );
        },
        onHoverOut: () => this.tooltip?.hide(),
        onClick: () => this.requestSell(),
      });
      this.container.add(this.sellBtn);
    } else {
      this.sellBtn.setLabel(sellArmed ? '确认出售' : '出售');
    }
  }

  private destroyUpgradeButtons(): void {
    this.upgradeBtn?.destroy();
    this.upgradeBtn = null;
    this.awakenABtn?.destroy();
    this.awakenABtn = null;
    this.awakenBBtn?.destroy();
    this.awakenBBtn = null;
    this.sellBtn?.destroy();
    this.sellBtn = null;
  }

  private destroyButtons(): void {
    this.targetBtn?.destroy();
    this.targetBtn = null;
    this.destroyUpgradeButtons();
  }

  destroy(): void {
    this.destroyButtons();
    this.destroyAwakenCompareBox();
    this.container.destroy(true);
  }
}
