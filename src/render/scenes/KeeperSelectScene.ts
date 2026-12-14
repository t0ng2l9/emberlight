import Phaser from 'phaser';
import { IS_DEMO_BUILD, isKeeperAllowedInBuild } from '../../core/buildTarget';
import { formatAscensionCompactSummary } from '../../core/meta/ascension';
import { dailyConfig, formatDateKeyFromTimestamp } from '../../core/meta/daily';
import { masteryLevelFromXp } from '../../core/meta/progression';
import { isUnlocked } from '../../core/meta/unlocks';
import { RunManager } from '../../core/run/runManager';
import type { KeeperId, RunSave } from '../../core/types';
import { getAppContext } from '../appContext';
import { PALETTE_HEX, PALETTE_NUM, paletteNumber } from '../palette';
import { createPixelText } from '../text';
import { trackEvent } from '../telemetry';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { AscensionSummaryModal } from '../ui/AscensionSummaryModal';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { Toast } from '../ui/Toast';

export class KeeperSelectScene extends Phaser.Scene {
  private mode: RunSave['mode'] = 'standard';
  private selectedKeeper: KeeperId = 'lamplighter';
  private ascension = 0;
  private useAltRelic = false;
  private customSeed = 20261205;
  private selectedModifiers = new Set<string>();
  private contentContainer: Phaser.GameObjects.Container | null = null;
  private toastView: Toast | null = null;

  constructor() {
    super({ key: 'KeeperSelectScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    ctx.audio.playBgm('bgm_menu');

    this.mode = 'standard';
    this.selectedKeeper = 'lamplighter';
    this.ascension = 0;
    this.useAltRelic = false;
    this.selectedModifiers.clear();

    this.toastView = new Toast(this);
    this.renderUi();

    bindLayoutModeChange(this, () => this.renderUi());

    this.events.once('shutdown', () => {
      this.contentContainer?.destroy(true);
      this.contentContainer = null;
      this.toastView?.destroy();
      this.toastView = null;
    });
  }

  private renderUi(): void {
    if (this.contentContainer) {
      this.contentContainer.destroy(true);
    }
    const ctx = getAppContext(this);
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.contentContainer = root;

    const dailyUnlocked = isUnlocked(ctx.profile, ctx.config, { type: 'account', level: 3 }, 'mode:daily');
    const customUnlocked = isUnlocked(ctx.profile, ctx.config, { type: 'account', level: 5 }, 'mode:custom');

    root.add(
      createPixelText(this, m.isPortrait ? 16 : 20, 14, '选择守夜人', {
        size: 20,
        color: THEME_HEX.emberYellow,
      }),
    );

    const modeDefs: Array<{
      mode: RunSave['mode'];
      id: string;
      label: string;
      unlocked: boolean;
    }> = [
      { mode: 'standard', id: 'keeper.mode.standard', label: '标准远征', unlocked: true },
      {
        mode: 'daily',
        id: 'keeper.mode.daily',
        label: dailyUnlocked ? '每日雾潮' : '每日(灯3)',
        unlocked: dailyUnlocked,
      },
      {
        mode: 'custom',
        id: 'keeper.mode.custom',
        label: customUnlocked ? '自定义' : '自定义(灯2)',
        unlocked: customUnlocked,
      },
    ];

    modeDefs.forEach((md, i) => {
      const mx = m.isPortrait ? 16 + i * 172 : 236 + i * 188;
      const my = m.isPortrait ? 52 : 12;
      const mw = m.isPortrait ? 164 : 176;
      const mh = m.isPortrait ? 34 : 30;
      const btn = new Button(this, mx, my, {
        id: md.id,
        label: md.label,
        width: mw,
        height: mh,
        fontSize: 13,
        disabled: !md.unlocked,
        bgColor: this.mode === md.mode ? PALETTE_NUM.blue : PALETTE_NUM.navy,
        onClick: () => {
          this.mode = md.mode;
          if (this.mode === 'daily') {
            const today = formatDateKeyFromTimestamp(Date.now());
            const dc = dailyConfig(today, ctx.config);
            this.selectedKeeper = dc.keeper;
          }
          this.renderUi();
        },
      });
      root.add(btn);
    });

    root.add(
      new Button(this, m.width - (m.isPortrait ? 108 : 116), 12, {
        id: 'keeper.back',
        label: '返回',
        width: m.isPortrait ? 92 : 96,
        height: m.isPortrait ? 34 : 30,
        fontSize: 13,
        onClick: () => {
          if (ctx.flow.can('BACK')) ctx.flow.send('BACK');
          this.scene.start('MainMenuScene');
        },
      }),
    );

    // 4 keeper cards (4x1 in landscape, 2x2 in portrait)
    const keepers = Array.from(ctx.config.keepers.values());
    keepers.forEach((k, idx) => {
      const allowedInBuild = isKeeperAllowedInBuild(k.id);
      const unlocked =
        allowedInBuild &&
        (this.mode === 'daily' ||
          isUnlocked(ctx.profile, ctx.config, k.unlock, `keeper:${k.id}`));
      const isSelected = this.selectedKeeper === k.id;
      const kw = m.isPortrait ? 248 : 220;
      const kh = m.isPortrait ? 202 : 244;
      const kx = m.isPortrait ? 16 + (idx % 2) * 260 : 20 + idx * 232;
      const ky = m.isPortrait ? 96 + Math.floor(idx / 2) * 210 : 56;
      const pSize = m.isPortrait ? 76 : 96;
      const pCenterY = ky + (m.isPortrait ? 48 : 60);

      const cardPanel = new Panel(this, kx, ky, kw, kh, {
        bgColor: isSelected ? THEME_NUM.bgMid : THEME_NUM.bgDark,
        innerBorderColor: isSelected ? paletteNumber(k.color) : THEME_NUM.copperMid,
      });
      root.add(cardPanel);

      if (isSelected) {
        const aura = this.add
          .circle(kx + kw / 2, pCenterY, m.isPortrait ? 44 : 56, paletteNumber(k.color), 0.2)
          .setBlendMode(Phaser.BlendModes.ADD);
        root.add(aura);
      }

      const hdKey = `keeper_hd_${k.id}`;
      const hasHd = this.textures.exists(hdKey);
      const pFrame = this.add.graphics();
      const px0 = kx + Math.round(kw / 2) - Math.round(pSize / 2) - 1;
      const py0 = pCenterY - Math.round(pSize / 2) - 1;
      pFrame.fillStyle(THEME_NUM.bgDeepest, 1);
      pFrame.fillRect(px0 - 2, py0 - 2, pSize + 6, pSize + 6);
      pFrame.lineStyle(2, isSelected ? paletteNumber(k.color) : THEME_NUM.copperMid, 0.95);
      pFrame.strokeRect(px0 - 1, py0 - 1, pSize + 4, pSize + 4);
      root.add(pFrame);

      const portrait = hasHd
        ? this.add.image(kx + kw / 2, pCenterY, hdKey).setDisplaySize(pSize, pSize).setOrigin(0.5, 0.5)
        : this.add
            .image(kx + kw / 2, pCenterY, 'keeper_portraits', k.portraitFrame)
            .setScale(m.isPortrait ? 1.6 : 2)
            .setOrigin(0.5, 0.5);
      if (!unlocked) {
        portrait.setTint(THEME_NUM.bgLight).setAlpha(0.32);
      }
      root.add(portrait);

      const rivets = this.add.graphics();
      const rivetCol = isSelected ? THEME_NUM.emberYellow : THEME_NUM.copperBright;
      rivets.fillStyle(rivetCol, 0.9);
      rivets.fillRect(px0 - 1, py0 - 1, 3, 3);
      rivets.fillRect(px0 + pSize, py0 - 1, 3, 3);
      rivets.fillRect(px0 - 1, py0 + pSize, 3, 3);
      rivets.fillRect(px0 + pSize, py0 + pSize, 3, 3);
      root.add(rivets);

      if (!unlocked && this.textures.exists('ui_icons')) {
        root.add(this.add.image(kx + kw / 2, pCenterY, 'ui_icons', 13).setScale(2.2));
      }

      root.add(
        createPixelText(this, kx + kw / 2, ky + (m.isPortrait ? 94 : 118), `${k.title}·${k.name}`, {
          size: 14,
          color: unlocked ? THEME_HEX.emberYellow : THEME_HEX.textMuted,
          originX: 0.5,
          originY: 0,
        }),
      );

      if (unlocked) {
        const kStat = ctx.profile.keepers[k.id]!;
        const mLvl = masteryLevelFromXp(kStat.masteryXp, ctx.config.balance);
        root.add(
          createPixelText(
            this,
            kx + kw / 2,
            ky + (m.isPortrait ? 116 : 144),
            `熟练Lv.${mLvl} HP ${k.coreHp} 胜${kStat.wins}`,
            { size: m.isPortrait ? 11 : 12, color: PALETTE_HEX.silver, originX: 0.5 },
          ),
        );
        const relId = isSelected && this.useAltRelic ? k.altStarterRelic : k.starterRelic;
        const relDef = ctx.config.relics.get(relId);
        root.add(
          createPixelText(
            this,
            kx + kw / 2,
            ky + (m.isPortrait ? 136 : 166),
            `遗物：${relDef?.name ?? relId}`,
            {
              size: m.isPortrait ? 11 : 12,
              color: THEME_HEX.frostMain,
              originX: 0.5,
            },
          ),
        );
      } else {
        const unlockLabel = !allowedInBuild && IS_DEMO_BUILD
          ? '正式版解锁'
          : k.unlock.type === 'bossClear'
            ? `击败第${k.unlock.act}章Boss解锁`
            : `灯塔 Lv.${k.unlock.type === 'account' ? k.unlock.level : 1} 解锁`;
        root.add(
          createPixelText(this, kx + kw / 2, ky + (m.isPortrait ? 124 : 152), unlockLabel, {
            size: 12,
            color: THEME_HEX.hpBright,
            originX: 0.5,
          }),
        );
      }

      root.add(
        new Button(this, kx + 16, ky + kh - (m.isPortrait ? 38 : 40), {
          id: `keeper.${k.id}`,
          label: !unlocked ? '未解锁' : isSelected ? '已选择' : '选择',
          width: kw - 32,
          height: m.isPortrait ? 30 : 28,
          fontSize: 13,
          disabled: !unlocked || (this.mode === 'daily' && !isSelected),
          variant: isSelected ? 'primary' : 'secondary',
          onClick: () => {
            this.selectedKeeper = k.id;
            const stat = ctx.profile.keepers[k.id]!;
            const maxAsc = stat.maxAscension;
            this.ascension = Math.min(this.ascension, maxAsc);
            const mLvl = masteryLevelFromXp(stat.masteryXp, ctx.config.balance);
            if (mLvl < 8) this.useAltRelic = false;
            this.renderUi();
          },
        }),
      );
    });

    // Bottom detail panel
    const dpX = m.isPortrait ? 16 : 20;
    const dpY = m.isPortrait ? 520 : 312;
    const dpW = m.width - dpX * 2;
    const dpH = m.isPortrait ? 356 : 164;
    const detailPanel = new Panel(this, dpX, dpY, dpW, dpH, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.copperMid,
    });
    root.add(detailPanel);

    const kDef = ctx.config.keepers.get(this.selectedKeeper)!;
    const kStat = ctx.profile.keepers[this.selectedKeeper]!;
    const mLvl = masteryLevelFromXp(kStat.masteryXp, ctx.config.balance);

    if (this.mode === 'standard') {
      root.add(
        createPixelText(this, dpX + 16, dpY + 14, `${kDef.title}：${kDef.description}`, {
          size: m.isPortrait ? 15 : 20,
          color: THEME_HEX.textPrimary,
          wordWrapWidth: dpW - 32,
          lineSpacing: 4,
        }),
      );

      const altRel = ctx.config.relics.get(kDef.altStarterRelic);
      const altBtnY = m.isPortrait ? dpY + 78 : dpY + 52;
      root.add(
        new Button(this, dpX + 16, altBtnY, {
          id: 'keeper.altRelic',
          label:
            mLvl >= 8
              ? this.useAltRelic
                ? `备选遗物:${altRel?.name ?? ''}(已选)`
                : `切换备选:${altRel?.name ?? ''}`
              : '备选遗物(熟练8解锁)',
          width: m.isPortrait ? dpW - 32 : 320,
          height: m.isPortrait ? 38 : 30,
          fontSize: 13,
          disabled: mLvl < 8,
          bgColor: this.useAltRelic ? PALETTE_NUM.teal : PALETTE_NUM.navy,
          onClick: () => {
            this.useAltRelic = !this.useAltRelic;
            this.renderUi();
          },
        }),
      );

      const ascY = m.isPortrait ? dpY + 134 : dpY + 52;
      const ascLblX = m.isPortrait ? dpX + 16 : 396;
      const decX = m.isPortrait ? dpX + dpW - 220 : 620;
      const incX = m.isPortrait ? dpX + dpW - 168 : 662;
      const sumX = m.isPortrait ? dpX + dpW - 114 : 708;
      root.add(
        createPixelText(this, ascLblX, ascY + 8, `誓约等级: ${this.ascension} / ${kStat.maxAscension}`, {
          size: 13,
          color: THEME_HEX.emberYellow,
        }),
      );
      root.add(
        new Button(this, decX, ascY, {
          id: 'keeper.asc.dec',
          label: '-',
          width: m.isPortrait ? 44 : 34,
          height: m.isPortrait ? 36 : 30,
          fontSize: 16,
          disabled: this.ascension <= 0,
          onClick: () => {
            this.ascension = Math.max(0, this.ascension - 1);
            this.renderUi();
          },
        }),
      );
      root.add(
        new Button(this, incX, ascY, {
          id: 'keeper.asc.inc',
          label: '+',
          width: m.isPortrait ? 44 : 34,
          height: m.isPortrait ? 36 : 30,
          fontSize: 16,
          disabled: this.ascension >= kStat.maxAscension,
          onClick: () => {
            this.ascension = Math.min(kStat.maxAscension, this.ascension + 1);
            this.renderUi();
          },
        }),
      );
      root.add(
        new Button(this, sumX, ascY, {
          id: 'keeper.asc.summary',
          label: '累计总览',
          width: m.isPortrait ? 98 : 108,
          height: m.isPortrait ? 36 : 30,
          fontSize: 12,
          variant: 'secondary',
          onClick: () => {
            new AscensionSummaryModal(this, this.ascension, kStat.maxAscension);
          },
        }),
      );

      const curAscDesc =
        ctx.config.ascension.find((a) => a.level === this.ascension)?.description ?? '';
      const ascHeadline =
        this.ascension === 0
          ? '誓约 0：标准难度。获胜可解锁下一级誓约（各等级效果累计叠加）。'
          : `累计生效 1~${this.ascension} 级 · 本级新增：${curAscDesc}`;
      root.add(
        createPixelText(this, dpX + 16, m.isPortrait ? dpY + 186 : dpY + 92, ascHeadline, {
          size: m.isPortrait ? 13 : 12,
          color: this.ascension > 0 ? THEME_HEX.textPrimary : THEME_HEX.textSecondary,
          wordWrapWidth: dpW - 32,
          lineSpacing: 4,
        }),
      );
      if (this.ascension > 0) {
        const compact = formatAscensionCompactSummary(
          ctx.config,
          this.ascension,
          m.isPortrait ? 10 : 7,
        );
        root.add(
          createPixelText(this, dpX + 16, m.isPortrait ? dpY + 236 : dpY + 116, `当前叠加：${compact}`, {
            size: m.isPortrait ? 12 : 11,
            color: THEME_HEX.emberYellow,
            wordWrapWidth: dpW - 32,
            lineSpacing: 4,
          }),
        );
      }
    } else if (this.mode === 'daily') {
      const today = formatDateKeyFromTimestamp(Date.now());
      const dc = dailyConfig(today, ctx.config);
      const best = ctx.profile.daily[String(today)] ?? 0;
      const modNames = dc.modifiers
        .map((id) => ctx.config.modifiers.get(id)?.name ?? id)
        .join(' + ');
      root.add(
        createPixelText(this, dpX + 16, dpY + 18, `每日雾潮 · 日期 ${today} · 固定种子 ${dc.seed}`, {
          size: m.isPortrait ? 13 : 10,
          color: THEME_HEX.frostMain,
          wordWrapWidth: dpW - 32,
        }),
      );
      root.add(
        createPixelText(this, dpX + 16, dpY + 62, `今日修正：${modNames}`, {
          size: m.isPortrait ? 13 : 10,
          color: THEME_HEX.emberYellow,
          wordWrapWidth: dpW - 32,
        }),
      );
      root.add(
        createPixelText(
          this,
          dpX + 16,
          dpY + 112,
          `今日最高分：${best}（每日模式全卡池与全遗物池开放）`,
          {
            size: m.isPortrait ? 13 : 10,
            color: THEME_HEX.textSecondary,
            wordWrapWidth: dpW - 32,
          },
        ),
      );
    } else {
      root.add(
        createPixelText(this, dpX + 16, dpY + 14, `自定义种子: ${this.customSeed}（不计经验/成就）`, {
          size: m.isPortrait ? 12 : 10,
          color: THEME_HEX.emberOrange,
        }),
      );
      root.add(
        new Button(this, m.isPortrait ? dpX + dpW - 134 : 448, dpY + 8, {
          id: 'custom.seed',
          label: '随机种子',
          width: 118,
          height: m.isPortrait ? 30 : 26,
          fontSize: 10,
          onClick: () => {
            this.customSeed = (this.customSeed * 1664525 + 1013904223) >>> 0;
            this.renderUi();
          },
        }),
      );

      const mods = Array.from(ctx.config.modifiers.values());
      const cols = m.isPortrait ? 3 : mods.length > 12 ? 5 : 4;
      const gap = 8;
      const btnW = Math.floor((dpW - 32 - (cols - 1) * gap) / cols);
      const rowH = m.isPortrait ? 44 : 38;
      mods.forEach((mod, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const active = this.selectedModifiers.has(mod.id);
        root.add(
          new Button(this, dpX + 16 + col * (btnW + gap), dpY + 46 + row * rowH, {
            id: `custom.modifier.${mod.id}`,
            label: `${active ? '✓' : ' '} ${mod.name}`,
            width: btnW,
            height: m.isPortrait ? 36 : 30,
            fontSize: m.isPortrait ? 11 : 10,
            bgColor: active ? PALETTE_NUM.teal : PALETTE_NUM.navy,
            onClick: () => {
              if (this.selectedModifiers.has(mod.id)) {
                this.selectedModifiers.delete(mod.id);
              } else {
                this.selectedModifiers.add(mod.id);
              }
              this.renderUi();
            },
          }),
        );
      });
    }

    const startW = m.isPortrait ? 360 : 272;
    const startH = m.isPortrait ? 48 : 38;
    root.add(
      new Button(this, Math.round((m.width - startW) / 2), m.height - startH - 14, {
        id: 'keeper.start',
        label: '启程远征',
        width: startW,
        height: startH,
        fontSize: m.isPortrait ? 17 : 15,
        variant: 'primary',
        onClick: () => this.startRun(),
      }),
    );
  }

  private startRun(): void {
    const ctx = getAppContext(this);
    const now = Date.now();
    let keeper: KeeperId = this.selectedKeeper;
    let seed = (now ^ (now >>> 16)) >>> 0;
    let modifiers: string[] = [];
    let asc = this.ascension;

    if (this.mode === 'daily') {
      const dc = dailyConfig(formatDateKeyFromTimestamp(Date.now()), ctx.config);
      keeper = dc.keeper;
      seed = dc.seed;
      modifiers = [...dc.modifiers];
      asc = 0;
    } else if (this.mode === 'custom') {
      seed = this.customSeed;
      modifiers = Array.from(this.selectedModifiers);
      asc = 0;
    }

    const newRun = RunManager.newRun(ctx.config, ctx.profile, {
      keeper,
      ascension: asc,
      mode: this.mode,
      modifiers,
      seed,
      useAltRelic: this.mode === 'standard' ? this.useAltRelic : false,
      now,
    });

    ctx.commitProfile((p) => ({ ...p, run: newRun }));
    trackEvent('run_start', { keeper, mode: this.mode, ascension: asc });
    if (ctx.flow.can('START_RUN')) {
      ctx.flow.send('START_RUN');
    }
    this.scene.start('RunMapScene');
  }
}
