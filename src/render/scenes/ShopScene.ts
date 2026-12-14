import Phaser from 'phaser';
import { resolveCard } from '../../core/config/loadConfig';
import {
  recordCardOwned,
  recordCardSeen,
  recordConsumableSeen,
  recordRelicOwned,
  recordRelicSeen,
} from '../../core/meta/codex';
import { computeRunModifiers } from '../../core/run/runHooks';
import { getAppContext } from '../appContext';
import { UI_CARD_H, UI_CARD_W } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { CardPicker } from '../ui/CardPicker';
import { buildCardTooltipText, CardView } from '../ui/CardView';
import { showFirstVisitHint } from '../ui/FirstVisitHint';
import { Panel } from '../ui/Panel';
import { Toast } from '../ui/Toast';
import { Tooltip } from '../ui/Tooltip';
import { TopBar } from '../ui/TopBar';

export class ShopScene extends Phaser.Scene {
  private topBar: TopBar | null = null;
  private tooltip: Tooltip | null = null;
  private toastView: Toast | null = null;
  private hintBanner: Phaser.GameObjects.Container | null = null;
  private root: Phaser.GameObjects.Container | null = null;
  private picker: CardPicker | null = null;

  constructor() {
    super({ key: 'ShopScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'shop') {
      this.scene.start('RunMapScene');
      return;
    }

    ctx.audio.playBgm('bgm_map');
    const shop = rm.run.pending;
    ctx.commitProfile((p) => {
      const next = {
        ...p,
        codex: {
          ...p.codex,
          cardsSeen: [...p.codex.cardsSeen],
          relicsSeen: [...p.codex.relicsSeen],
        },
      };
      for (const c of shop.cards) recordCardSeen(next, c.card);
      for (const r of shop.relics) recordRelicSeen(next, r.relic);
      return next;
    });

    this.rebuildChrome();
    this.renderUi();

    bindLayoutModeChange(this, () => {
      this.picker?.destroy();
      this.picker = null;
      this.rebuildChrome();
      this.renderUi();
    });

    this.events.once('shutdown', () => {
      this.picker?.destroy();
      this.picker = null;
      this.root?.destroy(true);
      this.root = null;
      this.hintBanner?.destroy(true);
      this.hintBanner = null;
      this.topBar?.destroy();
      this.topBar = null;
      this.tooltip?.destroy();
      this.tooltip = null;
      this.toastView?.destroy();
      this.toastView = null;
    });
  }

  private rebuildChrome(): void {
    this.hintBanner?.destroy(true);
    this.topBar?.destroy();
    this.tooltip?.destroy();
    this.toastView?.destroy();
    this.topBar = new TopBar(this);
    this.tooltip = new Tooltip(this);
    this.toastView = new Toast(this);
    this.hintBanner = showFirstVisitHint(
      this,
      'shop',
      '补给站：除了买牌与遗物，花余烬【删牌】移除多余基础卡是构筑变强的核心技巧。',
      40,
    );
  }

  private renderUi(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'shop') {
      this.scene.start('RunMapScene');
      return;
    }
    const shop = rm.run.pending;
    const run = rm.run;
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;
    this.topBar?.refresh();

    root.add(
      createPixelText(this, m.isPortrait ? 16 : 28, m.contentY + 8, `雾中商栈 · 持有余烬 ${run.embers}`, {
        size: m.isPortrait ? 18 : 20,
        color: THEME_HEX.emberYellow,
      }),
    );

    const counter = this.add.graphics();
    if (m.isPortrait) {
      // Portrait vertical shelves: Cards (3+2) -> Relics (3) -> Consumables (3) -> Footer
      counter.fillStyle(THEME_NUM.parchmentMid, 0.9);
      counter.fillRect(14, m.contentY + 38, m.width - 28, 304);
      counter.lineStyle(2, THEME_NUM.copperMid, 0.9);
      counter.strokeRect(14, m.contentY + 38, m.width - 28, 304);

      counter.fillStyle(THEME_NUM.bgDark, 0.88);
      counter.fillRect(14, m.contentY + 352, m.width - 28, 198);
      counter.lineStyle(2, THEME_NUM.copperMid, 0.75);
      counter.strokeRect(14, m.contentY + 352, m.width - 28, 198);

      counter.fillStyle(THEME_NUM.bgDark, 0.88);
      counter.fillRect(14, m.contentY + 560, m.width - 28, 198);
      counter.lineStyle(2, THEME_NUM.copperMid, 0.75);
      counter.strokeRect(14, m.contentY + 560, m.width - 28, 198);
    } else {
      counter.fillStyle(THEME_NUM.parchmentMid, 0.9);
      counter.fillRect(28, m.contentY + 42, m.width - 56, 178);
      counter.lineStyle(2, THEME_NUM.copperMid, 0.9);
      counter.strokeRect(28, m.contentY + 42, m.width - 56, 178);

      counter.fillStyle(THEME_NUM.bgDark, 0.88);
      counter.fillRect(28, m.contentY + 230, m.width / 2 - 38, 198);
      counter.lineStyle(2, THEME_NUM.copperMid, 0.75);
      counter.strokeRect(28, m.contentY + 230, m.width / 2 - 38, 198);

      counter.fillStyle(THEME_NUM.bgDark, 0.88);
      counter.fillRect(m.width / 2 + 10, m.contentY + 230, m.width / 2 - 38, 198);
      counter.lineStyle(2, THEME_NUM.copperMid, 0.75);
      counter.strokeRect(m.width / 2 + 10, m.contentY + 230, m.width / 2 - 38, 198);
    }
    root.add(counter);

    root.add(
      createPixelText(this, m.isPortrait ? 24 : 40, m.contentY + (m.isPortrait ? 360 : 238), '遗物货架', {
        size: m.isPortrait ? 12 : 10,
        color: THEME_HEX.copperHighlight,
      }),
    );
    root.add(
      createPixelText(
        this,
        m.isPortrait ? 24 : m.width / 2 + 22,
        m.contentY + (m.isPortrait ? 568 : 238),
        '秘药货架',
        {
          size: m.isPortrait ? 12 : 10,
          color: THEME_HEX.frostBright,
        },
      ),
    );

    // 5 cards (landscape: 1x5, portrait: 3 top + 2 bottom centered)
    shop.cards.forEach((item, idx) => {
      let cx: number;
      let cy: number;
      if (m.isPortrait) {
        const row = idx < 3 ? 0 : 1;
        const col = idx < 3 ? idx : idx - 3;
        const rowCount = row === 0 ? 3 : shop.cards.length - 3;
        const gap = 36;
        const rowW = rowCount * UI_CARD_W + (rowCount - 1) * gap;
        cx = Math.round((m.width - rowW) / 2) + col * (UI_CARD_W + gap);
        cy = m.contentY + 48 + row * 146;
      } else {
        cx = 56 + idx * 176;
        cy = m.contentY + 52;
      }
      const canBuy = !item.sold && run.embers >= item.price;

      const cv = new CardView(this, cx, cy, {
        config: ctx.config,
        card: item.card,
        disabled: !canBuy,
        tooltip: this.tooltip ?? undefined,
        onClick: () => {
          // Tapping the card itself on mobile shows its full description cleanly
          const def = resolveCard(ctx.config, item.card);
          const name = def.isUpgraded ? `${def.name}+` : def.name;
          this.tooltip?.show(cx + UI_CARD_W / 2, cy, name, buildCardTooltipText(def.description, def.exhaust));
        },
      });
      root.add(cv);

      if (!item.sold && item.onSale) {
        const badge = this.add.rectangle(cx + 76, cy + 10, 34, 18, THEME_NUM.emberRed);
        badge.setRotation(-0.08);
        const bTxt = createPixelText(this, cx + 76, cy + 10, '5折', {
          size: 10,
          color: THEME_HEX.emberWhite,
          originX: 0.5,
          originY: 0.5,
        });
        root.add([badge, bTxt]);
      }

      root.add(
        new Button(this, cx, cy + UI_CARD_H + 6, {
          id: `shop.card.${idx}`,
          label: item.sold ? '已售' : `${item.price}烬`,
          width: UI_CARD_W,
          height: m.isPortrait ? 30 : 28,
          fontSize: 10,
          disabled: !canBuy,
          variant: canBuy ? 'primary' : 'secondary',
          onClick: () => {
            let ok = false;
            ctx.commitRun((mgr) => {
              ok = mgr.shopBuy({ card: idx }).ok;
            });
            if (ok) {
              ctx.commitProfile((p) => {
                const next = {
                  ...p,
                  codex: {
                    ...p.codex,
                    cardsSeen: [...p.codex.cardsSeen],
                    cardsOwned: [...p.codex.cardsOwned],
                  },
                };
                recordCardOwned(next, item.card);
                return next;
              });
              ctx.audio.playSfx('sfx_buy');
              this.renderUi();
            }
          },
        }),
      );
    });

    // Relics shelf
    const shelfCardW = m.isPortrait ? 158 : 134;
    const shelfGap = m.isPortrait ? 8 : 8;
    const shelfCardH = m.isPortrait ? 158 : 160;
    shop.relics.forEach((item, idx) => {
      const def = ctx.config.relics.get(item.relic);
      const rx = m.isPortrait ? 24 + idx * (shelfCardW + shelfGap) : 40 + idx * 142;
      const ry = m.contentY + (m.isPortrait ? 384 : 258);
      const canBuy = !item.sold && run.embers >= item.price;

      const cardPanel = new Panel(this, rx, ry, shelfCardW, shelfCardH, {
        bgColor: item.sold ? THEME_NUM.bgDeepest : THEME_NUM.bgMid,
        innerBorderColor: canBuy ? THEME_NUM.copperBright : THEME_NUM.copperDark,
      });
      root.add(cardPanel);

      if (def && this.textures.exists('relic_icons')) {
        const iconBox = this.add.graphics();
        const ibx = rx + Math.round((shelfCardW - 46) / 2);
        iconBox.fillStyle(THEME_NUM.bgDeepest, 1);
        iconBox.fillRect(ibx, ry + 10, 46, 42);
        iconBox.lineStyle(1, THEME_NUM.copperMid, 0.9);
        iconBox.strokeRect(ibx, ry + 10, 46, 42);
        const ic = this.add
          .image(rx + shelfCardW / 2, ry + 31, 'relic_icons', def.iconFrame)
          .setScale(2)
          .setOrigin(0.5, 0.5);
        if (item.sold) ic.setAlpha(0.35);
        root.add([iconBox, ic]);
      }

      root.add(
        createPixelText(this, rx + shelfCardW / 2, ry + 62, def?.name ?? item.relic, {
          size: m.isPortrait ? 11 : 10,
          color: item.sold ? THEME_HEX.textMuted : THEME_HEX.emberYellow,
          originX: 0.5,
        }),
      );
      root.add(
        createPixelText(
          this,
          rx + shelfCardW / 2,
          ry + 80,
          def ? (def.description.length > 22 ? `${def.description.slice(0, 21)}…` : def.description) : '',
          {
            size: 10,
            color: THEME_HEX.textSecondary,
            align: 'center',
            wordWrapWidth: shelfCardW - 14,
            originX: 0.5,
          },
        ),
      );

      root.add(
        new Button(this, rx + 8, ry + shelfCardH - 36, {
          id: `shop.relic.${idx}`,
          label: item.sold ? '已售' : `${item.price}烬`,
          width: shelfCardW - 16,
          height: m.isPortrait ? 30 : 26,
          fontSize: 10,
          disabled: !canBuy,
          variant: canBuy ? 'primary' : 'secondary',
          onClick: () => {
            let ok = false;
            ctx.commitRun((mgr) => {
              ok = mgr.shopBuy({ relic: idx }).ok;
            });
            if (ok) {
              ctx.commitProfile((p) => {
                const next = {
                  ...p,
                  codex: {
                    ...p.codex,
                    relicsSeen: [...p.codex.relicsSeen],
                    relicsOwned: [...p.codex.relicsOwned],
                  },
                };
                recordRelicOwned(next, item.relic);
                return next;
              });
              ctx.audio.playSfx('sfx_buy');
              this.renderUi();
            }
          },
        }),
      );
    });

    // Consumables shelf
    const hasSlot = run.consumables.some((c) => c === null);
    shop.consumables.forEach((item, idx) => {
      const def = ctx.config.consumables.get(item.id);
      const px = m.isPortrait ? 24 + idx * (shelfCardW + shelfGap) : m.width / 2 + 22 + idx * 142;
      const py = m.contentY + (m.isPortrait ? 592 : 258);
      const canBuy = !item.sold && run.embers >= item.price && hasSlot;

      const cardPanel = new Panel(this, px, py, shelfCardW, shelfCardH, {
        bgColor: item.sold ? THEME_NUM.bgDeepest : THEME_NUM.bgMid,
        innerBorderColor: canBuy ? THEME_NUM.frostMain : THEME_NUM.copperDark,
      });
      root.add(cardPanel);

      if (def && this.textures.exists('consumable_icons')) {
        const iconBox = this.add.graphics();
        const ibx = px + Math.round((shelfCardW - 46) / 2);
        iconBox.fillStyle(THEME_NUM.bgDeepest, 1);
        iconBox.fillRect(ibx, py + 10, 46, 42);
        iconBox.lineStyle(1, THEME_NUM.copperMid, 0.9);
        iconBox.strokeRect(ibx, py + 10, 46, 42);
        const ic = this.add
          .image(px + shelfCardW / 2, py + 31, 'consumable_icons', def.iconFrame)
          .setScale(2)
          .setOrigin(0.5, 0.5);
        if (item.sold) ic.setAlpha(0.35);
        root.add([iconBox, ic]);
      }

      root.add(
        createPixelText(this, px + shelfCardW / 2, py + 62, def?.name ?? item.id, {
          size: m.isPortrait ? 11 : 10,
          color: item.sold ? THEME_HEX.textMuted : THEME_HEX.frostBright,
          originX: 0.5,
        }),
      );
      root.add(
        createPixelText(
          this,
          px + shelfCardW / 2,
          py + 80,
          def ? (def.description.length > 22 ? `${def.description.slice(0, 21)}…` : def.description) : '',
          {
            size: 10,
            color: THEME_HEX.textSecondary,
            align: 'center',
            wordWrapWidth: shelfCardW - 14,
            originX: 0.5,
          },
        ),
      );

      root.add(
        new Button(this, px + 8, py + shelfCardH - 36, {
          id: `shop.consumable.${idx}`,
          label: item.sold ? '已售' : `${item.price}烬`,
          width: shelfCardW - 16,
          height: m.isPortrait ? 30 : 26,
          fontSize: 10,
          disabled: !canBuy,
          variant: canBuy ? 'primary' : 'secondary',
          onClick: () => {
            let ok = false;
            ctx.commitRun((mgr) => {
              ok = mgr.shopBuy({ consumable: idx }).ok;
            });
            if (ok) {
              ctx.commitProfile((p) => {
                const next = {
                  ...p,
                  codex: { ...p.codex, consumables: [...p.codex.consumables] },
                };
                recordConsumableSeen(next, item.id);
                return next;
              });
              ctx.audio.playSfx('sfx_buy');
              this.renderUi();
            }
          },
        }),
      );
    });

    // Bottom remove card + leave buttons
    const mods = computeRunModifiers(ctx.config, run);
    const removePrice = Math.round(
      (ctx.config.balance.run.shop.removeBase +
        run.removeCount * ctx.config.balance.run.shop.removeStep) *
        mods.shopPriceMul,
    );
    const canRemove = !shop.removeUsed && run.embers >= removePrice && run.deck.length > 0;
    const footerY = m.height - (m.isPortrait ? 66 : 54);
    const footerH = m.isPortrait ? 46 : 36;
    root.add(
      new Button(this, m.isPortrait ? 16 : 36, footerY, {
        id: 'shop.remove',
        label: shop.removeUsed ? '删卡服务(已用)' : `移除 1 张卡牌 (${removePrice}烬)`,
        width: m.isPortrait ? 288 : 310,
        height: footerH,
        fontSize: m.isPortrait ? 12 : 10,
        disabled: !canRemove,
        variant: 'danger',
        onClick: () => {
          this.picker = new CardPicker(this, {
            config: ctx.config,
            title: '选择要永久移除的卡牌',
            deck: run.deck,
            count: 1,
            onConfirm: (indices) => {
              this.picker = null;
              const idx = indices[0];
              if (idx === undefined) return;
              ctx.commitRun((mgr) => mgr.shopRemove(idx));
              ctx.audio.playSfx('sfx_buy');
              this.renderUi();
            },
            onCancel: () => {
              this.picker = null;
            },
          });
        },
      }),
    );

    root.add(
      new Button(this, m.width - (m.isPortrait ? 216 : 216), footerY, {
        id: 'shop.leave',
        label: '离开商栈',
        width: m.isPortrait ? 200 : 180,
        height: footerH,
        fontSize: m.isPortrait ? 13 : 10,
        variant: 'primary',
        onClick: () => {
          ctx.commitRun((mgr) => mgr.leaveNode());
          if (ctx.flow.can('NODE_DONE')) ctx.flow.send('NODE_DONE');
          this.scene.start('RunMapScene');
        },
      }),
    );
  }
}
