import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import type { BattleSim } from '../../core/sim/battleSim';
import type { BattleState, EnemyId, RelicId } from '../../core/types';
import {
  DEPTH,
  UI_HAND_Y,
  UI_HUD_CONTROLS_Y,
  UI_HUD_INFO_H,
  UI_HUD_INFO_Y,
  UI_HUD_RESOURCE_H,
  UI_HUD_RESOURCE_Y,
  UI_PANEL_W,
  UI_PANEL_X,
  UI_PILE_X,
} from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiPointerPos, isPortraitLayout } from '../uiCamera';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { RelicIcon } from '../ui/RelicIcon';
import { collectWaveThreatLabels } from './enemyLabels';
import type { Tooltip } from '../ui/Tooltip';

export interface BattleHudCallbacks {
  onStartWave: () => void;
  onToggleSpeed: () => void;
  onTogglePause: () => void;
  onOpenDeck: () => void;
  onOpenGuide?: () => void;
  onOpenMenu?: () => void;
  onCycleSelected?: () => void;
  onSortHand?: () => void;
  onNudgeBeam?: (deltaDeg10: number) => void;
}

export class HudView {
  private readonly scene: Phaser.Scene;
  private readonly config: GameConfig;
  private readonly isPortrait: boolean;
  private readonly container: Phaser.GameObjects.Container;
  private readonly hpBarGfx: Phaser.GameObjects.Graphics;
  private readonly hpText: Phaser.GameObjects.Text;
  private readonly supplyText: Phaser.GameObjects.Text;
  private readonly energyText: Phaser.GameObjects.Text;
  private readonly waveText: Phaser.GameObjects.Text;
  private readonly chargeGfx: Phaser.GameObjects.Graphics;
  private readonly chargeLabel: Phaser.GameObjects.Text;
  private readonly chargeCountText: Phaser.GameObjects.Text;
  private readonly chargeHitZone: Phaser.GameObjects.Rectangle;
  private lastChargeTip: { title: string; body: string } | null = null;
  private readonly pileBtn: Button;
  private readonly pileText: Phaser.GameObjects.Text | null;
  private readonly errorText: Phaser.GameObjects.Text;
  private readonly startWaveBtn: Button;
  private readonly speedBtn: Button;
  private readonly pauseBtn: Button;
  private readonly sortHandBtn: Button;
  private readonly recycleBtn: Button;
  private readonly relicMap = new Map<string, RelicIcon>();
  private readonly showChargeAlways: boolean;
  private readonly waveIntelContainer: Phaser.GameObjects.Container;
  private waveIntelSig = '';
  private lastHudSig = '';
  private errorHideTimer: Phaser.Time.TimerEvent | null = null;

  constructor(
    scene: Phaser.Scene,
    config: GameConfig,
    relicIds: readonly RelicId[],
    showChargeAlways: boolean,
    tooltip: Tooltip,
    callbacks: BattleHudCallbacks,
  ) {
    this.scene = scene;
    this.config = config;
    this.isPortrait = isPortraitLayout(scene);
    this.showChargeAlways = showChargeAlways;
    this.container = addToUiLayer(scene, scene.add.container(0, 0).setDepth(DEPTH.HUD));

    if (this.isPortrait) {
      // Portrait Band 1: Top Resource Strip (8, 4, 524x68)
      const resPanel = new Panel(scene, 8, 4, 524, 68);
      // Portrait Band 3: Mid Info / Wave Intel / Tower / Selected Card panel (8, 408, 524x156)
      const infoPanel = new Panel(scene, 8, 408, 524, 156);
      this.container.add([resPanel, infoPanel]);

      if (scene.textures.exists('ui_icons')) {
        this.container.add([
          scene.add.image(22, 20, 'ui_icons', 0).setScale(1.4).setOrigin(0.5, 0.5),
          scene.add.image(130, 20, 'ui_icons', 1).setScale(1.4).setOrigin(0.5, 0.5),
          scene.add.image(220, 20, 'ui_icons', 2).setScale(1.4).setOrigin(0.5, 0.5),
          scene.add.image(318, 20, 'ui_icons', 4).setScale(1.4).setOrigin(0.5, 0.5),
        ]);
      }

      this.hpBarGfx = scene.add.graphics();
      this.container.add(this.hpBarGfx);

      this.hpText = createPixelText(scene, 35, 11, '', {
        size: 11,
        color: THEME_HEX.hpBright,
      });
      this.supplyText = createPixelText(scene, 143, 11, '', {
        size: 11,
        color: THEME_HEX.emberYellow,
      });
      this.energyText = createPixelText(scene, 233, 11, '', {
        size: 11,
        color: THEME_HEX.energyBright,
      });
      this.waveText = createPixelText(scene, 331, 11, '', {
        size: 11,
        color: THEME_HEX.textPrimary,
      });
      this.chargeGfx = scene.add.graphics();
      this.chargeLabel = createPixelText(scene, 326, 48, '充能', {
        size: 10,
        color: THEME_HEX.frostBright,
      });
      this.chargeCountText = createPixelText(scene, 524, 48, '', {
        size: 10,
        color: THEME_HEX.frostBright,
        originX: 1,
      }).setVisible(false);
      this.chargeHitZone = scene.add
        .rectangle(414, 55, 224, 22, 0x000000, 0)
        .setInteractive()
        .setVisible(false);
      this.bindChargeTooltip(this.chargeHitZone, tooltip);

      this.container.add([
        this.hpText,
        this.supplyText,
        this.energyText,
        this.waveText,
        this.chargeGfx,
        this.chargeLabel,
        this.chargeCountText,
        this.chargeHitZone,
      ]);

      if (callbacks.onOpenGuide) {
        this.container.add(
          new Button(scene, 446, 8, {
            id: 'battle.guide',
            label: '?',
            width: 38,
            height: 32,
            fontSize: 13,
            variant: 'secondary',
            onClick: () => callbacks.onOpenGuide?.(),
          }),
        );
      }
      if (callbacks.onOpenMenu) {
        this.container.add(
          new Button(scene, 488, 8, {
            id: 'battle.menu',
            label: '☰',
            width: 38,
            height: 32,
            fontSize: 14,
            variant: 'secondary',
            onClick: () => callbacks.onOpenMenu?.(),
          }),
        );
      }

      // Relic row inside top resource bar lower half
      relicIds.slice(0, 9).forEach((rid, idx) => {
        const def = config.relics.get(rid);
        if (!def) return;
        const ic = new RelicIcon(scene, 16 + idx * 32, 42, {
          relic: def,
          scale: 1.4,
          tooltip,
        });
        this.relicMap.set(`relic:${rid}`, ic);
        this.container.add(ic);
      });

      this.waveIntelContainer = scene.add.container(18, 416);
      this.container.add(this.waveIntelContainer);

      // Portrait Band 4 Row 1: Primary combat controls + integrated thumb beam steer buttons
      this.startWaveBtn = new Button(scene, 8, 570, {
        id: 'battle.startWave',
        label: '开始波次',
        width: 178,
        height: 42,
        fontSize: 13,
        variant: 'primary',
        onClick: callbacks.onStartWave,
      });
      this.speedBtn = new Button(scene, 192, 570, {
        id: 'battle.speed',
        label: '1x',
        width: 70,
        height: 42,
        fontSize: 13,
        variant: 'secondary',
        onClick: callbacks.onToggleSpeed,
      });
      this.pauseBtn = new Button(scene, 268, 570, {
        id: 'battle.pause',
        label: '暂停',
        width: 108,
        height: 42,
        fontSize: 12,
        variant: 'secondary',
        onClick: callbacks.onTogglePause,
      });
      const beamCcwBtn = new Button(scene, 382, 570, {
        id: 'battle.touchBeamCcw',
        label: '⟲',
        width: 72,
        height: 42,
        fontSize: 17,
        variant: 'secondary',
        onClick: () => callbacks.onNudgeBeam?.(-180),
      });
      const beamCwBtn = new Button(scene, 460, 570, {
        id: 'battle.touchBeamCw',
        label: '⟳',
        width: 72,
        height: 42,
        fontSize: 17,
        variant: 'secondary',
        onClick: () => callbacks.onNudgeBeam?.(180),
      });
      this.container.add([this.startWaveBtn, this.speedBtn, this.pauseBtn, beamCcwBtn, beamCwBtn]);

      // Portrait Band 4 Row 2 (right of ConsumableBar): Deck + Sort + Recycle buttons
      this.pileBtn = new Button(scene, 252, 618, {
        id: 'battle.deck',
        label: '牌堆',
        width: 104,
        height: 38,
        fontSize: 11,
        variant: 'secondary',
        onClick: callbacks.onOpenDeck,
      });
      this.pileText = null;
      this.sortHandBtn = new Button(scene, 362, 618, {
        id: 'battle.sortHand',
        label: '整理',
        width: 78,
        height: 38,
        fontSize: 11,
        variant: 'secondary',
        onClick: () => callbacks.onSortHand?.(),
      });
      this.recycleBtn = new Button(scene, 446, 618, {
        id: 'battle.recycle',
        label: '重铸 1能',
        width: 86,
        height: 38,
        fontSize: 11,
        disabled: true,
        variant: 'secondary',
        onClick: () => callbacks.onCycleSelected?.(),
      });
      this.container.add([this.pileBtn, this.sortHandBtn, this.recycleBtn]);

      this.errorText = createPixelText(scene, 270, 661, '', {
        size: 11,
        color: THEME_HEX.hpBright,
        originX: 0.5,
        originY: 0,
      });
      this.container.add(this.errorText);
      return;
    }

    // Landscape 960x540 HUD
    const resPanel = new Panel(
      scene,
      UI_PANEL_X,
      UI_HUD_RESOURCE_Y,
      UI_PANEL_W,
      UI_HUD_RESOURCE_H,
    );
    const infoPanel = new Panel(scene, UI_PANEL_X, UI_HUD_INFO_Y, UI_PANEL_W, UI_HUD_INFO_H);
    this.container.add([resPanel, infoPanel]);

    if (scene.textures.exists('ui_icons')) {
      this.container.add([
        scene.add
          .image(UI_PANEL_X + 14, UI_HUD_RESOURCE_Y + 18, 'ui_icons', 0)
          .setScale(1.5)
          .setOrigin(0.5, 0.5),
        scene.add
          .image(UI_PANEL_X + 114, UI_HUD_RESOURCE_Y + 18, 'ui_icons', 1)
          .setScale(1.5)
          .setOrigin(0.5, 0.5),
        scene.add
          .image(UI_PANEL_X + 14, UI_HUD_RESOURCE_Y + 46, 'ui_icons', 2)
          .setScale(1.5)
          .setOrigin(0.5, 0.5),
        scene.add
          .image(UI_PANEL_X + 114, UI_HUD_RESOURCE_Y + 46, 'ui_icons', 4)
          .setScale(1.5)
          .setOrigin(0.5, 0.5),
      ]);
    }
    this.hpBarGfx = scene.add.graphics();
    this.container.add(this.hpBarGfx);

    this.hpText = createPixelText(scene, UI_PANEL_X + 26, UI_HUD_RESOURCE_Y + 10, '', {
      size: 10,
      color: THEME_HEX.hpBright,
    });
    this.supplyText = createPixelText(scene, UI_PANEL_X + 128, UI_HUD_RESOURCE_Y + 10, '', {
      size: 10,
      color: THEME_HEX.emberYellow,
    });
    this.energyText = createPixelText(scene, UI_PANEL_X + 26, UI_HUD_RESOURCE_Y + 38, '', {
      size: 10,
      color: THEME_HEX.energyBright,
    });
    this.waveText = createPixelText(scene, UI_PANEL_X + 128, UI_HUD_RESOURCE_Y + 38, '', {
      size: 10,
      color: THEME_HEX.textPrimary,
    });
    this.chargeGfx = scene.add.graphics();
    this.chargeLabel = createPixelText(scene, UI_PANEL_X + 10, UI_HUD_RESOURCE_Y + 70, '充能', {
      size: 10,
      color: THEME_HEX.frostBright,
    });
    this.chargeCountText = createPixelText(
      scene,
      UI_PANEL_X + UI_PANEL_W - 8,
      UI_HUD_RESOURCE_Y + 71,
      '',
      {
        size: 10,
        color: THEME_HEX.frostBright,
        originX: 1,
      },
    ).setVisible(false);
    this.chargeHitZone = scene.add
      .rectangle(UI_PANEL_X + UI_PANEL_W / 2, UI_HUD_RESOURCE_Y + 80, UI_PANEL_W - 12, 26, 0x000000, 0)
      .setInteractive()
      .setVisible(false);
    this.bindChargeTooltip(this.chargeHitZone, tooltip);

    this.container.add([
      this.hpText,
      this.supplyText,
      this.energyText,
      this.waveText,
      this.chargeGfx,
      this.chargeLabel,
      this.chargeCountText,
      this.chargeHitZone,
    ]);

    const bindHoverTip = (title: string, body: string) => ({
      onHover: (ptr: Phaser.Input.Pointer) => {
        const p = getUiPointerPos(scene, ptr);
        tooltip.show(p.x, p.y, title, body);
      },
      onHoverOut: () => tooltip.hide(),
    });

    if (callbacks.onOpenMenu) {
      const menuBtn = new Button(scene, UI_PANEL_X + UI_PANEL_W - 28, UI_HUD_RESOURCE_Y + 6, {
        id: 'battle.menu',
        label: '☰',
        width: 22,
        height: 22,
        fontSize: 12,
        hitPad: 3,
        variant: 'secondary',
        ...bindHoverTip('暂停菜单 [Esc]', '打开系统设置、查看状态或返回主菜单。'),
        onClick: () => callbacks.onOpenMenu?.(),
      });
      this.container.add(menuBtn);
    }
    if (callbacks.onOpenGuide) {
      const helpBtn = new Button(
        scene,
        UI_PANEL_X + UI_PANEL_W - 28,
        UI_HUD_RESOURCE_Y + (callbacks.onOpenMenu ? 34 : 6),
        {
          id: 'battle.guide',
          label: '?',
          width: 22,
          height: 22,
          fontSize: 12,
          hitPad: 3,
          variant: 'secondary',
          ...bindHoverTip('战术手册 [H]', '查看地形、光照、元素反应与快捷键说明。'),
          onClick: () => callbacks.onOpenGuide?.(),
        },
      );
      this.container.add(helpBtn);
    }

    // Mini relic row inside infoPanel top
    relicIds.slice(0, 6).forEach((rid, idx) => {
      const def = config.relics.get(rid);
      if (!def) return;
      const ic = new RelicIcon(scene, UI_PANEL_X + 10 + idx * 33, UI_HUD_INFO_Y + 8, {
        relic: def,
        scale: 1.5,
        tooltip,
      });
      this.relicMap.set(`relic:${rid}`, ic);
      this.container.add(ic);
    });

    this.waveIntelContainer = scene.add.container(UI_PANEL_X + 10, UI_HUD_INFO_Y + 42);
    this.container.add(this.waveIntelContainer);

    this.startWaveBtn = new Button(scene, UI_PANEL_X, UI_HUD_CONTROLS_Y, {
      id: 'battle.startWave',
      label: '开始波次',
      width: 104,
      height: 34,
      fontSize: 10,
      variant: 'primary',
      ...bindHoverTip(
        '开启 / 提前召唤波次 [Space / N]',
        '整备期按 Space 开波；波次中可提前召下波获取额外物资与能量（仍结算雾潮）。',
      ),
      onClick: callbacks.onStartWave,
    });
    this.speedBtn = new Button(scene, UI_PANEL_X + 110, UI_HUD_CONTROLS_Y, {
      id: 'battle.speed',
      label: '1x',
      width: 52,
      height: 34,
      fontSize: 10,
      variant: 'secondary',
      ...bindHoverTip('战斗倍速 [F]', '循环切换 0.5x / 1x / 2x 播放速率。'),
      onClick: callbacks.onToggleSpeed,
    });
    this.pauseBtn = new Button(scene, UI_PANEL_X + 168, UI_HUD_CONTROLS_Y, {
      id: 'battle.pause',
      label: '暂停',
      width: 54,
      height: 34,
      fontSize: 10,
      variant: 'secondary',
      ...bindHoverTip(
        '战术暂停 [P]',
        '波次中暂停时间并规划布局（高誓约下受次数限制；瞄准出牌自动触发免费子弹时间）。',
      ),
      onClick: callbacks.onTogglePause,
    });
    this.container.add([this.startWaveBtn, this.speedBtn, this.pauseBtn]);

    this.pileBtn = new Button(scene, UI_PILE_X, UI_HAND_Y, {
      id: 'battle.deck',
      label: '牌堆',
      width: 100,
      height: 24,
      fontSize: 10,
      variant: 'secondary',
      ...bindHoverTip('查看牌堆 [Tab]', '检查当前抽牌堆、弃牌堆与已消耗卡牌。'),
      onClick: callbacks.onOpenDeck,
    });
    this.pileText = createPixelText(scene, UI_PILE_X + 50, UI_HAND_Y + 28, '', {
      size: 10,
      color: THEME_HEX.textSecondary,
      align: 'center',
      originX: 0.5,
    });
    this.sortHandBtn = new Button(scene, UI_PILE_X, UI_HAND_Y + 44, {
      id: 'battle.sortHand',
      label: '整理手牌',
      width: 100,
      height: 25,
      fontSize: 10,
      variant: 'secondary',
      ...bindHoverTip(
        '分类整理手牌',
        '按「塔 → 强化 → 法术 → 陷阱 → 路障 → 诅咒」及费用升序排列；可在设置中开启自动整理。',
      ),
      onClick: () => callbacks.onSortHand?.(),
    });
    this.recycleBtn = new Button(scene, UI_PILE_X, UI_HAND_Y + 73, {
      id: 'battle.recycle',
      label: '重铸[R]',
      width: 100,
      height: 25,
      fontSize: 10,
      disabled: true,
      variant: 'secondary',
      ...bindHoverTip('重铸换牌 [R / 右键]', '选中手牌后消耗 1 点能量将其弃置并立即抽 1 张新牌。'),
      onClick: () => callbacks.onCycleSelected?.(),
    });
    this.container.add([this.pileBtn, this.pileText, this.sortHandBtn, this.recycleBtn]);

    this.errorText = createPixelText(scene, UI_PANEL_X + UI_PANEL_W / 2, UI_HUD_CONTROLS_Y + 40, '', {
      size: 10,
      color: THEME_HEX.hpBright,
      originX: 0.5,
      originY: 0,
    });
    this.container.add(this.errorText);
  }

  private bindChargeTooltip(zone: Phaser.GameObjects.Rectangle, tooltip: Tooltip): void {
    zone.on('pointerover', (ptr: Phaser.Input.Pointer) => {
      if (!this.lastChargeTip || !zone.visible) return;
      const p = getUiPointerPos(this.scene, ptr);
      tooltip.show(p.x, p.y, this.lastChargeTip.title, this.lastChargeTip.body);
    });
    zone.on('pointerout', () => {
      tooltip.hide();
    });
    zone.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      if (!this.lastChargeTip || !zone.visible) return;
      const p = getUiPointerPos(this.scene, ptr);
      tooltip.show(p.x, p.y, this.lastChargeTip.title, this.lastChargeTip.body);
    });
  }

  getStartWaveUiBounds(): { x: number; y: number; w: number; h: number } {
    return this.isPortrait
      ? { x: 8, y: 570, w: 178, h: 42 }
      : { x: UI_PANEL_X, y: UI_HUD_CONTROLS_Y, w: 104, h: 34 };
  }

  setWaveIntelVisible(visible: boolean): void {
    this.waveIntelContainer.setVisible(visible);
  }

  setRecycleEnabled(enabled: boolean): void {
    this.recycleBtn.setDisabled(!enabled);
  }

  sync(state: Readonly<BattleState>, speed: 0.5 | 1 | 2 | 8, paused: boolean, sim?: BattleSim): void {
    const canCallEarly = state.phase === 'wave' && Boolean(sim?.canCallNextWaveEarly());
    const pauseCap = sim ? sim.maxTacticalPausesPerWave : null;
    const pauseRem = sim ? sim.tacticalPausesRemaining : null;
    const noPause = pauseCap === 0;
    const overloadedReady = Boolean(state.overloadedReady);
    const hudSig = `${state.coreHp}|${state.maxCoreHp}|${state.shield}|${state.supplies}|${state.energy}|${state.energyCap}|${state.waveIndex}|${state.totalWaves}|${state.charge}|${state.maxCharge}|${overloadedReady ? 1 : 0}|${state.phase}|${canCallEarly ? 1 : 0}|${pauseCap ?? 'inf'}|${pauseRem ?? 'inf'}|${speed}|${paused ? 1 : 0}|${state.deck.drawPile.length}|${state.deck.discardPile.length}|${state.deck.exhausted.length}`;
    if (hudSig !== this.lastHudSig) {
      this.lastHudSig = hudSig;
      const shieldStr = state.shield > 0 ? `+${state.shield}` : '';
      const hpRatio = Math.max(0, Math.min(1, state.coreHp / Math.max(1, state.maxCoreHp)));
      this.hpText.setText(`${state.coreHp}/${state.maxCoreHp}${shieldStr}`);
      this.hpText.setColor(hpRatio <= 0.3 ? THEME_HEX.emberRed : THEME_HEX.hpBright);

      this.hpBarGfx.clear();
      const barX = this.isPortrait ? 35 : UI_PANEL_X + 26;
      const barY = this.isPortrait ? 28 : UI_HUD_RESOURCE_Y + 26;
      const barW = this.isPortrait ? 78 : 74;
      this.hpBarGfx.fillStyle(THEME_NUM.bgDeepest, 1);
      this.hpBarGfx.fillRect(barX, barY, barW, 4);
      this.hpBarGfx.fillStyle(hpRatio <= 0.3 ? THEME_NUM.emberRed : THEME_NUM.hpMain, 1);
      this.hpBarGfx.fillRect(barX, barY, Math.round(barW * hpRatio), 4);

      this.supplyText.setText(`${state.supplies}`);
      this.energyText.setText(`${state.energy}/${state.energyCap}`);
      const curWave = Math.min(state.totalWaves, state.waveIndex + 1);
      this.waveText.setText(`${curWave}/${state.totalWaves}`);

      const showCharge = this.showChargeAlways || state.charge > 0 || overloadedReady;
      this.chargeLabel.setVisible(showCharge);
      this.chargeHitZone.setVisible(showCharge);
      this.chargeGfx.clear();
      if (showCharge) {
        const labelX = this.isPortrait ? (overloadedReady ? 304 : 326) : UI_PANEL_X + 10;
        const labelY = this.isPortrait ? 48 : UI_HUD_RESOURCE_Y + 70;
        const pipY = this.isPortrait ? 49 : UI_HUD_RESOURCE_Y + 72;
        this.chargeLabel.setPosition(labelX, labelY);
        if (overloadedReady) {
          this.chargeLabel.setText('★ 超载×2');
          this.chargeLabel.setColor(THEME_HEX.emberYellow);
          const pillW = Math.ceil(this.chargeLabel.width) + 6;
          this.chargeGfx.fillStyle(THEME_NUM.copperDark, 0.96);
          this.chargeGfx.fillRect(labelX - 3, labelY - 2, pillW, 15);
          this.chargeGfx.lineStyle(1, THEME_NUM.emberYellow, 1);
          this.chargeGfx.strokeRect(labelX - 3, labelY - 2, pillW, 15);
          this.lastChargeTip = {
            title: '★ 超载×2 就绪',
            body: '满充能超载就绪：下张法术伤害×2并触发3塔免费齐射',
          };
        } else {
          this.chargeLabel.setText('充能');
          this.chargeLabel.setColor(THEME_HEX.frostBright);
          this.lastChargeTip = {
            title: `充能 ${state.charge}/${state.maxCharge}`,
            body: '每层充能使法术伤害+4%；满格超载就绪后，下张法术伤害×2并触发3塔免费齐射。',
          };
        }

        const rightBound = this.isPortrait ? 524 : UI_PANEL_X + UI_PANEL_W - 8;
        const defaultStartX = this.isPortrait ? 364 : UI_PANEL_X + 52;
        const labelRight = Math.ceil(this.chargeLabel.x + this.chargeLabel.width);
        const barStartX = overloadedReady
          ? Math.max(this.isPortrait ? 368 : 798, labelRight + 6)
          : defaultStartX;
        const maxBarW = this.isPortrait ? 156 : 158;
        const availW = Math.max(48, Math.min(maxBarW, rightBound - barStartX));
        const barRight = barStartX + availW;
        const maxCharge = Math.max(1, state.maxCharge);
        const isFull = overloadedReady || state.charge >= maxCharge;

        if (maxCharge <= 12) {
          this.chargeCountText.setVisible(false);
          const baseStep = this.isPortrait ? 13 : 15;
          const fitStep = Math.floor((availW + 2) / maxCharge);
          const pipStep = Math.max(4, Math.min(baseStep, fitStep));
          const pipW = Math.max(3, Math.min(this.isPortrait ? 10 : 12, pipStep - 2));
          for (let i = 0; i < maxCharge; i++) {
            const filled = i < state.charge;
            this.chargeGfx.fillStyle(
              filled ? (isFull ? THEME_NUM.emberYellow : THEME_NUM.frostMain) : THEME_NUM.bgMid,
              1,
            );
            this.chargeGfx.fillRect(barStartX + i * pipStep, pipY, pipW, 10);
          }
        } else {
          this.chargeCountText.setText(`${state.charge}/${maxCharge}`);
          this.chargeCountText.setColor(isFull ? THEME_HEX.emberYellow : THEME_HEX.frostBright);
          this.chargeCountText.setPosition(barRight, pipY - 1);
          this.chargeCountText.setVisible(true);

          const countReserve = Math.max(34, Math.ceil(this.chargeCountText.width) + 4);
          const gaugeW = Math.max(24, availW - countReserve);
          const ratio = Math.max(0, Math.min(1, state.charge / maxCharge));
          this.chargeGfx.fillStyle(THEME_NUM.bgDeepest, 1);
          this.chargeGfx.fillRect(barStartX, pipY, gaugeW, 10);
          const fillW = Math.round((gaugeW - 2) * ratio);
          if (fillW > 0) {
            this.chargeGfx.fillStyle(isFull ? THEME_NUM.emberYellow : THEME_NUM.frostMain, 1);
            this.chargeGfx.fillRect(barStartX + 1, pipY + 1, fillW, 8);
          }
          // Crisp segment dividers every 5 charge
          this.chargeGfx.fillStyle(THEME_NUM.bgDeepest, 0.85);
          for (let s = 5; s < maxCharge; s += 5) {
            const sx = barStartX + 1 + Math.round(((gaugeW - 2) * s) / maxCharge);
            this.chargeGfx.fillRect(sx, pipY + 1, 1, 8);
          }
          this.chargeGfx.lineStyle(1, isFull ? THEME_NUM.emberYellow : THEME_NUM.copperMid, 0.95);
          this.chargeGfx.strokeRect(barStartX, pipY, gaugeW, 10);
        }
      } else {
        this.chargeCountText.setVisible(false);
        this.lastChargeTip = null;
      }

      if (state.phase === 'build') {
        this.startWaveBtn.setLabel('开始波次');
        this.startWaveBtn.setDisabled(false);
      } else if (canCallEarly) {
        this.startWaveBtn.setLabel(this.isPortrait ? '提前召下波' : '召下一波[N]');
        this.startWaveBtn.setDisabled(false);
      } else {
        this.startWaveBtn.setLabel('波次进行中');
        this.startWaveBtn.setDisabled(true);
      }
      this.speedBtn.setLabel(`${speed}x`);
      if (state.phase !== 'wave') {
        this.pauseBtn.setLabel('暂停');
        this.pauseBtn.setDisabled(true);
      } else if (noPause) {
        this.pauseBtn.setLabel('禁暂停');
        this.pauseBtn.setDisabled(true);
      } else if (paused) {
        this.pauseBtn.setLabel('继续');
        this.pauseBtn.setDisabled(false);
      } else if (pauseRem !== null) {
        this.pauseBtn.setLabel(`暂停(${pauseRem})`);
        this.pauseBtn.setDisabled(pauseRem <= 0);
      } else {
        this.pauseBtn.setLabel('暂停');
        this.pauseBtn.setDisabled(false);
      }

      if (this.pileText) {
        this.pileText.setText(
          `抽${state.deck.drawPile.length} 弃${state.deck.discardPile.length} 耗${state.deck.exhausted.length}`,
        );
      } else {
        this.pileBtn.setLabel(
          `牌堆 抽${state.deck.drawPile.length}/弃${state.deck.discardPile.length}`,
        );
      }
    }

    if (sim) {
      this.syncWaveIntel(sim);
    }
  }

  private syncWaveIntel(sim: BattleSim): void {
    const st = sim.state;
    const targetIdx =
      st.phase === 'build'
        ? st.waveIndex
        : Math.min(st.totalWaves - 1, st.waveIndex + 1);
    const sig = `${st.phase}:${targetIdx}:${this.isPortrait ? 'P' : 'L'}`;
    if (sig === this.waveIntelSig) return;
    this.waveIntelSig = sig;

    this.waveIntelContainer.removeAll(true);
    const waveDef = sim.getWaveDef(targetIdx);
    if (!waveDef) return;

    const headerLabel =
      st.phase === 'build'
        ? `下波情报 · 第${targetIdx + 1}波`
        : targetIdx === st.waveIndex
          ? `当前第${targetIdx + 1}波`
          : `后续第${targetIdx + 1}波`;
    const modDef = st.battleModifierId
      ? this.config.battleModifiers.get(st.battleModifierId)
      : undefined;
    const modTag = modDef ? ` · 【${modDef.name}】` : '';
    const hdr = createPixelText(this.scene, 0, 0, `${headerLabel}${modTag}`, {
      size: this.isPortrait ? 12 : 10,
      color: modDef ? THEME_HEX.hexBright : THEME_HEX.emberYellow,
    });
    this.waveIntelContainer.add(hdr);

    const multiLane = sim.map.spawns.length > 1;
    const summary = new Map<EnemyId, { count: number; elite: boolean; lanes: Set<number> }>();
    for (const g of waveDef.groups) {
      const prev = summary.get(g.enemy);
      if (prev) {
        prev.count += g.count;
        prev.elite = prev.elite || Boolean(g.elite);
        prev.lanes.add(g.spawn + 1);
      } else {
        summary.set(g.enemy, {
          count: g.count,
          elite: Boolean(g.elite),
          lanes: new Set([g.spawn + 1]),
        });
      }
    }

    const entries = Array.from(summary.entries());
    if (this.isPortrait) {
      // 2-column compact horizontal grid inside 504px portrait info panel
      const maxShown = 4;
      entries.slice(0, maxShown).forEach(([eid, info], idx) => {
        const def = this.config.enemies.get(eid);
        if (!def) return;
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const ex = col * 252;
        const ey = 26 + row * 34;

        if (this.scene.textures.exists(def.spriteKey)) {
          const icon = this.scene.add
            .image(ex + 14, ey + 13, def.spriteKey, 0)
            .setOrigin(0.5, 0.5);
          icon.setScale(def.role === 'boss' || def.size >= 32 ? 0.9 : 1.5);
          this.waveIntelContainer.add(icon);
        }

        const tags: string[] = [];
        if (def.role === 'boss') tags.push('Boss');
        else if (info.elite || def.role === 'elite') tags.push('精英');
        if (def.abilities.some((ab) => ab.kind === 'flying')) tags.push('飞');
        if (def.armor > 0) tags.push('甲');
        const lanePrefix = multiLane
          ? `[路${Array.from(info.lanes).sort((a, b) => a - b).join('/')}] `
          : '';
        const traitStr = tags.length > 0 ? ` [${tags.join('/')}]` : '';
        this.waveIntelContainer.add(
          createPixelText(
            this.scene,
            ex + 34,
            ey + 6,
            `${lanePrefix}${def.name}×${info.count}${traitStr}`,
            {
              size: 11,
              color:
                def.role === 'boss' || info.elite
                  ? THEME_HEX.hpBright
                  : THEME_HEX.textPrimary,
            },
          ),
        );
      });

      const threats = collectWaveThreatLabels(waveDef, this.config);
      let footY = 98;
      if (entries.length > maxShown) {
        this.waveIntelContainer.add(
          createPixelText(this.scene, 0, footY, `另有 ${entries.length - maxShown} 种敌人…`, {
            size: 10,
            color: THEME_HEX.textSecondary,
          }),
        );
        footY += 16;
      }
      if (threats.length > 0) {
        this.waveIntelContainer.add(
          createPixelText(this.scene, 0, footY, `威胁技能: ${threats.join(' · ')}`, {
            size: 11,
            color: THEME_HEX.emberOrange,
            wordWrapWidth: 500,
            lineSpacing: 2,
          }),
        );
      }
      return;
    }

    let rowY = 24;
    let shown = 0;
    for (const [eid, info] of entries) {
      if (shown >= 3) break;
      const def = this.config.enemies.get(eid);
      if (!def) continue;

      if (this.scene.textures.exists(def.spriteKey)) {
        const icon = this.scene.add
          .image(14, rowY + 12, def.spriteKey, 0)
          .setOrigin(0.5, 0.5);
        icon.setScale(def.role === 'boss' || def.size >= 32 ? 0.9 : 1.5);
        this.waveIntelContainer.add(icon);
      }

      const tags: string[] = [];
      if (def.role === 'boss') tags.push('Boss');
      else if (info.elite || def.role === 'elite') tags.push('精英');
      if (def.abilities.some((ab) => ab.kind === 'flying')) tags.push('飞');
      if (def.armor > 0) tags.push('甲');
      const lanePrefix = multiLane
        ? `[路${Array.from(info.lanes).sort((a, b) => a - b).join('/')}] `
        : '';
      const traitStr = tags.length > 0 ? ` [${tags.join('/')}]` : '';

      const rowTxt = createPixelText(
        this.scene,
        34,
        rowY + 5,
        `${lanePrefix}${def.name}×${info.count}${traitStr}`,
        {
          size: 10,
          color:
            def.role === 'boss' || info.elite
              ? THEME_HEX.hpBright
              : THEME_HEX.textPrimary,
        },
      );
      this.waveIntelContainer.add(rowTxt);
      rowY += 28;
      shown += 1;
    }

    if (summary.size > 3) {
      this.waveIntelContainer.add(
        createPixelText(this.scene, 34, rowY, `另有 ${summary.size - 3} 种敌人…`, {
          size: 10,
          color: THEME_HEX.textSecondary,
        }),
      );
      rowY += 16;
    }

    const threats = collectWaveThreatLabels(waveDef, this.config);
    if (threats.length > 0) {
      this.waveIntelContainer.add(
        createPixelText(this.scene, 0, rowY + 2, `威胁技能: ${threats.join(' · ')}`, {
          size: 9,
          color: THEME_HEX.emberOrange,
          wordWrapWidth: UI_PANEL_W - 20,
          lineSpacing: 2,
        }),
      );
    }
  }

  flashRelic(sourceId: string): void {
    this.relicMap.get(sourceId)?.flash();
  }

  showError(msg: string): void {
    this.errorText.setText(msg);
    if (this.errorHideTimer) {
      this.errorHideTimer.remove(false);
    }
    this.errorHideTimer = this.scene.time.delayedCall(1500, () => {
      if (this.errorText.scene) this.errorText.setText('');
    });
  }

  destroy(): void {
    if (this.errorHideTimer) this.errorHideTimer.remove(false);
    this.container.destroy(true);
  }
}
