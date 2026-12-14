import Phaser from 'phaser';
import { accountLevelFromXp } from '../../core/meta/progression';
import { getAppContext } from '../appContext';
import { PALETTE_HEX, PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { ScrollList } from '../ui/ScrollList';

type ProfileTab = 'unlocks' | 'achievements' | 'history' | 'stats';

export class ProfileScene extends Phaser.Scene {
  private tab: ProfileTab = 'unlocks';
  private root: Phaser.GameObjects.Container | null = null;

  constructor() {
    super({ key: 'ProfileScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    ctx.audio.playBgm('bgm_menu');
    this.renderUi();

    bindLayoutModeChange(this, () => this.renderUi());

    this.events.once('shutdown', () => {
      this.root?.destroy(true);
      this.root = null;
    });
  }

  private renderUi(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;

    const lvlInfo = accountLevelFromXp(ctx.profile.account.xp, ctx.config.balance);
    root.add(
      createPixelText(
        this,
        m.isPortrait ? 14 : 20,
        14,
        `灯塔档案 · Lv.${lvlInfo.level} (${lvlInfo.intoLevel}/${lvlInfo.needed || 'MAX'} XP)`,
        { size: m.isPortrait ? 16 : 20, color: THEME_HEX.emberYellow },
      ),
    );

    root.add(
      new Button(this, m.width - (m.isPortrait ? 104 : 116), 12, {
        id: 'profile.back',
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

    const tabs: Array<{ key: ProfileTab; label: string }> = [
      { key: 'unlocks', label: `解锁轨(1-${ctx.config.balance.progression.accountMaxLevel})` },
      {
        key: 'achievements',
        label: `成就(${Object.keys(ctx.profile.achievements).length}/${ctx.config.achievements.length})`,
      },
      { key: 'history', label: `历史(${ctx.profile.history.length})` },
      { key: 'stats', label: '全局统计' },
    ];

    const formatToken = (tok: string): string => {
      const [kind, id] = tok.split(':');
      if (!id) return tok;
      if (kind === 'card') return `卡牌·${ctx.config.cards.get(id)?.name ?? id}`;
      if (kind === 'relic') return `遗物·${ctx.config.relics.get(id)?.name ?? id}`;
      if (kind === 'consumable') return `秘药·${ctx.config.consumables.get(id)?.name ?? id}`;
      if (kind === 'keeper') {
        const k = ctx.config.keepers.get(id as 'lamplighter' | 'stormcaller' | 'mistweaver' | 'ironwarden');
        return k ? `守夜人·${k.title} ${k.name}` : tok;
      }
      if (kind === 'event') return `事件·${ctx.config.events.get(id)?.title ?? id}`;
      if (kind === 'mode') return id === 'daily' ? '每日雾潮模式' : id === 'custom' ? '自定义模式' : tok;
      return tok;
    };

    tabs.forEach((t, i) => {
      const tx = m.isPortrait ? 14 + (i % 2) * 260 : 20 + i * 228;
      const ty = m.isPortrait ? 52 + Math.floor(i / 2) * 40 : 52;
      const tw = m.isPortrait ? 252 : 218;
      const th = m.isPortrait ? 34 : 30;
      root.add(
        new Button(this, tx, ty, {
          id: `profile.tab.${t.key}`,
          label: t.label,
          width: tw,
          height: th,
          fontSize: 12,
          bgColor: this.tab === t.key ? PALETTE_NUM.blue : PALETTE_NUM.navy,
          onClick: () => {
            this.tab = t.key;
            this.renderUi();
          },
        }),
      );
    });

    const listX = m.isPortrait ? 14 : 20;
    const listY = m.isPortrait ? 136 : 94;
    const listW = m.width - listX * 2;
    const listH = m.height - listY - 14;
    const innerW = listW - 36;
    const scroll = new ScrollList(this, listX, listY, listW, listH);
    root.add(scroll);

    if (this.tab === 'unlocks') {
      let y = 8;
      const rowH = m.isPortrait ? 56 : 36;
      for (const ul of ctx.config.unlocks) {
        const reached = lvlInfo.level >= ul.level;
        scroll.content.add(
          new Panel(this, 4, y, innerW, rowH, {
            bgColor: reached ? THEME_NUM.bgMid : THEME_NUM.bgDark,
            innerBorderColor: reached ? PALETTE_NUM.lime : THEME_NUM.copperMid,
          }),
        );
        scroll.content.add(
          createPixelText(
            this,
            14,
            y + 10,
            `Lv.${ul.level} ${ul.title} — ${ul.tokens.map(formatToken).join(' · ')}`,
            {
              size: 12,
              color: reached ? PALETTE_HEX.lime : THEME_HEX.textSecondary,
              wordWrapWidth: innerW - 24,
              lineSpacing: 3,
            },
          ),
        );
        y += rowH + 8;
      }
      scroll.setContentHeight(y + 16);
    } else if (this.tab === 'achievements') {
      const cols = m.isPortrait ? 1 : 2;
      const cw = m.isPortrait ? innerW : 436;
      const ch = m.isPortrait ? 64 : 56;
      ctx.config.achievements.forEach((ach, idx) => {
        const done = ctx.profile.achievements[ach.id] !== undefined;
        const ax = 4 + (idx % cols) * (cw + 8);
        const ay = 4 + Math.floor(idx / cols) * (ch + 8);
        scroll.content.add(
          new Panel(this, ax, ay, cw, ch, {
            bgColor: done ? THEME_NUM.bgMid : THEME_NUM.bgDark,
            innerBorderColor: done ? THEME_NUM.emberOrange : THEME_NUM.copperMid,
          }),
        );
        const ic = this.add.image(ax + 24, ay + Math.round(ch / 2), 'achievement_icons', ach.iconFrame).setScale(2);
        if (!done) ic.setTint(PALETTE_NUM.slate);
        scroll.content.add(ic);
        scroll.content.add(
          createPixelText(this, ax + 48, ay + 10, ach.name, {
            size: m.isPortrait ? 12 : 10,
            color: done ? THEME_HEX.emberYellow : THEME_HEX.textMuted,
          }),
        );
        scroll.content.add(
          createPixelText(this, ax + 48, ay + 32, ach.description, {
            size: m.isPortrait ? 11 : 10,
            color: THEME_HEX.textSecondary,
            wordWrapWidth: cw - 60,
          }),
        );
      });
      scroll.setContentHeight(Math.ceil(ctx.config.achievements.length / cols) * (ch + 8) + 16);
    } else if (this.tab === 'history') {
      if (ctx.profile.history.length === 0) {
        scroll.content.add(
          createPixelText(this, 20, 24, '暂无远征记录。', {
            size: m.isPortrait ? 13 : 10,
            color: THEME_HEX.textSecondary,
          }),
        );
        scroll.setContentHeight(80);
      } else {
        let y = 8;
        const rowH = m.isPortrait ? 52 : 36;
        for (const h of ctx.profile.history) {
          const kName = ctx.config.keepers.get(h.keeper)?.title ?? h.keeper;
          const resLabel =
            h.result === 'trueEnding'
              ? '真结局'
              : h.result === 'won'
                ? '胜利'
                : h.result === 'lost'
                  ? '失败'
                  : '放弃';
          scroll.content.add(
            new Panel(this, 4, y, innerW, rowH, {
              bgColor: THEME_NUM.bgDark,
              innerBorderColor:
                h.result === 'won' || h.result === 'trueEnding'
                  ? PALETTE_NUM.lime
                  : THEME_NUM.emberRed,
            }),
          );
          scroll.content.add(
            createPixelText(
              this,
              14,
              y + 10,
              `${kName} [${h.mode}] 誓${h.ascension} · ${resLabel} · 第${h.act}章${h.floor + 1}层 · 分数 ${h.score}`,
              {
                size: m.isPortrait ? 12 : 10,
                color: THEME_HEX.textPrimary,
                wordWrapWidth: innerW - 24,
                lineSpacing: 3,
              },
            ),
          );
          y += rowH + 8;
        }
        scroll.setContentHeight(y + 16);
      }
    } else {
      const t = ctx.profile.totals;
      const lines = [
        `总远征次数：${t.runs}`,
        `总胜利次数：${t.wins}`,
        `总击杀雾兽：${t.kills}`,
        `累计游玩：${Math.round(t.playTimeSec / 60)} 分钟`,
        `每日雾潮完成：${t.dailyCompleted}`,
        `第四章解锁：${ctx.profile.act4Unlocked ? '已解锁' : '未解锁'}`,
        `真结局达成：${ctx.profile.trueEndingSeen ? '已达成' : '未达成'}`,
      ];
      lines.forEach((line, i) => {
        scroll.content.add(
          createPixelText(this, 20, 16 + i * (m.isPortrait ? 40 : 32), line, {
            size: m.isPortrait ? 14 : 10,
            color: THEME_HEX.textPrimary,
          }),
        );
      });
      scroll.setContentHeight(lines.length * (m.isPortrait ? 40 : 32) + 40);
    }
  }
}
