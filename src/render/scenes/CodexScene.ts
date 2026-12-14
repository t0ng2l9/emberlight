import Phaser from 'phaser';
import { codexCompletionPercent } from '../../core/meta/codex';
import type { CardId } from '../../core/types';
import { getAppContext } from '../appContext';
import { isTouchPointer } from '../input/inputMode';
import { UI_CARD_H, UI_CARD_W } from '../layout';
import { PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import {
  bindLayoutModeChange,
  enableFullUiScene,
  getUiMetrics,
  getUiPointerPos,
} from '../uiCamera';
import { Button } from '../ui/Button';
import { CardView } from '../ui/CardView';
import { Panel } from '../ui/Panel';
import { ScrollList } from '../ui/ScrollList';
import { Tooltip } from '../ui/Tooltip';

type CodexTab = 'cards' | 'relics' | 'enemies' | 'consumables' | 'events';

interface CodexItem {
  name: string;
  subtitle: string;
  desc: string;
  seen: boolean;
  cardId?: CardId;
  icon?: { key: string; frame: number; size?: number };
}

export class CodexScene extends Phaser.Scene {
  private tab: CodexTab = 'cards';
  private selectedIdx = 0;
  private root: Phaser.GameObjects.Container | null = null;
  private detailBox: Phaser.GameObjects.Container | null = null;
  private tooltip: Tooltip | null = null;

  constructor() {
    super({ key: 'CodexScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    ctx.audio.playBgm('bgm_menu');
    this.tooltip = new Tooltip(this);
    this.renderUi();

    bindLayoutModeChange(this, () => this.renderUi());

    this.events.once('shutdown', () => {
      this.root?.destroy(true);
      this.root = null;
      this.tooltip?.destroy();
      this.tooltip = null;
    });
  }

  private renderUi(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;

    const pct = Math.round(codexCompletionPercent(ctx.profile, ctx.config));
    root.add(
      createPixelText(this, m.isPortrait ? 14 : 20, 14, `灯塔图鉴 · 收集进度 ${pct}%`, {
        size: m.isPortrait ? 18 : 20,
        color: THEME_HEX.emberYellow,
      }),
    );

    root.add(
      new Button(this, m.width - (m.isPortrait ? 104 : 116), 12, {
        id: 'codex.back',
        label: '返回',
        width: m.isPortrait ? 90 : 96,
        height: m.isPortrait ? 32 : 30,
        fontSize: 10,
        onClick: () => {
          if (ctx.flow.can('BACK')) ctx.flow.send('BACK');
          this.scene.start('MainMenuScene');
        },
      }),
    );

    const tabs: Array<{ key: CodexTab; label: string }> = [
      { key: 'cards', label: `卡牌(${ctx.config.cards.size})` },
      { key: 'relics', label: `遗物(${ctx.config.relics.size})` },
      { key: 'enemies', label: `敌人(${ctx.config.enemies.size})` },
      { key: 'consumables', label: `秘药(${ctx.config.consumables.size})` },
      { key: 'events', label: `事件(${ctx.config.events.size})` },
    ];

    tabs.forEach((t, i) => {
      let tx: number;
      let ty: number;
      let tw: number;
      let th: number;
      if (m.isPortrait) {
        if (i < 3) {
          tw = 166;
          tx = 14 + i * 173;
          ty = 52;
        } else {
          tw = 252;
          tx = 14 + (i - 3) * 260;
          ty = 92;
        }
        th = 34;
      } else {
        tx = 20 + i * 184;
        ty = 52;
        tw = 176;
        th = 30;
      }
      root.add(
        new Button(this, tx, ty, {
          id: `codex.tab.${t.key}`,
          label: t.label,
          width: tw,
          height: th,
          fontSize: m.isPortrait ? 12 : 10,
          bgColor: this.tab === t.key ? PALETTE_NUM.blue : PALETTE_NUM.navy,
          onClick: () => {
            this.tab = t.key;
            this.selectedIdx = 0;
            this.renderUi();
          },
        }),
      );
    });

    const scroll = m.isPortrait
      ? new ScrollList(this, 14, 326, m.width - 28, m.height - 340)
      : new ScrollList(this, 20, 94, 608, m.height - 110);
    root.add(scroll);

    const detailX = m.isPortrait ? 14 : 640;
    const detailY = m.isPortrait ? 134 : 94;
    const detailW = m.isPortrait ? m.width - 28 : 300;
    const detailH = m.isPortrait ? 182 : m.height - 110;
    const detailPanel = new Panel(this, detailX, detailY, detailW, detailH, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.copperMid,
    });
    root.add(detailPanel);
    this.detailBox = this.add.container(detailX, detailY);
    root.add(this.detailBox);

    const seenCards = new Set([...ctx.profile.codex.cardsSeen, ...ctx.profile.codex.cardsOwned]);
    const seenRelics = new Set([...ctx.profile.codex.relicsSeen, ...ctx.profile.codex.relicsOwned]);
    const seenEnemies = new Set(ctx.profile.codex.enemies);
    const seenCons = new Set(ctx.profile.codex.consumables);
    const seenEvents = new Set(ctx.profile.codex.events);

    const items: CodexItem[] = [];

    if (this.tab === 'cards') {
      for (const c of ctx.config.cards.values()) {
        items.push({
          name: c.name,
          subtitle: `${c.type} · ${c.rarity} · ${c.cost}能${c.supplyCost > 0 ? ` ${c.supplyCost}资` : ''}`,
          desc: c.description,
          seen: seenCards.has(c.id),
          cardId: c.id,
          icon: { key: 'card_icons', frame: c.iconFrame, size: 16 },
        });
      }
    } else if (this.tab === 'relics') {
      for (const r of ctx.config.relics.values()) {
        items.push({
          name: r.name,
          subtitle: `遗物 · ${r.rarity}`,
          desc: r.description,
          seen: seenRelics.has(r.id),
          icon: { key: 'relic_icons', frame: r.iconFrame, size: 16 },
        });
      }
    } else if (this.tab === 'enemies') {
      for (const e of ctx.config.enemies.values()) {
        items.push({
          name: e.name,
          subtitle: `第${e.act}章 · ${e.role}`,
          desc: `生命 ${e.hp} · 护甲 ${e.armor} · 移速 ${e.speed} · 掉落 ${e.supplies}资`,
          seen: seenEnemies.has(e.id),
          icon: { key: e.spriteKey, frame: 0, size: e.size },
        });
      }
    } else if (this.tab === 'consumables') {
      for (const c of ctx.config.consumables.values()) {
        items.push({
          name: c.name,
          subtitle: '消耗秘药',
          desc: c.description,
          seen: seenCons.has(c.id),
          icon: { key: 'consumable_icons', frame: c.iconFrame, size: 16 },
        });
      }
    } else {
      for (const ev of ctx.config.events.values()) {
        items.push({
          name: ev.title,
          subtitle: `第 ${ev.acts.join('/')} 章事件`,
          desc: ev.text,
          seen: seenEvents.has(ev.id),
        });
      }
    }

    const tapAllowed = (ptr: Phaser.Input.Pointer): boolean =>
      scroll.isPointerInside(ptr) && !scroll.wasRecentlyDragged();

    if (this.tab === 'cards') {
      const cols = m.isPortrait ? 4 : 5;
      const gapX = m.isPortrait ? 14 : 16;
      items.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = 6 + col * (UI_CARD_W + gapX);
        const cy = 6 + row * (UI_CARD_H + 14);
        if (item.seen && item.cardId) {
          const cv = new CardView(this, cx, cy, {
            config: ctx.config,
            card: item.cardId,
            selected: this.selectedIdx === idx,
            tooltip: this.tooltip ?? undefined,
            tapOnUp: true,
            isTapAllowed: tapAllowed,
            onClick: () => {
              this.selectedIdx = idx;
              this.renderDetail(items[idx]!);
            },
          });
          scroll.content.add(cv);
        } else {
          const blank = new Panel(this, cx, cy, UI_CARD_W, UI_CARD_H, {
            bgColor: THEME_NUM.bgDeepest,
            innerBorderColor: THEME_NUM.bgMid,
          });
          scroll.content.add(blank);
          scroll.content.add(
            createPixelText(this, cx + UI_CARD_W / 2, cy + UI_CARD_H / 2, '???', {
              size: 10,
              color: THEME_HEX.textMuted,
              originX: 0.5,
              originY: 0.5,
            }),
          );
        }
      });
      scroll.setContentHeight(Math.ceil(items.length / cols) * (UI_CARD_H + 14) + 16);
    } else {
      const cols = m.isPortrait ? 2 : 3;
      const cellW = m.isPortrait ? 232 : 184;
      const cellH = m.isPortrait ? 76 : 72;
      items.forEach((item, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const ix = 4 + col * (cellW + 8);
        const iy = 4 + row * (cellH + 8);

        const card = new Panel(this, ix, iy, cellW, cellH, {
          bgColor: item.seen ? THEME_NUM.bgMid : THEME_NUM.bgDeepest,
          innerBorderColor: this.selectedIdx === idx ? THEME_NUM.emberOrange : THEME_NUM.copperMid,
        });
        scroll.content.add(card);

        if (item.icon && this.textures.exists(item.icon.key)) {
          const img = this.add
            .image(ix + 28, iy + Math.round(cellH / 2), item.icon.key, item.icon.frame)
            .setOrigin(0.5, 0.5);
          img.setDisplaySize(32, 32);
          if (!item.seen) img.setTint(THEME_NUM.bgDeepest);
          scroll.content.add(img);
        }

        const labelX = item.icon ? ix + 52 : ix + 14;
        scroll.content.add(
          createPixelText(this, labelX, iy + 14, item.seen ? item.name : '???', {
            size: m.isPortrait ? 12 : 10,
            color: item.seen ? THEME_HEX.emberYellow : THEME_HEX.textMuted,
          }),
        );
        scroll.content.add(
          createPixelText(
            this,
            labelX,
            iy + 38,
            item.seen ? item.desc.slice(0, m.isPortrait ? 13 : 10) : '尚未遭遇',
            { size: 10, color: THEME_HEX.textSecondary },
          ),
        );

        const hit = this.add
          .rectangle(ix + cellW / 2, iy + cellH / 2, cellW, cellH, 0x000000, 0)
          .setInteractive({ useHandCursor: item.seen });
        let downPt: { x: number; y: number } | null = null;
        hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
          if (!scroll.isPointerInside(ptr)) return;
          if (!isTouchPointer(ptr)) {
            this.selectedIdx = idx;
            this.renderDetail(item);
            return;
          }
          downPt = getUiPointerPos(this, ptr);
        });
        hit.on('pointerup', (ptr: Phaser.Input.Pointer) => {
          if (!downPt) return;
          const up = getUiPointerPos(this, ptr);
          const dist = Math.hypot(up.x - downPt.x, up.y - downPt.y);
          downPt = null;
          if (dist > 10 || scroll.wasRecentlyDragged() || !scroll.isPointerInside(ptr)) return;
          this.selectedIdx = idx;
          this.renderDetail(item);
        });
        scroll.content.add(hit);
      });
      scroll.setContentHeight(Math.ceil(items.length / cols) * (cellH + 8) + 16);
    }

    if (items[this.selectedIdx]) {
      this.renderDetail(items[this.selectedIdx]!);
    }
  }

  private renderDetail(item: CodexItem): void {
    if (!this.detailBox) return;
    this.detailBox.removeAll(true);
    const m = getUiMetrics(this);

    if (m.isPortrait) {
      // Compact horizontal detail card above scroll list
      const frame = this.add.graphics();
      frame.fillStyle(THEME_NUM.bgDeepest, 1);
      frame.fillRect(16, 42, 84, 84);
      frame.lineStyle(2, THEME_NUM.copperMid, 1);
      frame.strokeRect(16, 42, 84, 84);
      this.detailBox.add(frame);

      if (item.icon && this.textures.exists(item.icon.key)) {
        const sprite = this.add
          .image(58, 84, item.icon.key, item.icon.frame)
          .setOrigin(0.5, 0.5);
        sprite.setDisplaySize(52, 52);
        if (!item.seen) sprite.setTint(THEME_NUM.bgDeepest);
        this.detailBox.add(sprite);
      }

      this.detailBox.add(
        createPixelText(this, 114, 16, item.seen ? item.name : '未解锁条目', {
          size: 18,
          color: item.seen ? THEME_HEX.emberYellow : THEME_HEX.textMuted,
        }),
      );
      this.detailBox.add(
        createPixelText(this, 114, 46, item.seen ? item.subtitle : '继续远征以收录', {
          size: 11,
          color: THEME_HEX.frostMain,
        }),
      );
      this.detailBox.add(
        createPixelText(this, 114, 72, item.seen ? item.desc : '尚未在远征中遭遇此条目。', {
          size: 12,
          color: THEME_HEX.textPrimary,
          wordWrapWidth: m.width - 156,
          lineSpacing: 5,
        }),
      );
      return;
    }

    const frame = this.add.graphics();
    frame.fillStyle(THEME_NUM.bgDeepest, 1);
    frame.fillRect(102, 28, 96, 96);
    frame.lineStyle(2, THEME_NUM.copperMid, 1);
    frame.strokeRect(102, 28, 96, 96);
    this.detailBox.add(frame);

    if (item.icon && this.textures.exists(item.icon.key)) {
      const sprite = this.add
        .image(150, 76, item.icon.key, item.icon.frame)
        .setOrigin(0.5, 0.5);
      sprite.setDisplaySize(56, 56);
      if (!item.seen) sprite.setTint(THEME_NUM.bgDeepest);
      this.detailBox.add(sprite);
    }

    this.detailBox.add(
      createPixelText(this, 150, 148, item.seen ? item.name : '未解锁条目', {
        size: 20,
        color: item.seen ? THEME_HEX.emberYellow : THEME_HEX.textMuted,
        originX: 0.5,
      }),
    );
    this.detailBox.add(
      createPixelText(this, 150, 184, item.seen ? item.subtitle : '继续远征以收录', {
        size: 10,
        color: THEME_HEX.frostMain,
        originX: 0.5,
      }),
    );
    this.detailBox.add(
      createPixelText(this, 24, 224, item.seen ? item.desc : '尚未在远征中遭遇此条目。', {
        size: 10,
        color: THEME_HEX.textPrimary,
        wordWrapWidth: 252,
        lineSpacing: 5,
      }),
    );
  }
}
