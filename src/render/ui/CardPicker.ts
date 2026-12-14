import Phaser from 'phaser';
import { type GameConfig, resolveCard } from '../../core/config/loadConfig';
import type { CardInstance } from '../../core/types';
import { DEPTH, UI_CARD_H, UI_CARD_W } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { Button } from './Button';
import { buildCardTooltipText, CardView } from './CardView';
import { Panel } from './Panel';
import { ScrollList } from './ScrollList';
import { Tooltip } from './Tooltip';

export interface CardPickerOptions {
  config: GameConfig;
  title: string;
  deck: readonly CardInstance[];
  count: number;
  filter?: (card: CardInstance, index: number) => boolean;
  onConfirm: (selectedIndices: number[]) => void;
  onCancel?: () => void;
}

export class CardPicker extends Phaser.GameObjects.Container {
  private readonly tooltip: Tooltip;
  private readonly selected = new Set<number>();
  private readonly views = new Map<number, CardView>();
  private readonly confirmBtn: Button;
  private readonly pickCount: number;
  private readonly detailText: Phaser.GameObjects.Text | null = null;
  private readonly configRef: GameConfig;
  private readonly deckRef: readonly CardInstance[];

  constructor(scene: Phaser.Scene, opts: CardPickerOptions) {
    super(scene, 0, 0);
    addToUiLayer(scene, this);
    this.setDepth(DEPTH.OVERLAY + 30);
    this.pickCount = Math.max(1, opts.count);
    this.configRef = opts.config;
    this.deckRef = opts.deck;

    const m = getUiMetrics(scene);
    const backdrop = scene.add
      .rectangle(m.width / 2, m.height / 2, m.width, m.height, THEME_NUM.bgDeepest, 0.84)
      .setInteractive();

    const w = m.isPortrait ? m.width - 24 : 880;
    const h = m.isPortrait ? m.height - 80 : 472;
    const px = Math.round((m.width - w) / 2);
    const py = Math.round((m.height - h) / 2);

    const panel = new Panel(scene, px, py, w, h, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.emberOrange,
    });

    const titleTxt = createPixelText(scene, px + 18, py + 14, `${opts.title}（选 ${this.pickCount} 张）`, {
      size: m.isPortrait ? 16 : 20,
      color: THEME_HEX.emberYellow,
    });

    this.tooltip = new Tooltip(scene);
    const footerH = m.isPortrait ? 104 : 60;
    const scroll = new ScrollList(scene, px + 14, py + 48, w - 28, h - 48 - footerH);

    const eligible: Array<{ card: CardInstance; deckIndex: number }> = [];
    opts.deck.forEach((card, deckIndex) => {
      if (!opts.filter || opts.filter(card, deckIndex)) {
        eligible.push({ card, deckIndex });
      }
    });

    const perRow = m.isPortrait ? 4 : 8;
    const gapX = m.isPortrait ? 12 : 8;
    const tapAllowed = (ptr: Phaser.Input.Pointer): boolean =>
      scroll.isPointerInside(ptr) && !scroll.wasRecentlyDragged();

    eligible.forEach((entry, displayIdx) => {
      const cx = 8 + (displayIdx % perRow) * (UI_CARD_W + gapX);
      const cy = 8 + Math.floor(displayIdx / perRow) * (UI_CARD_H + 12);
      const view = new CardView(scene, cx, cy, {
        id: `picker.card.${displayIdx}`,
        config: opts.config,
        card: entry.card,
        tooltip: this.tooltip,
        tapOnUp: true,
        isTapAllowed: tapAllowed,
        onClick: () => this.toggleSelect(entry.deckIndex),
      });
      this.views.set(entry.deckIndex, view);
      scroll.content.add(view);
    });

    const rows = Math.ceil(eligible.length / perRow);
    scroll.setContentHeight(rows * (UI_CARD_H + 12) + 16);

    const children: Phaser.GameObjects.GameObject[] = [backdrop, panel, titleTxt, scroll];

    if (m.isPortrait) {
      this.detailText = createPixelText(scene, px + 18, py + h - 98, '轻点上方卡牌查看说明并勾选', {
        size: 11,
        color: THEME_HEX.textSecondary,
        wordWrapWidth: w - 36,
      });
      children.push(this.detailText);
    }

    const btnW = m.isPortrait ? 160 : 120;
    const btnH = m.isPortrait ? 40 : 32;
    const btnY = py + h - btnH - 14;

    this.confirmBtn = new Button(scene, px + w - btnW * 2 - 30, btnY, {
      id: 'picker.confirm',
      label: '确认',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 13 : 10,
      disabled: true,
      variant: 'primary',
      onClick: () => {
        const picked = Array.from(this.selected);
        this.destroy();
        opts.onConfirm(picked);
      },
    });

    const cancelBtn = new Button(scene, px + w - btnW - 18, btnY, {
      id: 'picker.cancel',
      label: '取消',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 13 : 10,
      onClick: () => {
        this.destroy();
        opts.onCancel?.();
      },
    });

    children.push(this.confirmBtn, cancelBtn);
    this.add(children);
    scene.add.existing(this);
  }

  private toggleSelect(deckIndex: number): void {
    if (this.selected.has(deckIndex)) {
      this.selected.delete(deckIndex);
      this.views.get(deckIndex)?.setSelected(false);
    } else {
      if (this.pickCount === 1 && this.selected.size >= 1) {
        const prev = Array.from(this.selected)[0]!;
        this.selected.delete(prev);
        this.views.get(prev)?.setSelected(false);
      }
      if (this.selected.size < this.pickCount) {
        this.selected.add(deckIndex);
        this.views.get(deckIndex)?.setSelected(true);
      }
    }
    if (this.detailText) {
      const card = this.deckRef[deckIndex];
      if (card) {
        const def = resolveCard(this.configRef, card);
        const name = def.isUpgraded ? `${def.name}+` : def.name;
        this.detailText.setText(
          `【${name}】${buildCardTooltipText(def.description, def.exhaust).replace(/\n/g, ' · ')}`,
        );
        this.detailText.setColor(THEME_HEX.emberYellow);
      }
    }
    this.confirmBtn.setDisabled(this.selected.size !== this.pickCount);
  }

  override destroy(fromScene?: boolean): void {
    this.tooltip.destroy();
    super.destroy(fromScene);
  }
}
