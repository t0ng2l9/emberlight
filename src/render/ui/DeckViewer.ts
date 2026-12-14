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

export interface DeckViewerOptions {
  config: GameConfig;
  title?: string;
  cards?: CardInstance[];
  battlePiles?: {
    drawPile: CardInstance[];
    discardPile: CardInstance[];
    exhausted: CardInstance[];
  };
  onClose?: () => void;
}

export class DeckViewer extends Phaser.GameObjects.Container {
  private readonly tooltip: Tooltip;
  private readonly scrollList: ScrollList;

  constructor(scene: Phaser.Scene, opts: DeckViewerOptions) {
    super(scene, 0, 0);
    addToUiLayer(scene, this);
    this.setDepth(DEPTH.OVERLAY + 10);

    const m = getUiMetrics(scene);
    const backdrop = scene.add
      .rectangle(m.width / 2, m.height / 2, m.width, m.height, THEME_NUM.bgDeepest, 0.82)
      .setInteractive();

    const w = m.isPortrait ? m.width - 24 : 880;
    const h = m.isPortrait ? m.height - 96 : 464;
    const px = Math.round((m.width - w) / 2);
    const py = Math.round((m.height - h) / 2);

    const panel = new Panel(scene, px, py, w, h, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.copperMid,
    });

    const title = createPixelText(scene, px + 20, py + 14, opts.title ?? '牌组总览', {
      size: 20,
      color: THEME_HEX.emberYellow,
    });

    this.tooltip = new Tooltip(scene);
    const footerH = m.isPortrait ? 58 : 54;
    this.scrollList = new ScrollList(scene, px + 14, py + 48, w - 28, h - 48 - footerH);

    const showCardTapTip = (card: CardInstance): void => {
      const def = resolveCard(opts.config, card);
      const tStr = def.isUpgraded ? `${def.name}+` : def.name;
      this.tooltip.show(
        px + 18,
        py + h - footerH - 8,
        tStr,
        buildCardTooltipText(def.description, def.exhaust),
      );
    };

    const tapAllowed = (ptr: Phaser.Input.Pointer): boolean =>
      this.scrollList.isPointerInside(ptr) && !this.scrollList.wasRecentlyDragged();

    if (opts.battlePiles) {
      const sortedDraw = [...opts.battlePiles.drawPile].sort((a, b) =>
        resolveCard(opts.config, a).name.localeCompare(resolveCard(opts.config, b).name, 'zh-CN'),
      );

      if (m.isPortrait) {
        // Vertically stacked sections (4 cards per row) in portrait
        const sections: Array<{ label: string; cards: CardInstance[] }> = [
          { label: `抽牌堆 (${sortedDraw.length})`, cards: sortedDraw },
          { label: `弃牌堆 (${opts.battlePiles.discardPile.length})`, cards: opts.battlePiles.discardPile },
          { label: `消耗堆 (${opts.battlePiles.exhausted.length})`, cards: opts.battlePiles.exhausted },
        ];
        const perRow = 4;
        const stepX = UI_CARD_W + 12;
        let curY = 8;
        for (const sec of sections) {
          this.scrollList.content.add(
            createPixelText(scene, 8, curY, sec.label, {
              size: 12,
              color: THEME_HEX.frostMain,
            }),
          );
          curY += 24;
          if (sec.cards.length === 0) {
            this.scrollList.content.add(
              createPixelText(scene, 14, curY, '（空）', {
                size: 11,
                color: THEME_HEX.textMuted,
              }),
            );
            curY += 28;
          } else {
            sec.cards.forEach((c, idx) => {
              const cx = 8 + (idx % perRow) * stepX;
              const cy = curY + Math.floor(idx / perRow) * (UI_CARD_H + 10);
              const view = new CardView(scene, cx, cy, {
                config: opts.config,
                card: c,
                tooltip: this.tooltip,
                tapOnUp: true,
                isTapAllowed: tapAllowed,
                onClick: () => showCardTapTip(c),
              });
              this.scrollList.content.add(view);
            });
            curY += Math.ceil(sec.cards.length / perRow) * (UI_CARD_H + 10) + 12;
          }
        }
        this.scrollList.setContentHeight(curY + 12);
      } else {
        const cols: Array<{ label: string; cards: CardInstance[]; x: number }> = [
          { label: `抽牌堆 (${sortedDraw.length})`, cards: sortedDraw, x: 8 },
          {
            label: `弃牌堆 (${opts.battlePiles.discardPile.length})`,
            cards: opts.battlePiles.discardPile,
            x: 282,
          },
          {
            label: `消耗堆 (${opts.battlePiles.exhausted.length})`,
            cards: opts.battlePiles.exhausted,
            x: 556,
          },
        ];
        let maxH = 0;
        for (const col of cols) {
          const hdr = createPixelText(scene, col.x, 4, col.label, {
            size: 10,
            color: THEME_HEX.frostMain,
          });
          this.scrollList.content.add(hdr);
          col.cards.forEach((c, idx) => {
            const cx = col.x + (idx % 2) * (UI_CARD_W + 12);
            const cy = 28 + Math.floor(idx / 2) * (UI_CARD_H + 12);
            const view = new CardView(scene, cx, cy, {
              config: opts.config,
              card: c,
              tooltip: this.tooltip,
              tapOnUp: true,
              isTapAllowed: tapAllowed,
              onClick: () => showCardTapTip(c),
            });
            this.scrollList.content.add(view);
            maxH = Math.max(maxH, cy + UI_CARD_H + 16);
          });
        }
        this.scrollList.setContentHeight(maxH);
      }
    } else {
      const cards = opts.cards ?? [];
      const perRow = m.isPortrait ? 4 : 8;
      const gapX = m.isPortrait ? 12 : 8;
      cards.forEach((c, idx) => {
        const cx = 8 + (idx % perRow) * (UI_CARD_W + gapX);
        const cy = 8 + Math.floor(idx / perRow) * (UI_CARD_H + 12);
        const view = new CardView(scene, cx, cy, {
          config: opts.config,
          card: c,
          tooltip: this.tooltip,
          tapOnUp: true,
          isTapAllowed: tapAllowed,
          onClick: () => showCardTapTip(c),
        });
        this.scrollList.content.add(view);
      });
      const rows = Math.ceil(cards.length / perRow);
      this.scrollList.setContentHeight(rows * (UI_CARD_H + 12) + 16);
    }

    const closeW = m.isPortrait ? 140 : 112;
    const closeH = m.isPortrait ? 38 : 30;
    const closeBtn = new Button(scene, px + w - closeW - 18, py + h - closeH - 12, {
      id: 'deck.close',
      label: '关闭',
      width: closeW,
      height: closeH,
      fontSize: m.isPortrait ? 12 : 10,
      onClick: () => {
        this.destroy();
        opts.onClose?.();
      },
    });

    this.add([backdrop, panel, title, this.scrollList, closeBtn]);
    scene.add.existing(this);
  }

  override destroy(fromScene?: boolean): void {
    this.tooltip.destroy();
    super.destroy(fromScene);
  }
}
