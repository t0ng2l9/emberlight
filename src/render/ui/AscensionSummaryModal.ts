import Phaser from 'phaser';
import {
  type AscensionSummaryCategory,
  getAscensionTierList,
  summarizeAscensionModifiers,
} from '../../core/meta/ascension';
import { getAppContext } from '../appContext';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { Button } from './Button';
import { Panel } from './Panel';
import { ScrollList } from './ScrollList';

const CATEGORY_LABEL: Readonly<Record<AscensionSummaryCategory, { title: string; color: string }>> = {
  combat: { title: '数值底盘', color: THEME_HEX.emberOrange },
  light: { title: '光雾压迫', color: THEME_HEX.frostMain },
  economy: { title: '经济牌组', color: THEME_HEX.emberYellow },
  rule: { title: '规则门槛', color: THEME_HEX.emberRed },
};

export class AscensionSummaryModal extends Phaser.GameObjects.Container {
  private readonly scrollList: ScrollList;
  private readonly onEsc: () => void;

  constructor(scene: Phaser.Scene, selectedLevel: number, maxUnlockedLevel: number) {
    super(scene, 0, 0);
    addToUiLayer(scene, this);
    this.setDepth(DEPTH.OVERLAY + 20);

    const ctx = getAppContext(scene);
    const m = getUiMetrics(scene);

    const backdrop = scene.add
      .rectangle(m.width / 2, m.height / 2, m.width, m.height, THEME_NUM.bgDeepest, 0.84)
      .setInteractive();
    backdrop.on('pointerdown', () => this.close());

    const w = m.isPortrait ? m.width - 24 : 740;
    const h = m.isPortrait ? Math.min(720, m.height - 96) : 448;
    const px = Math.round((m.width - w) / 2);
    const py = Math.round((m.height - h) / 2);

    const panel = new Panel(scene, px, py, w, h, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.copperMid,
    });
    const panelBlocker = scene.add
      .rectangle(px + w / 2, py + h / 2, w, h, 0x000000, 0)
      .setInteractive();
    panelBlocker.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
    });

    const headerTitle =
      selectedLevel === 0
        ? '余烬誓约总览 · 标准难度 (誓约 0)'
        : `余烬誓约累计总览 · 誓约 ${selectedLevel}（1~${selectedLevel} 级全部叠加）`;
    const title = createPixelText(scene, px + 18, py + 14, headerTitle, {
      size: m.isPortrait ? 14 : 16,
      color: THEME_HEX.emberYellow,
      wordWrapWidth: w - 36,
    });

    const summaryEntries = summarizeAscensionModifiers(ctx.config, selectedLevel);
    const summaryBoxY = py + (m.isPortrait ? 44 : 42);
    const summaryBoxH = selectedLevel === 0 ? 44 : m.isPortrait ? 132 : 94;
    const summaryGfx = scene.add.graphics();
    summaryGfx.fillStyle(THEME_NUM.bgDeepest, 0.94);
    summaryGfx.fillRect(px + 16, summaryBoxY, w - 32, summaryBoxH);
    summaryGfx.lineStyle(1, THEME_NUM.copperMid, 0.8);
    summaryGfx.strokeRect(px + 16, summaryBoxY, w - 32, summaryBoxH);

    const summaryNodes: Phaser.GameObjects.GameObject[] = [summaryGfx];
    if (selectedLevel === 0) {
      summaryNodes.push(
        createPixelText(scene, px + 26, summaryBoxY + 14, '当前未启用任何誓约惩罚。获胜可解锁更高誓约等级。', {
          size: 12,
          color: THEME_HEX.textSecondary,
          wordWrapWidth: w - 52,
        }),
      );
    } else {
      const order: AscensionSummaryCategory[] = ['combat', 'light', 'economy', 'rule'];
      let sy = summaryBoxY + 8;
      for (const cat of order) {
        const group = summaryEntries.filter((e) => e.category === cat);
        if (group.length === 0) continue;
        const meta = CATEGORY_LABEL[cat];
        const lineText = `${meta.title}：${group.map((g) => g.label).join(' · ')}`;
        const txt = createPixelText(scene, px + 24, sy, lineText, {
          size: m.isPortrait ? 11 : 10,
          color: meta.color,
          wordWrapWidth: w - 48,
          lineSpacing: 2,
        });
        summaryNodes.push(txt);
        sy += Math.max(18, Math.ceil(txt.height) + 4);
      }
    }

    const listTop = summaryBoxY + summaryBoxH + 10;
    const footerH = 50;
    const listH = Math.max(120, h - (listTop - py) - footerH);
    this.scrollList = new ScrollList(scene, px + 16, listTop, w - 32, listH);

    const tiers = getAscensionTierList(ctx.config, selectedLevel);
    const rowW = w - 64;
    let curY = 4;
    for (const tier of tiers) {
      const unlocked = tier.level <= maxUnlockedLevel;
      const isCurrent = tier.level === selectedLevel;
      const rowH = m.isPortrait ? 38 : 30;
      const rowGfx = scene.add.graphics();
      rowGfx.fillStyle(
        isCurrent ? THEME_NUM.copperDark : tier.active ? THEME_NUM.bgMid : THEME_NUM.bgDeepest,
        tier.active ? 0.96 : 0.72,
      );
      rowGfx.fillRect(0, curY, rowW, rowH - 3);
      if (tier.active) {
        rowGfx.lineStyle(1, isCurrent ? THEME_NUM.emberYellow : THEME_NUM.copperMid, 0.9);
        rowGfx.strokeRect(0, curY, rowW, rowH - 3);
      }

      const tagText = tier.active ? '生效' : unlocked ? '未选' : '未解锁';
      const tagColor = tier.active
        ? THEME_HEX.emberYellow
        : unlocked
          ? THEME_HEX.textSecondary
          : THEME_HEX.emberRed;
      const lvlTxt = createPixelText(scene, 8, curY + 7, `A${tier.level}`, {
        size: 12,
        color: tier.active ? THEME_HEX.emberYellow : THEME_HEX.textMuted,
      });
      const badgeTxt = createPixelText(scene, 42, curY + 8, `[${tagText}]`, {
        size: 10,
        color: tagColor,
      });
      const descTxt = createPixelText(scene, 96, curY + 7, tier.description, {
        size: m.isPortrait ? 11 : 11,
        color: tier.active ? THEME_HEX.textPrimary : THEME_HEX.textMuted,
        wordWrapWidth: rowW - 104,
        lineSpacing: 2,
      });
      const actualH = Math.max(rowH, Math.ceil(descTxt.height) + 14);
      if (actualH > rowH) {
        rowGfx.clear();
        rowGfx.fillStyle(
          isCurrent ? THEME_NUM.copperDark : tier.active ? THEME_NUM.bgMid : THEME_NUM.bgDeepest,
          tier.active ? 0.96 : 0.72,
        );
        rowGfx.fillRect(0, curY, rowW, actualH - 3);
        if (tier.active) {
          rowGfx.lineStyle(1, isCurrent ? THEME_NUM.emberYellow : THEME_NUM.copperMid, 0.9);
          rowGfx.strokeRect(0, curY, rowW, actualH - 3);
        }
      }
      this.scrollList.content.add([rowGfx, lvlTxt, badgeTxt, descTxt]);
      curY += actualH;
    }
    this.scrollList.setContentHeight(curY + 8);

    const closeBtn = new Button(scene, Math.round(px + (w - 132) / 2), py + h - 42, {
      id: 'ascension.modal.close',
      label: '关闭',
      width: 132,
      height: 32,
      fontSize: 13,
      variant: 'primary',
      onClick: () => this.close(),
    });

    this.add([backdrop, panel, panelBlocker, title, ...summaryNodes, this.scrollList, closeBtn]);
    scene.add.existing(this);

    this.onEsc = () => this.close();
    scene.input.keyboard?.once('keydown-ESC', this.onEsc);
  }

  close(): void {
    if (!this.scene) return;
    this.scene.input.keyboard?.off('keydown-ESC', this.onEsc);
    this.destroy(true);
  }
}
