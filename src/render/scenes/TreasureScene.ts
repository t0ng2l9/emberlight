import Phaser from 'phaser';
import { recordRelicOwned, recordRelicSeen } from '../../core/meta/codex';
import { getAppContext } from '../appContext';
import { createPixelText } from '../text';
import { THEME_HEX } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { TopBar } from '../ui/TopBar';

export class TreasureScene extends Phaser.Scene {
  private topBar: TopBar | null = null;
  private root: Phaser.GameObjects.Container | null = null;

  constructor() {
    super({ key: 'TreasureScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'treasure') {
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
          relicsSeen: [...p.codex.relicsSeen],
        },
      };
      if (pending.relicChoices && pending.relicChoices.length > 0) {
        for (const rid of pending.relicChoices) recordRelicSeen(next, rid);
      }
      if (pending.relic) recordRelicSeen(next, pending.relic);
      return next;
    });
    this.topBar = new TopBar(this);
    this.renderUi();

    bindLayoutModeChange(this, () => {
      this.topBar?.destroy();
      this.topBar = new TopBar(this);
      this.renderUi();
    });

    this.events.once('shutdown', () => {
      this.root?.destroy(true);
      this.root = null;
      this.topBar?.destroy();
      this.topBar = null;
    });
  }

  private renderUi(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'treasure') {
      this.scene.start('RunMapScene');
      return;
    }

    const tr = rm.run.pending;
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;
    this.topBar?.refresh();

    const cx = Math.round(m.width / 2);
    root.add(
      createPixelText(this, cx, m.contentY + (m.isPortrait ? 52 : 28), '远古宝箱', {
        size: m.isPortrait ? 24 : 20,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
      }),
    );

    const chestY = m.contentY + (m.isPortrait ? 210 : 124);
    const chest = this.add
      .image(cx, chestY, 'node_icons', 5)
      .setScale(m.isPortrait ? 5 : 4);
    root.add(chest);

    if (!tr.claimed && tr.relicChoices && tr.relicChoices.length >= 2) {
      root.add(
        createPixelText(
          this,
          cx,
          chestY + (m.isPortrait ? 52 : 38),
          '✦ 流派引擎宝箱 · 三选一核心遗物',
          { size: m.isPortrait ? 14 : 12, color: THEME_HEX.frostMain, originX: 0.5 },
        ),
      );
      const count = tr.relicChoices.length;
      if (m.isPortrait) {
        const cardW = m.width - 36;
        const cardH = 114;
        const startY = chestY + 86;
        tr.relicChoices.forEach((rid, idx) => {
          const def = ctx.config.relics.get(rid);
          const cy = startY + idx * (cardH + 12);
          root.add(new Panel(this, 18, cy, cardW, cardH));
          if (def) {
            root.add(this.add.image(56, cy + 56, 'relic_icons', def.iconFrame).setScale(3));
          }
          root.add(
            createPixelText(this, 92, cy + 14, def?.name ?? rid, {
              size: 14,
              color: THEME_HEX.emberYellow,
            }),
          );
          root.add(
            createPixelText(this, 92, cy + 38, def?.description ?? '', {
              size: 11,
              color: THEME_HEX.textPrimary,
              wordWrapWidth: cardW - 196,
              lineSpacing: 3,
            }),
          );
          root.add(
            new Button(this, cardW - 76, cy + 36, {
              id: `treasure.pick.${idx}`,
              label: '选择',
              width: 82,
              height: 40,
              fontSize: 13,
              variant: 'primary',
              onClick: () => this.pickTreasureRelic(idx, rid),
            }),
          );
        });
      } else {
        const cardW = 276;
        const cardH = 200;
        const gap = 18;
        const totalW = count * cardW + (count - 1) * gap;
        const startX = Math.round((m.width - totalW) / 2);
        const cardY = chestY + 66;
        tr.relicChoices.forEach((rid, idx) => {
          const def = ctx.config.relics.get(rid);
          const px = startX + idx * (cardW + gap);
          root.add(new Panel(this, px, cardY, cardW, cardH));
          if (def) {
            root.add(this.add.image(px + Math.round(cardW / 2), cardY + 34, 'relic_icons', def.iconFrame).setScale(3));
          }
          root.add(
            createPixelText(this, px + Math.round(cardW / 2), cardY + 62, def?.name ?? rid, {
              size: 13,
              color: THEME_HEX.emberYellow,
              originX: 0.5,
            }),
          );
          root.add(
            createPixelText(this, px + 14, cardY + 86, def?.description ?? '', {
              size: 11,
              color: THEME_HEX.textPrimary,
              wordWrapWidth: cardW - 28,
              lineSpacing: 4,
            }),
          );
          root.add(
            new Button(this, px + Math.round((cardW - 140) / 2), cardY + cardH - 42, {
              id: `treasure.pick.${idx}`,
              label: '选择此遗物',
              width: 140,
              height: 32,
              fontSize: 12,
              variant: 'primary',
              onClick: () => this.pickTreasureRelic(idx, rid),
            }),
          );
        });
      }
    } else if (!tr.claimed) {
      const btnW = m.isPortrait ? 280 : 224;
      const btnH = m.isPortrait ? 52 : 44;
      root.add(
        new Button(this, cx - Math.round(btnW / 2), chestY + (m.isPortrait ? 116 : 84), {
          id: 'treasure.open',
          label: '开启宝箱',
          width: btnW,
          height: btnH,
          fontSize: m.isPortrait ? 16 : 12,
          variant: 'primary',
          onClick: () => this.pickTreasureRelic(0, tr.relic),
        }),
      );
    } else {
      const def = ctx.config.relics.get(tr.relic);
      const pw = Math.min(480, m.width - 32);
      const ph = m.isPortrait ? 186 : 136;
      const px = Math.round((m.width - pw) / 2);
      const py = chestY + (m.isPortrait ? 86 : 64);
      root.add(new Panel(this, px, py, pw, ph));
      if (def) {
        root.add(
          this.add.image(px + 54, py + Math.round(ph / 2), 'relic_icons', def.iconFrame).setScale(4),
        );
      }
      root.add(
        createPixelText(this, px + 106, py + 24, `获得遗物：${def?.name ?? tr.relic}`, {
          size: m.isPortrait ? 18 : 20,
          color: THEME_HEX.emberYellow,
          wordWrapWidth: pw - 122,
        }),
      );
      root.add(
        createPixelText(this, px + 106, py + 62, def?.description ?? '', {
          size: m.isPortrait ? 13 : 11,
          color: THEME_HEX.textPrimary,
          wordWrapWidth: pw - 122,
          lineSpacing: 5,
        }),
      );

      const contW = m.isPortrait ? 280 : 224;
      const contH = m.isPortrait ? 48 : 36;
      root.add(
        new Button(this, cx - Math.round(contW / 2), m.height - contH - 36, {
          id: 'treasure.continue',
          label: '继续前行',
          width: contW,
          height: contH,
          fontSize: m.isPortrait ? 15 : 12,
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

  private pickTreasureRelic(choiceIndex: number, relicId: string): void {
    const ctx = getAppContext(this);
    ctx.commitRun((mgr) => mgr.claimTreasure(choiceIndex));
    ctx.commitProfile((p) => {
      const next = {
        ...p,
        codex: {
          ...p.codex,
          relicsSeen: [...p.codex.relicsSeen],
          relicsOwned: [...p.codex.relicsOwned],
        },
      };
      if (relicId) recordRelicOwned(next, relicId);
      return next;
    });
    ctx.audio.playSfx('sfx_relic');
    this.renderUi();
  }
}
