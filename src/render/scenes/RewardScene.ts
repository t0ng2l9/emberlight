import Phaser from 'phaser';
import {
  recordCardOwned,
  recordCardSeen,
  recordConsumableSeen,
  recordRelicOwned,
  recordRelicSeen,
} from '../../core/meta/codex';
import { ARCHETYPE_META, inferCardArchetypes } from '../../core/run/archetypes';
import type { CardInstance, RelicRarity } from '../../core/types';
import { getAppContext } from '../appContext';
import { UI_CARD_H, UI_CARD_W } from '../layout';
import { PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics, getUiPointerPos } from '../uiCamera';
import { Button } from '../ui/Button';
import { CardView } from '../ui/CardView';
import { showFirstVisitHint } from '../ui/FirstVisitHint';
import { Panel } from '../ui/Panel';
import { Toast } from '../ui/Toast';
import { Tooltip } from '../ui/Tooltip';
import { TopBar } from '../ui/TopBar';

const RELIC_RARITY_LABELS: Readonly<Record<RelicRarity, string>> = {
  starter: '初始遗物',
  common: '普通遗物',
  uncommon: '精良遗物',
  rare: '稀有遗物',
  shop: '商店遗物',
  boss: 'Boss 遗物',
  forbidden: '禁忌遗物',
};

export class RewardScene extends Phaser.Scene {
  private topBar: TopBar | null = null;
  private tooltip: Tooltip | null = null;
  private toastView: Toast | null = null;
  private hintBanner: Phaser.GameObjects.Container | null = null;
  private root: Phaser.GameObjects.Container | null = null;

  constructor() {
    super({ key: 'RewardScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'reward') {
      this.scene.start('RunMapScene');
      return;
    }

    ctx.audio.playBgm('bgm_map');
    const pending = rm.run.pending;
    ctx.commitProfile((p) => {
      const next = {
        ...p,
        codex: {
          ...p.codex,
          cardsSeen: [...p.codex.cardsSeen],
          relicsSeen: [...p.codex.relicsSeen],
        },
      };
      for (const c of pending.cards) recordCardSeen(next, c);
      for (const r of pending.relics) recordRelicSeen(next, r);
      return next;
    });

    this.rebuildChrome();
    this.renderUi();

    bindLayoutModeChange(this, () => {
      this.rebuildChrome();
      this.renderUi();
    });

    this.events.once('shutdown', () => {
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
      'reward',
      '战利品：卡组并非越多越好，遇到不契合流派的牌可直接点【跳过】保持抽牌流畅。',
      40,
    );
  }

  private renderUi(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'reward') {
      this.scene.start('RunMapScene');
      return;
    }
    const reward = rm.run.pending;
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;
    this.topBar?.refresh();

    const cx = Math.round(m.width / 2);
    root.add(
      createPixelText(this, cx, m.contentY + (m.isPortrait ? 18 : 14), '战利品奖励', {
        size: 20,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
      }),
    );

    if (m.isPortrait) {
      // Portrait vertical flow: top reward panel (embers, consumable, readable relic choices) + cards + skip + continue
      const panelX = 16;
      const panelW = m.width - 32;
      const panelY = m.contentY + 56;
      const colW = Math.floor((panelW - 36) / 2);
      const panelChildren: Phaser.GameObjects.GameObject[] = [];

      let curY = panelY + 12;
      const row1Y = curY;

      panelChildren.push(
        new Button(this, panelX + 12, row1Y, {
          id: 'reward.embers',
          label: reward.claimed.embers ? '余烬(已领)' : `余烬 +${reward.embers}`,
          width: colW,
          height: 44,
          fontSize: 13,
          disabled: reward.claimed.embers,
          variant: 'primary',
          onClick: () => {
            this.tooltip?.hide();
            ctx.commitRun((mgr) => mgr.claimReward('embers'));
            ctx.audio.playSfx('sfx_gold');
            this.flyIconToTopBar(panelX + 12 + colW / 2, row1Y + 22, 'ui_icons', 3);
            this.renderUi();
          },
        }),
      );

      curY += 52;
      if (reward.consumable) {
        const cDef = ctx.config.consumables.get(reward.consumable);
        const slotsFull = !rm.run.consumables.some((c) => c === null);
        const consX = panelX + 12 + colW + 12;
        panelChildren.push(
          new Button(this, consX, row1Y, {
            id: 'reward.consumable',
            label: reward.claimed.consumable
              ? '秘药(已领)'
              : slotsFull
                ? `${cDef?.name ?? '秘药'}(槽满)`
                : `秘药:${cDef?.name ?? ''}`,
            width: colW,
            height: 44,
            fontSize: 12,
            disabled: reward.claimed.consumable || slotsFull,
            bgColor: PALETTE_NUM.teal,
            ...this.bindHoverTip(
              cDef ? `秘药 · ${cDef.name}` : '秘药',
              cDef?.description ?? '',
            ),
            onClick: () => {
              this.tooltip?.hide();
              const cid = reward.consumable!;
              let ok = false;
              ctx.commitRun((mgr) => {
                ok = mgr.claimReward('consumable').ok;
              });
              if (ok) {
                ctx.commitProfile((prof) => {
                  const next = {
                    ...prof,
                    codex: { ...prof.codex, consumables: [...prof.codex.consumables] },
                  };
                  recordConsumableSeen(next, cid);
                  return next;
                });
                ctx.audio.playSfx('sfx_reward');
                this.renderUi();
              }
            },
          }),
        );
        if (slotsFull && !reward.claimed.consumable) {
          panelChildren.push(
            new Button(this, consX, curY, {
              id: 'reward.discardSlot0',
              label: '丢弃槽1秘药',
              width: colW,
              height: 34,
              fontSize: 12,
              variant: 'danger',
              onClick: () => {
                this.tooltip?.hide();
                ctx.commitRun((mgr) => mgr.discardConsumable(0));
                this.renderUi();
              },
            }),
          );
          curY += 42;
        }
      }

      if (reward.relics.length > 0) {
        if (reward.relics.length >= 2) {
          curY += 4;
          panelChildren.push(
            createPixelText(this, panelX + 14, curY, '✦ Boss 遗物三选一（点击选取）', {
              size: 11,
              color: THEME_HEX.emberYellow,
            }),
          );
          curY += 20;
        } else {
          curY += 2;
        }

        const rowX = panelX + 12;
        const rowW = panelW - 24;
        const rowH = 56;
        const btnW = 108;

        reward.relics.forEach((rid, rIdx) => {
          const rDef = ctx.config.relics.get(rid);
          const ry = curY;
          const rarityLabel = rDef ? (RELIC_RARITY_LABELS[rDef.rarity] ?? rDef.rarity) : '';
          const tipTitle = rDef ? `${rDef.name} [${rarityLabel}]` : rid;
          const tipBody = rDef?.description ?? '';

          const rowBg = this.add.graphics();
          rowBg.fillStyle(THEME_NUM.bgDeepest, 0.9);
          rowBg.fillRect(rowX, ry, rowW, rowH);
          rowBg.lineStyle(1, reward.claimed.relic ? THEME_NUM.copperMid : PALETTE_NUM.purple, 0.85);
          rowBg.strokeRect(rowX, ry, rowW, rowH);
          panelChildren.push(rowBg);

          if (rDef && this.textures.exists('relic_icons')) {
            panelChildren.push(
              this.add.image(rowX + 22, ry + Math.round(rowH / 2), 'relic_icons', rDef.iconFrame).setScale(2),
            );
          }

          panelChildren.push(
            createPixelText(this, rowX + 44, ry + 5, rDef ? `${rDef.name}` : rid, {
              size: 12,
              color: reward.claimed.relic ? THEME_HEX.textMuted : THEME_HEX.emberYellow,
            }),
          );
          panelChildren.push(
            createPixelText(this, rowX + 44, ry + 22, rDef?.description ?? '', {
              size: 10,
              color: reward.claimed.relic ? THEME_HEX.textMuted : THEME_HEX.textPrimary,
              wordWrapWidth: rowW - btnW - 60,
              lineSpacing: 2,
            }),
          );

          const infoHitW = rowW - btnW - 12;
          const infoHit = this.add
            .rectangle(rowX + infoHitW / 2, ry + rowH / 2, infoHitW, rowH, 0x000000, 0)
            .setInteractive();
          infoHit.on('pointerover', (ptr: Phaser.Input.Pointer) => {
            if (!this.tooltip) return;
            const p = getUiPointerPos(this, ptr);
            this.tooltip.show(p.x, p.y, tipTitle, tipBody);
          });
          infoHit.on('pointerout', () => this.tooltip?.hide());
          infoHit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
            if (!this.tooltip) return;
            const p = getUiPointerPos(this, ptr);
            this.tooltip.show(p.x, p.y, tipTitle, tipBody);
          });
          panelChildren.push(infoHit);

          panelChildren.push(
            new Button(this, rowX + rowW - btnW - 6, ry + 9, {
              id: `reward.relic.${rIdx}`,
              label: reward.claimed.relic ? '遗物(已领)' : '选取遗物',
              width: btnW,
              height: 38,
              fontSize: 12,
              disabled: reward.claimed.relic,
              bgColor: PALETTE_NUM.purple,
              ...this.bindHoverTip(tipTitle, tipBody),
              onClick: () => {
                this.tooltip?.hide();
                let ok = false;
                ctx.commitRun((mgr) => {
                  ok = mgr.claimReward({ relic: rIdx }).ok;
                });
                if (ok) {
                  ctx.commitProfile((prof) => {
                    const next = {
                      ...prof,
                      codex: {
                        ...prof.codex,
                        relicsSeen: [...prof.codex.relicsSeen],
                        relicsOwned: [...prof.codex.relicsOwned],
                      },
                    };
                    recordRelicOwned(next, rid);
                    return next;
                  });
                  ctx.audio.playSfx('sfx_relic');
                  this.flyIconToTopBar(rowX + 22, ry + Math.round(rowH / 2), 'relic_icons', rDef?.iconFrame ?? 0);
                  this.renderUi();
                }
              },
            }),
          );
          curY += rowH + 6;
        });
      }

      const panelH = curY - panelY + 8;
      root.add(new Panel(this, panelX, panelY, panelW, panelH));
      for (const child of panelChildren) root.add(child);

      const cardSectionY = panelY + panelH + 24;
      const cardHeading = reward.claimed.card
        ? '已选择卡牌奖励'
        : reward.isAnchorReward
          ? '✦ 首战流派锚点 · 挑选构筑起点（或重随/跳过）'
          : '点击选择 1 张卡牌加入牌组（或重随/跳过）';
      root.add(
        createPixelText(this, cx, cardSectionY, cardHeading, {
          size: 13,
          color: reward.isAnchorReward ? THEME_HEX.emberYellow : THEME_HEX.frostMain,
          originX: 0.5,
        }),
      );

      if (!reward.claimed.card && reward.cards.length > 0) {
        const cardScale = reward.cards.length <= 3 ? 1.25 : 1.05;
        const scaledW = Math.round(UI_CARD_W * cardScale);
        const scaledH = Math.round(UI_CARD_H * cardScale);
        const gap = 16;
        const totalW = reward.cards.length * scaledW + (reward.cards.length - 1) * gap;
        const startX = Math.max(14, Math.round((m.width - totalW) / 2));
        const cardY = cardSectionY + 44;

        reward.cards.forEach((cardInst, idx) => {
          const cxCard = startX + idx * (scaledW + gap);
          this.renderCardArchetypeBadges(
            root,
            cardInst,
            cxCard + Math.round(scaledW / 2),
            cardY - 18,
            Boolean(reward.isAnchorReward),
            true,
          );
          const view = new CardView(this, cxCard, cardY, {
            id: `reward.card.${idx}`,
            config: ctx.config,
            card: cardInst,
            tooltip: this.tooltip ?? undefined,
            onClick: () => {
              this.tooltip?.hide();
              let ok = false;
              ctx.commitRun((mgr) => {
                ok = mgr.claimReward({ card: idx }).ok;
              });
              if (ok) {
                ctx.commitProfile((prof) => {
                  const next = {
                    ...prof,
                    codex: {
                      ...prof.codex,
                      cardsSeen: [...prof.codex.cardsSeen],
                      cardsOwned: [...prof.codex.cardsOwned],
                    },
                  };
                  recordCardOwned(next, cardInst);
                  return next;
                });
                ctx.audio.playSfx('sfx_reward');
                this.renderUi();
              }
            },
          });
          view.setScale(cardScale);
          root.add(view);
        });

        const rerollCost = rm.getRewardRerollCost();
        const btnRowY = cardY + scaledH + 30;
        if (rerollCost !== null) {
          const canPay = rm.run.embers >= rerollCost;
          root.add(
            new Button(this, cx - 208, btnRowY, {
              id: 'reward.reroll',
              label: rerollCost === 0 ? '重随卡牌(免费)' : `重随卡牌(${rerollCost}余烬)`,
              width: 196,
              height: 40,
              fontSize: 12,
              disabled: !canPay,
              variant: 'secondary',
              onClick: () => this.onRerollCards(),
            }),
          );
          root.add(
            new Button(this, cx + 12, btnRowY, {
              id: 'reward.card.skip',
              label: '跳过卡牌',
              width: 196,
              height: 40,
              fontSize: 13,
              onClick: () => {
                this.tooltip?.hide();
                ctx.commitRun((mgr) => mgr.claimReward({ card: 'skip' }));
                this.renderUi();
              },
            }),
          );
        } else {
          root.add(
            new Button(this, cx - 104, btnRowY, {
              id: 'reward.card.skip',
              label: '跳过卡牌',
              width: 208,
              height: 40,
              fontSize: 13,
              onClick: () => {
                this.tooltip?.hide();
                ctx.commitRun((mgr) => mgr.claimReward({ card: 'skip' }));
                this.renderUi();
              },
            }),
          );
        }
      }

      root.add(
        new Button(this, cx - 150, m.height - 68, {
          id: 'reward.continue',
          label: '继续前行',
          width: 300,
          height: 48,
          fontSize: 15,
          variant: 'primary',
          onClick: () => this.finishReward(),
        }),
      );
      return;
    }

    // Landscape 960x540 layout
    const topPanel = new Panel(this, 32, m.contentY + 46, m.width - 64, 116);
    root.add(topPanel);

    const isMultiRelic = reward.relics.length >= 2;
    const row1Y = isMultiRelic ? m.contentY + 56 : m.contentY + 72;
    const row1H = isMultiRelic ? 34 : 42;
    let bx = 48;

    const embersW = isMultiRelic ? 196 : 200;
    const embersX = bx;
    root.add(
      new Button(this, embersX, row1Y, {
        id: 'reward.embers',
        label: reward.claimed.embers ? '余烬(已领)' : `余烬 +${reward.embers}`,
        width: embersW,
        height: row1H,
        fontSize: 12,
        disabled: reward.claimed.embers,
        variant: 'primary',
        onClick: () => {
          this.tooltip?.hide();
          ctx.commitRun((mgr) => mgr.claimReward('embers'));
          ctx.audio.playSfx('sfx_gold');
          this.flyIconToTopBar(embersX + Math.round(embersW / 2), row1Y + Math.round(row1H / 2), 'ui_icons', 3);
          this.renderUi();
        },
      }),
    );
    bx += embersW + 16;

    if (reward.consumable) {
      const cDef = ctx.config.consumables.get(reward.consumable);
      const slotsFull = !rm.run.consumables.some((c) => c === null);
      const consW = isMultiRelic ? 248 : 256;
      const consX = bx;
      root.add(
        new Button(this, consX, row1Y, {
          id: 'reward.consumable',
          label: reward.claimed.consumable
            ? '秘药(已领)'
            : slotsFull
              ? `${cDef?.name ?? '秘药'}(槽满)`
              : `秘药:${cDef?.name ?? ''}`,
          width: consW,
          height: row1H,
          fontSize: 12,
          disabled: reward.claimed.consumable || slotsFull,
          bgColor: PALETTE_NUM.teal,
          ...this.bindHoverTip(
            cDef ? `秘药 · ${cDef.name}` : '秘药',
            cDef?.description ?? '',
          ),
          onClick: () => {
            this.tooltip?.hide();
            const cid = reward.consumable!;
            let ok = false;
            ctx.commitRun((mgr) => {
              ok = mgr.claimReward('consumable').ok;
            });
            if (ok) {
              ctx.commitProfile((prof) => {
                const next = {
                  ...prof,
                  codex: { ...prof.codex, consumables: [...prof.codex.consumables] },
                };
                recordConsumableSeen(next, cid);
                return next;
              });
              ctx.audio.playSfx('sfx_reward');
              this.renderUi();
            }
          },
        }),
      );
      if (slotsFull && !reward.claimed.consumable) {
        if (isMultiRelic) {
          root.add(
            new Button(this, consX + consW + 16, row1Y, {
              id: 'reward.discardSlot0',
              label: '丢弃槽1秘药',
              width: 156,
              height: row1H,
              fontSize: 12,
              variant: 'danger',
              onClick: () => {
                this.tooltip?.hide();
                ctx.commitRun((mgr) => mgr.discardConsumable(0));
                this.renderUi();
              },
            }),
          );
        } else {
          root.add(
            new Button(this, consX, row1Y + 48, {
              id: 'reward.discardSlot0',
              label: '丢弃槽1秘药',
              width: consW,
              height: 28,
              fontSize: 12,
              variant: 'danger',
              onClick: () => {
                this.tooltip?.hide();
                ctx.commitRun((mgr) => mgr.discardConsumable(0));
                this.renderUi();
              },
            }),
          );
        }
      }
      bx += consW + 16;
    }

    if (isMultiRelic) {
      const row2Y = m.contentY + 100;
      const row2H = 40;
      root.add(
        createPixelText(this, 48, row2Y + Math.round(row2H / 2), 'Boss遗物三选一:', {
          size: 12,
          color: THEME_HEX.emberYellow,
          originY: 0.5,
        }),
      );
      const relicStartX = 178;
      const gap = 10;
      const availW = 912 - relicStartX;
      const count = reward.relics.length;
      const relicW = Math.min(240, Math.floor((availW - gap * (count - 1)) / count));

      reward.relics.forEach((rid, idx) => {
        const rDef = ctx.config.relics.get(rid);
        const rx = relicStartX + idx * (relicW + gap);
        const rarityLabel = rDef ? (RELIC_RARITY_LABELS[rDef.rarity] ?? rDef.rarity) : '';
        const tipTitle = rDef ? `${rDef.name} [${rarityLabel}]` : rid;
        const tipBody = rDef?.description ?? '';
        root.add(
          new Button(this, rx, row2Y, {
            id: `reward.relic.${idx}`,
            label: reward.claimed.relic ? '遗物(已领)' : `遗物:${rDef?.name ?? rid}`,
            width: relicW,
            height: row2H,
            fontSize: 12,
            disabled: reward.claimed.relic,
            bgColor: PALETTE_NUM.purple,
            ...this.bindHoverTip(tipTitle, tipBody),
            onClick: () => {
              this.tooltip?.hide();
              let ok = false;
              ctx.commitRun((mgr) => {
                ok = mgr.claimReward({ relic: idx }).ok;
              });
              if (ok) {
                ctx.commitProfile((prof) => {
                  const next = {
                    ...prof,
                    codex: {
                      ...prof.codex,
                      relicsSeen: [...prof.codex.relicsSeen],
                      relicsOwned: [...prof.codex.relicsOwned],
                    },
                  };
                  recordRelicOwned(next, rid);
                  return next;
                });
                ctx.audio.playSfx('sfx_relic');
                this.flyIconToTopBar(
                  rx + Math.round(relicW / 2),
                  row2Y + Math.round(row2H / 2),
                  'relic_icons',
                  rDef?.iconFrame ?? 0,
                );
                this.renderUi();
              }
            },
          }),
        );
      });
    } else if (reward.relics.length === 1) {
      const rid = reward.relics[0]!;
      const rDef = ctx.config.relics.get(rid);
      const relicW = Math.min(280, 912 - bx);
      const rx = bx;
      const rarityLabel = rDef ? (RELIC_RARITY_LABELS[rDef.rarity] ?? rDef.rarity) : '';
      const tipTitle = rDef ? `${rDef.name} [${rarityLabel}]` : rid;
      const tipBody = rDef?.description ?? '';
      root.add(
        new Button(this, rx, row1Y, {
          id: 'reward.relic.0',
          label: reward.claimed.relic ? '遗物(已领)' : `遗物:${rDef?.name ?? rid}`,
          width: relicW,
          height: row1H,
          fontSize: 12,
          disabled: reward.claimed.relic,
          bgColor: PALETTE_NUM.purple,
          ...this.bindHoverTip(tipTitle, tipBody),
          onClick: () => {
            this.tooltip?.hide();
            let ok = false;
            ctx.commitRun((mgr) => {
              ok = mgr.claimReward({ relic: 0 }).ok;
            });
            if (ok) {
              ctx.commitProfile((prof) => {
                const next = {
                  ...prof,
                  codex: {
                    ...prof.codex,
                    relicsSeen: [...prof.codex.relicsSeen],
                    relicsOwned: [...prof.codex.relicsOwned],
                  },
                };
                recordRelicOwned(next, rid);
                return next;
              });
              ctx.audio.playSfx('sfx_relic');
              this.flyIconToTopBar(
                rx + Math.round(relicW / 2),
                row1Y + Math.round(row1H / 2),
                'relic_icons',
                rDef?.iconFrame ?? 0,
              );
              this.renderUi();
            }
          },
        }),
      );
    }

    const landHeading = reward.claimed.card
      ? '已选择卡牌奖励'
      : reward.isAnchorReward
        ? '✦ 首战流派锚点 · 挑选构筑起点（支持免费重随 1 次）'
        : '选择 1 张卡牌加入牌组（可重随或跳过）';
    root.add(
      createPixelText(this, cx, m.contentY + 174, landHeading, {
        size: 12,
        color: reward.isAnchorReward ? THEME_HEX.emberYellow : THEME_HEX.frostMain,
        originX: 0.5,
      }),
    );

    if (!reward.claimed.card && reward.cards.length > 0) {
      const totalCardsW = reward.cards.length * (UI_CARD_W + 36) - 36;
      const startX = Math.round((m.width - totalCardsW) / 2);
      const cardY = m.contentY + 218;
      reward.cards.forEach((cardInst, idx) => {
        const cxCard = startX + idx * (UI_CARD_W + 36);
        this.renderCardArchetypeBadges(
          root,
          cardInst,
          cxCard + Math.round(UI_CARD_W / 2),
          cardY - 19,
          Boolean(reward.isAnchorReward),
          false,
        );
        const view = new CardView(this, cxCard, cardY, {
          id: `reward.card.${idx}`,
          config: ctx.config,
          card: cardInst,
          tooltip: this.tooltip ?? undefined,
          onClick: () => {
            this.tooltip?.hide();
            let ok = false;
            ctx.commitRun((mgr) => {
              ok = mgr.claimReward({ card: idx }).ok;
            });
            if (ok) {
              ctx.commitProfile((prof) => {
                const next = {
                  ...prof,
                  codex: {
                    ...prof.codex,
                    cardsSeen: [...prof.codex.cardsSeen],
                    cardsOwned: [...prof.codex.cardsOwned],
                  },
                };
                recordCardOwned(next, cardInst);
                return next;
              });
              ctx.audio.playSfx('sfx_reward');
              this.renderUi();
            }
          },
        });
        root.add(view);
      });

      const rerollCost = rm.getRewardRerollCost();
      if (rerollCost !== null) {
        const canPay = rm.run.embers >= rerollCost;
        root.add(
          new Button(this, cx - 186, m.contentY + 358, {
            id: 'reward.reroll',
            label: rerollCost === 0 ? '重随卡牌(免费)' : `重随(${rerollCost}余烬)`,
            width: 176,
            height: 34,
            fontSize: 12,
            disabled: !canPay,
            variant: 'secondary',
            onClick: () => this.onRerollCards(),
          }),
        );
        root.add(
          new Button(this, cx + 10, m.contentY + 358, {
            id: 'reward.card.skip',
            label: '跳过卡牌',
            width: 176,
            height: 34,
            fontSize: 12,
            onClick: () => {
              this.tooltip?.hide();
              ctx.commitRun((mgr) => mgr.claimReward({ card: 'skip' }));
              this.renderUi();
            },
          }),
        );
      } else {
        root.add(
          new Button(this, cx - 88, m.contentY + 358, {
            id: 'reward.card.skip',
            label: '跳过卡牌',
            width: 176,
            height: 34,
            fontSize: 12,
            onClick: () => {
              this.tooltip?.hide();
              ctx.commitRun((mgr) => mgr.claimReward({ card: 'skip' }));
              this.renderUi();
            },
          }),
        );
      }
    }

    root.add(
      new Button(this, cx - 112, m.height - 50, {
        id: 'reward.continue',
        label: '继续前行',
        width: 224,
        height: 36,
        fontSize: 12,
        variant: 'primary',
        onClick: () => this.finishReward(),
      }),
    );
  }

  private bindHoverTip(title: string, body: string): {
    onHover: (ptr: Phaser.Input.Pointer) => void;
    onHoverOut: () => void;
  } {
    return {
      onHover: (ptr: Phaser.Input.Pointer) => {
        if (!this.tooltip) return;
        const p = getUiPointerPos(this, ptr);
        this.tooltip.show(p.x, p.y, title, body);
      },
      onHoverOut: () => this.tooltip?.hide(),
    };
  }

  private renderCardArchetypeBadges(
    root: Phaser.GameObjects.Container,
    cardInst: CardInstance,
    centerX: number,
    centerY: number,
    isAnchor: boolean,
    isPortrait: boolean,
  ): void {
    const ctx = getAppContext(this);
    const baseId = cardInst.endsWith('+') ? cardInst.slice(0, -1) : cardInst;
    const cDef = ctx.config.cards.get(baseId);
    if (!cDef) return;
    const archs = inferCardArchetypes(cDef, ctx.config).slice(0, 2);
    if (archs.length === 0) return;

    const fontSize = isAnchor ? (isPortrait ? 11 : 10) : isPortrait ? 10 : 9;
    const padX = isAnchor ? 6 : 4;
    const pillH = fontSize + (isAnchor ? 6 : 4);
    const gap = 4;

    const labels = archs.map((arch) => {
      const meta = ARCHETYPE_META[arch];
      const text = archs.length > 1 ? meta.badge.replace(' ', '') : meta.badge;
      const obj = createPixelText(this, 0, centerY, text, {
        size: fontSize,
        color: meta.colorHex,
        originX: 0.5,
        originY: 0.5,
      });
      if (!isAnchor) obj.setAlpha(0.88);
      return { obj, meta, width: Math.ceil(obj.width) + padX * 2 };
    });

    const totalW = labels.reduce((s, l) => s + l.width, 0) + gap * (labels.length - 1);
    let cursorX = Math.round(centerX - totalW / 2);

    const pillGfx = this.add.graphics();
    for (const item of labels) {
      const borderColor = Number.parseInt(item.meta.colorHex.replace('#', ''), 16);
      pillGfx.fillStyle(THEME_NUM.bgDark, isAnchor ? 0.92 : 0.72);
      pillGfx.fillRect(cursorX, Math.round(centerY - pillH / 2), item.width, pillH);
      pillGfx.lineStyle(1, Number.isNaN(borderColor) ? THEME_NUM.copperMid : borderColor, isAnchor ? 0.95 : 0.45);
      pillGfx.strokeRect(cursorX, Math.round(centerY - pillH / 2), item.width, pillH);
      item.obj.setX(cursorX + Math.round(item.width / 2));
      cursorX += item.width + gap;
    }

    root.add(pillGfx);
    for (const item of labels) root.add(item.obj);
  }

  private onRerollCards(): void {
    const ctx = getAppContext(this);
    let ok = false;
    let newCards: string[] = [];
    ctx.commitRun((mgr) => {
      const res = mgr.rerollRewardCards();
      ok = res.ok;
      if (mgr.run.pending?.kind === 'reward') {
        newCards = [...mgr.run.pending.cards];
      }
    });
    if (ok) {
      ctx.commitProfile((p) => {
        const next = {
          ...p,
          codex: { ...p.codex, cardsSeen: [...p.codex.cardsSeen] },
        };
        for (const c of newCards) recordCardSeen(next, c);
        return next;
      });
      ctx.audio.playSfx('sfx_draw');
      this.renderUi();
    } else {
      ctx.audio.playSfx('sfx_error');
      this.toastView?.enqueue({ text: '余烬不足或已达重随上限' });
    }
  }

  private finishReward(): void {
    const ctx = getAppContext(this);
    let nextRoute: string = 'map';
    ctx.commitRun((mgr) => {
      nextRoute = mgr.leaveNode().next;
    });
    if (nextRoute === 'runWon' || nextRoute === 'trueEnding') {
      if (ctx.flow.can('RUN_WON')) ctx.flow.send('RUN_WON');
      this.scene.start('RunSummaryScene');
    } else {
      if (ctx.flow.can('NODE_DONE')) ctx.flow.send('NODE_DONE');
      this.scene.start('RunMapScene');
    }
  }

  private flyIconToTopBar(x: number, y: number, key: string, frame: number): void {
    if (!this.textures.exists(key)) return;
    const m = getUiMetrics(this);
    const img = this.add.image(x, y, key, frame).setScale(2).setDepth(350);
    this.tweens.add({
      targets: img,
      x: Math.round(m.width * 0.4),
      y: 18,
      scaleX: 1,
      scaleY: 1,
      duration: 300,
      ease: 'Cubic.In',
      onComplete: () => img.destroy(),
    });
  }
}
