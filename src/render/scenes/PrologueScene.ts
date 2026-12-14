import Phaser from 'phaser';
import { accountLevelFromXp } from '../../core/meta/progression';
import type { UnlockToken } from '../../core/types';
import { getAppContext } from '../appContext';
import { createPixelText } from '../text';
import { trackEvent } from '../telemetry';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';

export interface PrologueSceneData {
  completedIndex?: number;
  won?: boolean;
}

const BRIEFING_CARDS: ReadonlyArray<{
  title: string;
  accent: number;
  titleColor: string;
  iconKey: string;
  iconFrame: number;
  iconScale: number;
  lines: string[];
}> = [
  {
    title: '1. 光雾博弈（核心机制）',
    accent: THEME_NUM.emberOrange,
    titleColor: THEME_HEX.emberYellow,
    iconKey: 'core',
    iconFrame: 0,
    iconScale: 0.72,
    lines: [
      '• 暗雾格禁止建塔，暗雾中的怪防御塔无法锁定且法术减伤 50%。',
      '• 拖拽地图空白处（或点 ⟲/⟳、按 A/D）随时转动灯塔主光束。',
      '• 强光束区内塔伤 +25%、敌速 -15%；礁石会挡光，每波雾潮收缩。',
    ],
  },
  {
    title: '2. 双资源与双阶段',
    accent: THEME_NUM.energyMain,
    titleColor: THEME_HEX.energyBright,
    iconKey: 'ui_icons',
    iconFrame: 2,
    iconScale: 2,
    lines: [
      '• 蓝色【能量】用于打牌；橙色【物资】靠杀怪/清波获取，用于建塔升级。',
      '• 整备期建塔原价；开波后建塔/陷阱/路障临时 +1 能量，法术牌不变。',
      '• 波次出怪完毕可提前召下一波拿额外物资与能量奖励。',
    ],
  },
  {
    title: '3. 子弹时间与战术暂停',
    accent: THEME_NUM.frostMain,
    titleColor: THEME_HEX.frostBright,
    iconKey: 'card_icons',
    iconFrame: 4,
    iconScale: 1.8,
    lines: [
      '• 波次中选牌/拖牌瞄准自动触发 0.25× 子弹时间，操作从容不手忙脚乱。',
      '• 随时发动战术暂停：暂停期间照样可以出牌、建塔与转光束！',
      '• 手牌不顺时选中后点【重铸】可花 1 能量换牌；随时可点 ? 看指南。',
    ],
  },
  {
    title: '4. 特殊地形与 Lv.3 觉醒',
    accent: THEME_NUM.copperBright,
    titleColor: THEME_HEX.emberOrange,
    iconKey: 'tower_arrow_tower',
    iconFrame: 2,
    iconScale: 1.5,
    lines: [
      '• 高台(+0.6格射程/+15%伤)·泥沼(减速25%)·古灯座(扩光/+14%攻速)。',
      '• 点击已建防御塔可花物资升级，升至 Lv.3 解锁 A / B 双路线觉醒！',
      '• 冰冻减速 + 燃烧/火球 + 强光束增伤，轻松清场守住灯塔。',
    ],
  },
];

export class PrologueScene extends Phaser.Scene {
  private currentBattleIndex = 0;
  private lastData: PrologueSceneData | undefined;
  private victoryAlreadyDone = false;
  private victoryGranted = false;
  private root: Phaser.GameObjects.Container | null = null;

  constructor() {
    super({ key: 'PrologueScene' });
  }

  create(data?: PrologueSceneData): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    this.lastData = data;
    this.victoryGranted = false;
    const ctx = getAppContext(this);
    const total = ctx.config.prologue.battles.length;

    if (typeof data?.completedIndex === 'number') {
      if (data.won) {
        this.currentBattleIndex = data.completedIndex + 1;
      } else {
        this.currentBattleIndex = data.completedIndex;
      }
    } else {
      this.currentBattleIndex = 0;
    }

    if (this.currentBattleIndex >= total) {
      this.applyVictoryRewardsOnce();
      this.renderVictoryScreen();
    } else {
      this.renderBriefingScreen();
    }

    bindLayoutModeChange(this, () => {
      if (this.currentBattleIndex >= total) {
        this.renderVictoryScreen();
      } else {
        this.renderBriefingScreen();
      }
    });

    this.events.once('shutdown', () => {
      this.root?.destroy(true);
      this.root = null;
    });
  }

  private renderBriefingScreen(): void {
    this.root?.destroy(true);
    const root = this.add.container(0, 0);
    this.root = root;

    const ctx = getAppContext(this);
    const m = getUiMetrics(this);
    const cx = Math.round(m.width / 2);
    const data = this.lastData;

    root.add(
      createPixelText(this, m.isPortrait ? 16 : 28, 16, '引导首战 · 核心玩法速览', {
        size: m.isPortrait ? 18 : 20,
        color: THEME_HEX.emberYellow,
      }),
    );
    root.add(
      createPixelText(
        this,
        m.isPortrait ? 16 : 28,
        46,
        data?.won === false
          ? '灯塔失守了！先回顾一下光雾与战术暂停技巧，再试一次：'
          : '花 20 秒了解 4 条核心规则，随后进入 3 波实战教学：',
        {
          size: 12,
          color: data?.won === false ? THEME_HEX.hpBright : THEME_HEX.textSecondary,
          wordWrapWidth: m.width - 32,
        },
      ),
    );

    root.add(
      new Button(this, m.width - (m.isPortrait ? 108 : 124), 14, {
        id: 'prologue.skip',
        label: '跳过教学',
        width: m.isPortrait ? 92 : 96,
        height: m.isPortrait ? 32 : 30,
        fontSize: 12,
        variant: 'secondary',
        onClick: () => {
          if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
          this.scene.start('MainMenuScene');
        },
      }),
    );

    if (m.isPortrait) {
      const cardW = m.width - 32;
      const cardH = 154;
      const startX = 16;
      const startY = 88;
      const gapY = 12;

      BRIEFING_CARDS.forEach((c, idx) => {
        const y = startY + idx * (cardH + gapY);
        root.add(
          new Panel(this, startX, y, cardW, cardH, {
            bgColor: THEME_NUM.bgDark,
            innerBorderColor: c.accent,
          }),
        );
        if (this.textures.exists(c.iconKey)) {
          root.add(
            this.add
              .image(startX + 26, y + 24, c.iconKey, c.iconFrame)
              .setScale(c.iconScale)
              .setOrigin(0.5, 0.5),
          );
        }
        root.add(
          createPixelText(this, startX + 50, y + 14, c.title, {
            size: 14,
            color: c.titleColor,
          }),
        );
        root.add(
          createPixelText(this, startX + 14, y + 44, c.lines.join('\n'), {
            size: 12,
            color: THEME_HEX.textPrimary,
            wordWrapWidth: cardW - 28,
            lineSpacing: 5,
          }),
        );
      });

      root.add(
        new Button(this, cx - 180, m.height - 154, {
          id: 'prologue.startBattle',
          label: data?.won === false ? '重新挑战引导首战' : '进入引导首战（3 波实战）',
          width: 360,
          height: 48,
          fontSize: 15,
          variant: 'primary',
          onClick: () => {
            trackEvent('prologue_start');
            this.scene.start('BattleScene', { prologueIndex: this.currentBattleIndex });
          },
        }),
      );

      root.add(
        new Button(this, cx - 180, m.height - 96, {
          id: 'prologue.skipToRun',
          label: '老玩家免教学 · 直入正式远征 →',
          width: 360,
          height: 38,
          fontSize: 13,
          variant: 'secondary',
          onClick: () => this.skipDirectlyToExpedition(),
        }),
      );

      root.add(
        createPixelText(
          this,
          cx,
          m.height - 46,
          '通关引导首战额外奖 80 经验直接升至 2 级解锁新卡；亦可随时一键直入远征',
          {
            size: 11,
            color: THEME_HEX.frostBright,
            align: 'center',
            wordWrapWidth: m.width - 40,
            originX: 0.5,
          },
        ),
      );
      return;
    }

    const cardW = 444;
    const cardH = 166;
    const startX = 28;
    const startY = 74;
    const gapX = 16;
    const gapY = 14;

    BRIEFING_CARDS.forEach((c, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);

      root.add(
        new Panel(this, x, y, cardW, cardH, {
          bgColor: THEME_NUM.bgDark,
          innerBorderColor: c.accent,
        }),
      );

      if (this.textures.exists(c.iconKey)) {
        root.add(
          this.add
            .image(x + 28, y + 26, c.iconKey, c.iconFrame)
            .setScale(c.iconScale)
            .setOrigin(0.5, 0.5),
        );
      }

      root.add(
        createPixelText(this, x + 52, y + 15, c.title, {
          size: 14,
          color: c.titleColor,
        }),
      );
      root.add(
        createPixelText(this, x + 16, y + 48, c.lines.join('\n'), {
          size: 12,
          color: THEME_HEX.textPrimary,
          wordWrapWidth: cardW - 32,
          lineSpacing: 6,
        }),
      );
    });

    root.add(
      new Button(this, cx - 280, m.height - 92, {
        id: 'prologue.startBattle',
        label: data?.won === false ? '重新挑战引导首战' : '进入引导首战（3 波实战）',
        width: 280,
        height: 40,
        fontSize: 14,
        variant: 'primary',
        onClick: () => {
          trackEvent('prologue_start');
          this.scene.start('BattleScene', { prologueIndex: this.currentBattleIndex });
        },
      }),
    );

    root.add(
      new Button(this, cx + 16, m.height - 92, {
        id: 'prologue.skipToRun',
        label: '跳过引导 · 直入正式远征 →',
        width: 264,
        height: 40,
        fontSize: 13,
        variant: 'secondary',
        onClick: () => this.skipDirectlyToExpedition(),
      }),
    );

    root.add(
      createPixelText(
        this,
        cx,
        m.height - 36,
        '通关引导首战奖励 80 灯塔经验，直接升至 2 级并解锁新卡牌与自定义模式（战斗中按 H 随时打开本指南）',
        {
          size: 12,
          color: THEME_HEX.frostBright,
          originX: 0.5,
        },
      ),
    );
  }

  private skipDirectlyToExpedition(): void {
    const ctx = getAppContext(this);
    ctx.commitProfile((p) => (p.prologueDone ? p : { ...p, prologueDone: true }));
    if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
    if (ctx.flow.can('NEW_RUN')) ctx.flow.send('NEW_RUN');
    this.scene.start('KeeperSelectScene');
  }

  private applyVictoryRewardsOnce(): void {
    if (this.victoryGranted) return;
    this.victoryGranted = true;
    const ctx = getAppContext(this);
    this.victoryAlreadyDone = ctx.profile.prologueDone;

    ctx.commitProfile((p) => {
      const nextXp = this.victoryAlreadyDone ? p.account.xp : p.account.xp + 80;
      const lvl = accountLevelFromXp(nextXp, ctx.config.balance).level;
      const tokenSet = new Set<UnlockToken>(p.unlocks);
      for (const ul of ctx.config.unlocks) {
        if (ul.level <= lvl) {
          for (const tok of ul.tokens) tokenSet.add(tok);
        }
      }
      return {
        ...p,
        prologueDone: true,
        account: { level: lvl, xp: nextXp },
        unlocks: Array.from(tokenSet),
      };
    });

    if (!this.victoryAlreadyDone) {
      trackEvent('prologue_end');
      ctx.audio.playSfx('sfx_levelup');
    }
  }

  private renderVictoryScreen(): void {
    this.root?.destroy(true);
    const root = this.add.container(0, 0);
    this.root = root;

    const ctx = getAppContext(this);
    const m = getUiMetrics(this);
    const cx = Math.round(m.width / 2);
    const alreadyDone = this.victoryAlreadyDone;

    const panelW = m.isPortrait ? m.width - 32 : 680;
    const panelH = m.isPortrait ? 620 : 380;
    const px = Math.round((m.width - panelW) / 2);
    const py = Math.round((m.height - panelH) / 2);

    root.add(
      new Panel(this, px, py, panelW, panelH, {
        bgColor: THEME_NUM.bgMid,
        innerBorderColor: THEME_NUM.emberOrange,
      }),
    );

    if (this.textures.exists('core')) {
      root.add(this.add.image(cx, py + 44, 'core', 0).setScale(1.1));
    }

    root.add(
      createPixelText(this, cx, py + 86, '★ 引导首战 · 胜利毕业！', {
        size: 24,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
      }),
    );

    root.add(
      createPixelText(
        this,
        cx,
        py + 124,
        '你已掌握光雾博弈、冰火热震组合技与防御塔 Lv.3 觉醒，准备好踏上正式远征吧！',
        {
          size: 12,
          color: THEME_HEX.textPrimary,
          align: 'center',
          wordWrapWidth: panelW - 44,
          originX: 0.5,
        },
      ),
    );

    const rewardCards: ReadonlyArray<{ title: string; detail: string; accent: number; color: string }> = [
      {
        title: alreadyDone ? '实战复训完成' : '灯塔升至 Lv.2',
        detail: alreadyDone ? '核心技巧已温习完毕' : '获得 +80 灯塔经验值',
        accent: THEME_NUM.emberOrange,
        color: THEME_HEX.emberYellow,
      },
      {
        title: '解锁 3 张新卡牌',
        detail: '【热能核心】·【导电体】·【导雷晶塔】',
        accent: THEME_NUM.energyMain,
        color: THEME_HEX.energyBright,
      },
      {
        title: '解锁新玩法',
        detail: '自定义模式现已开放',
        accent: THEME_NUM.frostMain,
        color: THEME_HEX.frostBright,
      },
    ];

    if (m.isPortrait) {
      const rw = panelW - 40;
      const rh = 78;
      rewardCards.forEach((rc, i) => {
        const ry = py + 178 + i * (rh + 12);
        root.add(
          new Panel(this, px + 20, ry, rw, rh, {
            bgColor: THEME_NUM.bgDark,
            innerBorderColor: rc.accent,
          }),
        );
        root.add(
          createPixelText(this, cx, ry + 18, rc.title, {
            size: 15,
            color: rc.color,
            originX: 0.5,
          }),
        );
        root.add(
          createPixelText(this, cx, ry + 48, rc.detail, {
            size: 12,
            color: THEME_HEX.textPrimary,
            align: 'center',
            wordWrapWidth: rw - 24,
            originX: 0.5,
          }),
        );
      });

      root.add(
        new Button(this, cx - 180, py + panelH - 134, {
          id: 'prologue.startExpedition',
          label: '立即开启正式远征 →',
          width: 360,
          height: 50,
          fontSize: 16,
          variant: 'primary',
          onClick: () => {
            if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
            if (ctx.flow.can('NEW_RUN')) ctx.flow.send('NEW_RUN');
            this.scene.start('KeeperSelectScene');
          },
        }),
      );
      root.add(
        new Button(this, cx - 180, py + panelH - 72, {
          id: 'prologue.returnMenu',
          label: '返回主菜单',
          width: 360,
          height: 44,
          fontSize: 14,
          variant: 'secondary',
          onClick: () => {
            if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
            this.scene.start('MainMenuScene');
          },
        }),
      );
      return;
    }

    const rw = 196;
    const rh = 92;
    const rgap = 16;
    const rStartX = Math.round(cx - (rw * 3 + rgap * 2) / 2);
    const ry = py + 162;

    rewardCards.forEach((rc, i) => {
      const rx = rStartX + i * (rw + rgap);
      root.add(
        new Panel(this, rx, ry, rw, rh, {
          bgColor: THEME_NUM.bgDark,
          innerBorderColor: rc.accent,
        }),
      );
      root.add(
        createPixelText(this, rx + rw / 2, ry + 20, rc.title, {
          size: 13,
          color: rc.color,
          originX: 0.5,
        }),
      );
      root.add(
        createPixelText(this, rx + rw / 2, ry + 48, rc.detail, {
          size: 11,
          color: THEME_HEX.textPrimary,
          align: 'center',
          wordWrapWidth: rw - 16,
          lineSpacing: 3,
          originX: 0.5,
        }),
      );
    });

    root.add(
      new Button(this, cx - 208, py + panelH - 76, {
        id: 'prologue.startExpedition',
        label: '立即开启正式远征 →',
        width: 240,
        height: 42,
        fontSize: 15,
        variant: 'primary',
        onClick: () => {
          if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
          if (ctx.flow.can('NEW_RUN')) ctx.flow.send('NEW_RUN');
          this.scene.start('KeeperSelectScene');
        },
      }),
    );

    root.add(
      new Button(this, cx + 48, py + panelH - 76, {
        id: 'prologue.returnMenu',
        label: '返回主菜单',
        width: 160,
        height: 42,
        fontSize: 14,
        variant: 'secondary',
        onClick: () => {
          if (ctx.flow.can('PROLOGUE_END')) ctx.flow.send('PROLOGUE_END');
          this.scene.start('MainMenuScene');
        },
      }),
    );
  }
}
