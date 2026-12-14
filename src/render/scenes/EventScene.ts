import Phaser from 'phaser';
import { resolveCard } from '../../core/config/loadConfig';
import { recordEventSeen } from '../../core/meta/codex';
import { previewEventChooseCardGroups } from '../../core/run/eventRunner';
import { computeRunModifiers } from '../../core/run/runHooks';
import type { EventChoice } from '../../core/types';
import { getAppContext } from '../appContext';
import { PALETTE_HEX, PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { CardPicker } from '../ui/CardPicker';
import { Panel } from '../ui/Panel';
import { TopBar } from '../ui/TopBar';

export class EventScene extends Phaser.Scene {
  private topBar: TopBar | null = null;
  private root: Phaser.GameObjects.Container | null = null;
  private picker: CardPicker | null = null;

  constructor() {
    super({ key: 'EventScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'event') {
      this.scene.start('RunMapScene');
      return;
    }

    ctx.audio.playBgm('bgm_map');
    const evId = rm.run.pending.eventId;
    ctx.commitProfile((p) => {
      const next = { ...p, codex: { ...p.codex, events: [...p.codex.events] } };
      recordEventSeen(next, evId);
      return next;
    });

    this.topBar = new TopBar(this);
    this.renderUi();

    bindLayoutModeChange(this, () => {
      this.picker?.destroy();
      this.picker = null;
      this.topBar?.destroy();
      this.topBar = new TopBar(this);
      this.renderUi();
    });

    this.events.once('shutdown', () => {
      this.picker?.destroy();
      this.picker = null;
      this.root?.destroy(true);
      this.root = null;
      this.topBar?.destroy();
      this.topBar = null;
    });
  }

  private checkRequirement(choice: EventChoice): { ok: boolean; reason: string } {
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || !choice.requires) return { ok: true, reason: '' };
    const r = choice.requires;
    if (r.embersAtLeast !== undefined && rm.run.embers < r.embersAtLeast) {
      return { ok: false, reason: `需${r.embersAtLeast}烬` };
    }
    if (r.hpAbove !== undefined && rm.run.hp <= r.hpAbove) {
      return { ok: false, reason: `需HP>${r.hpAbove}` };
    }
    if (r.hasCardType !== undefined) {
      const has = rm.run.deck.some((c) => resolveCard(ctx.config, c).type === r.hasCardType);
      if (!has) return { ok: false, reason: `需${r.hasCardType}牌` };
    }
    return { ok: true, reason: '' };
  }

  private choiceNeedsPicker(choice: EventChoice): {
    count: number;
    title: string;
    upgradeOnly: boolean;
  } | null {
    for (const out of choice.outcomes) {
      if (out.kind === 'removeCard') {
        return { count: out.count, title: '选择要移除的卡牌', upgradeOnly: false };
      }
      if (out.kind === 'upgradeCard' && !out.random) {
        return { count: out.count, title: '选择要升级的卡牌', upgradeOnly: true };
      }
      if (out.kind === 'transformCard') {
        return { count: out.count, title: '选择要转化的卡牌', upgradeOnly: false };
      }
      if (out.kind === 'duplicateCard') {
        return { count: 1, title: '选择要复制的卡牌', upgradeOnly: false };
      }
    }
    return null;
  }

  private applyChoice(choiceIndex: number, picks?: number[]): void {
    const ctx = getAppContext(this);
    let startsBattle = false;
    let runLost = false;
    ctx.commitRun((rm) => {
      const res = rm.resolveEvent(choiceIndex, picks);
      startsBattle = res.startsBattle;
      runLost = rm.isOver().over;
    });

    if (runLost) {
      if (ctx.flow.can('RUN_LOST')) ctx.flow.send('RUN_LOST');
      this.scene.start('RunSummaryScene');
      return;
    }
    if (startsBattle) {
      if (ctx.flow.can('EVENT_BATTLE')) ctx.flow.send('EVENT_BATTLE');
      this.scene.start('BattleScene', {});
      return;
    }
    this.renderUi();
  }

  private renderUi(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'event') {
      this.scene.start('RunMapScene');
      return;
    }

    const evPending = rm.run.pending;
    const evDef = ctx.config.events.get(evPending.eventId);
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;
    this.topBar?.refresh();

    const w = m.isPortrait ? m.width - 32 : 840;
    const px = Math.round((m.width - w) / 2);
    const bannerH = m.isPortrait ? 148 : 120;
    this.drawEventBanner(root, evPending.eventId, px, m.contentY + 10, w, bannerH);

    const panelY = m.contentY + bannerH + 18;
    const panelH = m.isPortrait ? 240 : 126;
    root.add(new Panel(this, px, panelY, w, panelH));
    root.add(
      createPixelText(this, px + 20, panelY + 14, evDef?.title ?? evPending.eventId, {
        size: 20,
        color: THEME_HEX.emberYellow,
      }),
    );

    const body = evPending.resolved ? (evPending.resultText ?? '事件已结束。') : (evDef?.text ?? '');
    root.add(
      createPixelText(this, px + 20, panelY + 48, body, {
        size: m.isPortrait ? 16 : 18,
        color: THEME_HEX.textPrimary,
        wordWrapWidth: w - 40,
        lineSpacing: 6,
      }),
    );

    if (!evPending.resolved && evDef) {
      const btnH = m.isPortrait ? 68 : 44;
      const btnGap = m.isPortrait ? 12 : 6;
      evDef.choices.forEach((choice, idx) => {
        const req = this.checkRequirement(choice);
        const hint = this.summarizeChoiceOutcome(choice);
        const baseLabel = req.ok ? choice.label : `${choice.label} (${req.reason})`;
        const label = m.isPortrait && hint ? `${baseLabel}\n${hint.text}` : baseLabel;
        const by = panelY + panelH + 14 + idx * (btnH + btnGap);
        root.add(
          new Button(this, px, by, {
            id: `event.choice.${idx}`,
            label,
            width: w,
            height: btnH,
            fontSize: m.isPortrait ? 14 : 20,
            disabled: !req.ok,
            onClick: () => {
              const mods = computeRunModifiers(ctx.config, rm.run);
              const chooseGroups = previewEventChooseCardGroups(
                rm.run,
                evPending,
                idx,
                ctx.config,
                ctx.profile,
                mods,
              );
              if (chooseGroups.length > 0) {
                const pickedIndices: number[] = [];
                const pickGroup = (gIdx: number): void => {
                  const group = chooseGroups[gIdx];
                  if (!group || group.length === 0) {
                    this.applyChoice(idx, pickedIndices);
                    return;
                  }
                  this.picker = new CardPicker(this, {
                    config: ctx.config,
                    title:
                      chooseGroups.length > 1
                        ? `选择获得卡牌 (${gIdx + 1}/${chooseGroups.length})`
                        : '选择 1 张卡牌加入牌组',
                    deck: group,
                    count: 1,
                    onConfirm: (sel) => {
                      this.picker = null;
                      pickedIndices.push(sel[0] ?? 0);
                      if (gIdx + 1 < chooseGroups.length) {
                        pickGroup(gIdx + 1);
                      } else {
                        this.applyChoice(idx, pickedIndices);
                      }
                    },
                    onCancel: () => {
                      this.picker = null;
                    },
                  });
                };
                pickGroup(0);
                return;
              }

              const need = this.choiceNeedsPicker(choice);
              if (need && rm.run.deck.length > 0) {
                const eligibleCount = rm.run.deck.filter((c) => {
                  if (!need.upgradeOnly) return true;
                  if (c.endsWith('+')) return false;
                  const d = resolveCard(ctx.config, c);
                  return !d.unplayable && d.type !== 'curse';
                }).length;
                if (eligibleCount >= need.count) {
                  this.picker = new CardPicker(this, {
                    config: ctx.config,
                    title: need.title,
                    deck: rm.run.deck,
                    count: need.count,
                    filter: need.upgradeOnly
                      ? (c) => {
                          if (c.endsWith('+')) return false;
                          const d = resolveCard(ctx.config, c);
                          return !d.unplayable && d.type !== 'curse';
                        }
                      : undefined,
                    onConfirm: (picks) => {
                      this.picker = null;
                      this.applyChoice(idx, picks);
                    },
                    onCancel: () => {
                      this.picker = null;
                    },
                  });
                  return;
                }
              }
              this.applyChoice(idx);
            },
          }),
        );

        if (!m.isPortrait && hint) {
          root.add(
            createPixelText(this, px + w - 18, by + 22, hint.text, {
              size: 20,
              color: hint.color,
              originX: 1,
              originY: 0.5,
            }),
          );
        }
      });
    } else {
      const contW = m.isPortrait ? 300 : 224;
      const contH = m.isPortrait ? 48 : 36;
      root.add(
        new Button(this, Math.round((m.width - contW) / 2), m.height - contH - 28, {
          id: 'event.continue',
          label: '继续前行',
          width: contW,
          height: contH,
          fontSize: m.isPortrait ? 15 : 10,
          bgColor: PALETTE_NUM.green,
          onClick: () => {
            ctx.commitRun((mgr) => mgr.leaveNode());
            if (ctx.flow.can('NODE_DONE')) ctx.flow.send('NODE_DONE');
            this.scene.start('RunMapScene');
          },
        }),
      );
    }
  }

  private summarizeChoiceOutcome(choice: EventChoice): { text: string; color: string } | null {
    const parts: string[] = [];
    let isRisk = false;
    for (const o of choice.outcomes) {
      if (o.kind === 'heal') parts.push(`+${Math.round(o.pct * 100)}% ♥`);
      else if (o.kind === 'damage') {
        parts.push(`-${o.amount} ♥`);
        isRisk = true;
      } else if (o.kind === 'embers') parts.push(`${o.amount >= 0 ? '+' : ''}${o.amount} 烬`);
      else if (o.kind === 'relic') parts.push('+遗物');
      else if (o.kind === 'consumable') parts.push('+秘药');
      else if (o.kind === 'upgradeCard') parts.push(`+升级${o.count}卡`);
      else if (o.kind === 'removeCard') parts.push(`删${o.count}卡`);
      else if (o.kind === 'chance') {
        parts.push(`${Math.round(o.p * 100)}% 赌博`);
        isRisk = true;
      }
    }
    if (parts.length === 0) return null;
    return {
      text: parts.slice(0, 2).join(' / '),
      color: isRisk ? THEME_HEX.hpBright : THEME_HEX.emberYellow,
    };
  }

  private drawEventBanner(
    root: Phaser.GameObjects.Container,
    evId: string,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    const theme = evId.includes('scrap') || evId.includes('ship') || evId.includes('tide')
      ? 'shipwreck'
      : evId.includes('icicle') || evId.includes('frozen') || evId.includes('frost')
        ? 'frozen'
        : evId.includes('mycelium') || evId.includes('web') || evId.includes('forest')
          ? 'forest'
          : evId.includes('smith') || evId.includes('merchant') || evId.includes('cache')
            ? 'forge'
            : 'monolith';

    const artKey = `event_art_${theme}`;
    if (this.textures.exists(artKey)) {
      const bannerImg = this.add.image(x, y, artKey).setOrigin(0, 0).setDisplaySize(w, h);
      root.add(bannerImg);
      const frame = this.add.graphics();
      frame.lineStyle(2, THEME_NUM.copperBright, 0.95);
      frame.strokeRect(x, y, w, h);
      frame.lineStyle(1, THEME_NUM.bgDeepest, 0.9);
      frame.strokeRect(x + 2, y + 2, w - 4, h - 4);
      frame.fillStyle(THEME_NUM.emberYellow, 0.85);
      frame.fillRect(x, y, 4, 4);
      frame.fillRect(x + w - 4, y, 4, 4);
      frame.fillRect(x, y + h - 4, 4, 4);
      frame.fillRect(x + w - 4, y + h - 4, 4, 4);
      root.add(frame);
      return;
    }

    const texKey = `event_banner_${theme}`;
    const cw = Math.max(120, Math.round(w / 2));
    const ch = Math.max(24, Math.round(h / 2));

    if (!this.textures.exists(texKey)) {
      const tex = this.textures.createCanvas(texKey, cw, ch);
      if (tex) {
        const c = tex.getContext();
        const px = (pxX: number, pxY: number, pxW: number, pxH: number, color: string): void => {
          c.fillStyle = color;
          c.fillRect(pxX, pxY, pxW, pxH);
        };

        px(0, 0, cw, ch, THEME_HEX.skyNight);
        px(0, Math.floor(ch * 0.45), cw, ch - Math.floor(ch * 0.45), PALETTE_HEX.black);
        for (let sx = 7; sx < cw; sx += 19) {
          const sy = 3 + ((sx * 11) % Math.max(6, Math.floor(ch * 0.45)));
          px(sx, sy, 1, 1, sx % 3 === 0 ? PALETTE_HEX.yellow : PALETTE_HEX.silver);
        }

        const cx = Math.floor(cw / 2);
        if (theme === 'shipwreck') {
          px(0, ch - 16, cw, 16, THEME_HEX.seaDeep);
          for (let wx = 0; wx < cw; wx++) {
            const wy = ch - 16 + Math.round(Math.sin(wx * 0.14) * 1.5);
            px(wx, wy, 1, 1, wx % 5 === 0 ? PALETTE_HEX.cyan : PALETTE_HEX.blue);
            if ((wx * 7) % 13 === 0) px(wx, wy + 5, 4, 1, PALETTE_HEX.sky);
          }
          px(cx - 58, ch - 22, 116, 10, THEME_HEX.copperMid);
          px(cx - 54, ch - 25, 104, 4, PALETTE_HEX.red);
          for (let rx = cx - 48; rx <= cx + 44; rx += 12) {
            px(rx, ch - 24, 1, 10, PALETTE_HEX.black);
          }
          px(cx - 6, 6, 4, ch - 28, THEME_HEX.copperMid);
          px(cx - 24, 9, 22, 11, PALETTE_HEX.white);
          px(cx - 22, 12, 16, 7, PALETTE_HEX.silver);
          px(cx - 2, 11, 18, 1, PALETTE_HEX.purple);
          px(cx + 42, ch - 30, 3, 4, PALETTE_HEX.yellow);
          px(cx + 41, ch - 28, 5, 2, PALETTE_HEX.orange);
        } else if (theme === 'frozen') {
          px(0, ch - 12, cw, 12, THEME_HEX.fogIndigo);
          px(cx - 68, ch - 13, 136, 4, PALETTE_HEX.sky);
          const spires = [
            { x: cx - 52, w: 16, h: 24 },
            { x: cx - 22, w: 20, h: 32 },
            { x: cx + 6, w: 24, h: 36 },
            { x: cx + 38, w: 16, h: 26 },
          ];
          for (const sp of spires) {
            for (let row = 0; row < sp.h; row++) {
              const span = Math.max(1, Math.round((row / sp.h) * sp.w));
              const sx = sp.x + Math.floor((sp.w - span) / 2);
              const sy = ch - 12 - sp.h + row;
              px(sx, sy, span, 1, PALETTE_HEX.teal);
              px(sx, sy, Math.max(1, Math.floor(span * 0.45)), 1, PALETTE_HEX.sky);
              if (row < 8 || row % 5 === 0) px(sx, sy, 1, 1, PALETTE_HEX.cyan);
            }
          }
          px(cx - 3, ch - 18, 6, 3, PALETTE_HEX.cyan);
          for (let i = 0; i < 16; i++) {
            px((i * 29 + 11) % cw, 5 + ((i * 7) % (ch - 18)), 1, 1, PALETTE_HEX.white);
          }
        } else if (theme === 'forest') {
          px(0, ch - 9, cw, 9, THEME_HEX.sporeDark);
          px(0, ch - 10, cw, 2, PALETTE_HEX.teal);
          const trees = [cx - 95, cx - 52, cx + 44, cx + 88];
          for (const tx of trees) {
            px(tx, 5, 9, ch - 14, PALETTE_HEX.navy);
            px(tx + 2, 6, 3, ch - 16, PALETTE_HEX.black);
            px(tx - 10, 2, 29, 9, THEME_HEX.sporeDark);
            px(tx - 6, 4, 21, 5, PALETTE_HEX.teal);
          }
          const shrooms = [cx - 30, cx - 10, cx + 16, cx + 32];
          for (const mx of shrooms) {
            px(mx, ch - 15, 2, 6, PALETTE_HEX.silver);
            px(mx - 3, ch - 18, 8, 3, PALETTE_HEX.red);
            px(mx - 2, ch - 19, 6, 2, THEME_HEX.debuffLock);
          }
          for (let i = 0; i < 14; i++) {
            px(cx - 110 + i * 16, 8 + ((i * 11) % 20), 2, 2, i % 2 === 0 ? PALETTE_HEX.lime : THEME_HEX.debuffLock);
          }
        } else if (theme === 'forge') {
          px(0, ch - 10, cw, 10, THEME_HEX.parchmentMid);
          px(cx - 46, ch - 26, 36, 16, THEME_HEX.copperMid);
          px(cx - 42, ch - 34, 14, 10, PALETTE_HEX.purple);
          px(cx - 34, ch - 18, 16, 6, PALETTE_HEX.orange);
          px(cx - 30, ch - 16, 8, 4, PALETTE_HEX.yellow);
          px(cx + 4, ch - 19, 18, 4, PALETTE_HEX.silver);
          px(cx + 8, ch - 15, 10, 5, PALETTE_HEX.slate);
          px(cx + 32, ch - 20, 14, 10, THEME_HEX.copperMid);
          px(cx + 33, ch - 19, 12, 1, PALETTE_HEX.red);
          for (let i = 0; i < 10; i++) {
            px(cx - 34 + ((i * 7) % 18), 7 + ((i * 5) % 18), 1, 1, i % 2 === 0 ? PALETTE_HEX.yellow : PALETTE_HEX.orange);
          }
        } else {
          px(0, ch - 10, cw, 10, THEME_HEX.fogIndigo);
          px(cx - 32, ch - 14, 64, 4, PALETTE_HEX.blue);
          px(cx - 22, ch - 18, 44, 4, PALETTE_HEX.slate);
          px(cx - 10, 6, 20, ch - 24, PALETTE_HEX.navy);
          px(cx - 8, 4, 16, 3, PALETTE_HEX.slate);
          px(cx - 4, 11, 8, 8, PALETTE_HEX.orange);
          px(cx - 2, 13, 4, 4, PALETTE_HEX.yellow);
          px(cx - 3, 23, 6, 2, PALETTE_HEX.yellow);
          px(cx - 90, ch - 15, 48, 2, PALETTE_HEX.silver);
          px(cx + 42, ch - 17, 56, 2, PALETTE_HEX.silver);
        }
        tex.refresh();
      }
    }

    const bannerImg = this.add.image(x, y, texKey).setOrigin(0, 0).setDisplaySize(w, h);
    root.add(bannerImg);

    const frame = this.add.graphics();
    frame.lineStyle(2, THEME_NUM.copperMid, 0.9);
    frame.strokeRect(x, y, w, h);
    root.add(frame);
  }
}
