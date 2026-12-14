import Phaser from 'phaser';
import { IS_DEMO_BUILD } from '../../core/buildTarget';
import {
  accountLevelFromXp,
  applyRunEnd,
  masteryLevelFromXp,
} from '../../core/meta/progression';
import { encodeSeedCode, formatRunBuildSummaryText } from '../../core/run/seedCode';
import { t } from '../../i18n';
import { getAppContext } from '../appContext';
import { PALETTE_HEX } from '../palette';
import { createPixelText } from '../text';
import { trackEvent } from '../telemetry';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { Panel } from '../ui/Panel';
import { Toast } from '../ui/Toast';

const TRUE_ENDING_PARAGRAPHS: readonly string[] = [
  '熄灯者的核心在炽白火光中瓦解，海面沉睡百年的迷雾轰然退散。',
  '你拾起最后一缕余烬，沿着盘旋的石阶登上灯塔之巅。',
  '灯匠的齿轮、风暴的雷核、雾语的咒纹、铁卫的盾铭——四位守夜人的信念在炉心汇聚。',
  '第一层光晕点亮雾岸，第二层光柱贯穿冰港，第三层火焰焚尽黑林。',
  '当黎明的第一道金线掠过海平线，所有迷途的航船都重新望见了归航的灯标。',
  '黑夜终会再度降临，但灯塔的火种，将永不熄灭。',
];

export class RunSummaryScene extends Phaser.Scene {
  private root: Phaser.GameObjects.Container | null = null;
  private toastView: Toast | null = null;
  private cutsceneIndex = 0;
  private showingCutscene = false;

  constructor() {
    super({ key: 'RunSummaryScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    ctx.activeBattle = null;
    this.toastView = new Toast(this);

    const rm = ctx.runManager();
    if (rm) {
      const now = Date.now();
      const summary = rm.summary(now);
      trackEvent('run_end', {
        keeper: summary.keeper,
        mode: summary.mode,
        act: summary.act,
        floor: summary.floor,
        result: summary.result,
        durationSec: Math.max(0, Math.round((now - rm.run.startedAt) / 1000)),
        ascension: summary.ascension,
      });
      const endRes = applyRunEnd(ctx.profile, ctx.config, summary, now);
      ctx.lastSummary = summary;
      ctx.lastEndRewards = {
        xpGained: endRes.xpGained,
        levelUps: endRes.levelUps,
        newUnlocks: endRes.newUnlocks,
        newAchievements: endRes.newAchievements,
        masteryUps: endRes.masteryUps,
      };
      ctx.commitProfile(() => ({
        ...endRes.profile,
        run: null,
      }));

      if (endRes.levelUps.length > 0) {
        ctx.audio.playSfx('sfx_levelup');
      }
      for (const achId of endRes.newAchievements) {
        const def = ctx.config.achievements.find((a) => a.id === achId);
        ctx.platform.unlockAchievement(achId);
        if (def) {
          ctx.audio.playSfx('sfx_achievement');
          ctx.toast(`成就达成：${def.name}`, { key: 'achievement_icons', frame: def.iconFrame });
        }
      }
    }

    const summary = ctx.lastSummary;
    if (!summary) {
      this.scene.start('MainMenuScene');
      return;
    }

    ctx.audio.playBgm('bgm_menu');

    if (summary.result === 'trueEnding') {
      this.cutsceneIndex = 0;
      this.showingCutscene = true;
      this.renderTrueEndingCutscene();
    } else {
      this.showingCutscene = false;
      this.renderSummary();
    }

    bindLayoutModeChange(this, () => {
      if (this.showingCutscene) this.renderTrueEndingCutscene();
      else this.renderSummary();
    });

    this.events.once('shutdown', () => {
      this.root?.destroy(true);
      this.root = null;
      this.toastView?.destroy();
      this.toastView = null;
    });
  }

  private renderTrueEndingCutscene(): void {
    this.root?.destroy(true);
    const root = this.add.container(0, 0);
    this.root = root;

    const m = getUiMetrics(this);
    const cx = Math.round(m.width / 2);
    const step = this.cutsceneIndex;
    const horizonY = m.isPortrait ? 340 : 240;

    const sky = this.add.graphics();
    sky.fillStyle(THEME_NUM.bgDeepest, 1);
    sky.fillRect(0, 0, m.width, horizonY);
    sky.fillStyle(THEME_NUM.emberOrange, 0.08 + step * 0.06);
    sky.fillRect(0, horizonY - 65 - step * 10, m.width, 65 + step * 10);
    sky.fillStyle(THEME_NUM.emberYellow, 0.06 + step * 0.05);
    sky.fillRect(0, horizonY - 16, m.width, 16);
    sky.fillStyle(THEME_NUM.seaDeep, 1);
    sky.fillRect(0, horizonY, m.width, 140);
    sky.fillStyle(THEME_NUM.bgDeepest, 1);
    sky.fillRect(cx - 120, horizonY - 30, 240, 140);
    root.add(sky);

    const mistAlpha = Math.max(0.05, 0.48 - step * 0.08);
    const mistLeft = this.add.rectangle(120 - step * 20, horizonY - 20, 220, 48, THEME_NUM.shieldMain, mistAlpha);
    const mistRight = this.add.rectangle(m.width - 120 + step * 20, horizonY - 12, 220, 48, THEME_NUM.shieldMain, mistAlpha);
    root.add([mistLeft, mistRight]);

    if (step >= 3) {
      const shipX = m.width - 140 - (step - 3) * 48;
      const ship = this.add.graphics();
      ship.fillStyle(THEME_NUM.bgDeepest, 1);
      ship.fillRect(shipX, horizonY - 8, 46, 10);
      ship.fillRect(shipX + 20, horizonY - 30, 4, 22);
      ship.fillStyle(THEME_NUM.emberYellow, 0.85);
      ship.fillTriangle(shipX + 24, horizonY - 28, shipX + 42, horizonY - 12, shipX + 24, horizonY - 12);
      root.add(ship);
    }

    const glowAlpha = Math.min(1, 0.25 + (step + 1) * 0.13);
    const halo = this.add
      .circle(cx, horizonY - 106, 48 + step * 22, THEME_NUM.emberOrange, glowAlpha * 0.4)
      .setBlendMode(Phaser.BlendModes.ADD);
    const core = this.add.image(cx, horizonY - 24, 'core', 0).setOrigin(0.5, 1).setScale(4);
    root.add([halo, core]);

    const keeperColors = [THEME_NUM.emberOrange, THEME_NUM.frostMain, THEME_NUM.hexMain, THEME_NUM.shieldBright];
    keeperColors.forEach((col, i) => {
      const spread = Math.max(8, (m.isPortrait ? 84 : 120) - step * 16);
      const kx = cx + (i - 1.5) * spread;
      const ky = horizonY - 88 - (i % 2) * 24;
      root.add(this.add.circle(kx, ky, 5, col, 0.9));
    });

    root.add(
      createPixelText(this, cx, horizonY + (m.isPortrait ? 80 : 12), `余烬重生 (${this.cutsceneIndex + 1}/${TRUE_ENDING_PARAGRAPHS.length})`, {
        size: 20,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
      }),
    );

    const para = TRUE_ENDING_PARAGRAPHS[this.cutsceneIndex] ?? '';
    root.add(
      createPixelText(this, cx, horizonY + (m.isPortrait ? 140 : 64), para, {
        size: m.isPortrait ? 15 : 10,
        color: THEME_HEX.textPrimary,
        align: 'center',
        wordWrapWidth: m.isPortrait ? m.width - 64 : 680,
        lineSpacing: 8,
        originX: 0.5,
      }),
    );

    const btnW = m.isPortrait ? 220 : 176;
    const btnH = m.isPortrait ? 46 : 36;
    const btnY = m.height - btnH - 32;
    root.add(
      new Button(this, cx - btnW - 14, btnY, {
        id: 'trueEnding.next',
        label: this.cutsceneIndex + 1 < TRUE_ENDING_PARAGRAPHS.length ? '下一段' : '进入结算',
        width: btnW,
        height: btnH,
        fontSize: m.isPortrait ? 14 : 10,
        variant: 'primary',
        onClick: () => {
          if (this.cutsceneIndex + 1 < TRUE_ENDING_PARAGRAPHS.length) {
            this.cutsceneIndex += 1;
            this.renderTrueEndingCutscene();
          } else {
            this.showingCutscene = false;
            this.renderSummary();
          }
        },
      }),
    );

    root.add(
      new Button(this, cx + 14, btnY, {
        id: 'trueEnding.skip',
        label: '跳过演出',
        width: btnW,
        height: btnH,
        fontSize: m.isPortrait ? 14 : 10,
        onClick: () => {
          this.showingCutscene = false;
          this.renderSummary();
        },
      }),
    );
  }

  private renderSummary(): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const summary = ctx.lastSummary;
    const rewards = ctx.lastEndRewards;
    if (!summary) {
      this.scene.start('MainMenuScene');
      return;
    }

    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;
    const cx = Math.round(m.width / 2);

    const titleMap = {
      trueEnding: { text: '真结局 · 灯塔重明', color: THEME_HEX.emberYellow },
      won: { text: '远征胜利', color: THEME_HEX.emberOrange },
      lost: { text: '灯塔熄灭', color: THEME_HEX.hpBright },
      abandoned: { text: '远征中止', color: THEME_HEX.textSecondary },
    } as const;
    const hdr = titleMap[summary.result];

    if (summary.result === 'won' || summary.result === 'trueEnding') {
      root.add(this.add.circle(cx, 36, 84, THEME_NUM.emberOrange, 0.16).setBlendMode(Phaser.BlendModes.ADD));
    } else if (summary.result === 'lost') {
      root.add(this.add.circle(cx, 36, 56, THEME_NUM.emberDarkRed, 0.22));
    }

    root.add(
      createPixelText(this, cx, 28, hdr.text, {
        size: m.isPortrait ? 24 : 20,
        color: hdr.color,
        originX: 0.5,
      }),
    );

    const px = m.isPortrait ? 16 : 48;
    const pw = m.width - px * 2;
    const ph = m.isPortrait ? m.height - 210 : 384;
    const panel = new Panel(this, px, 76, pw, ph);
    root.add(panel);

    const kName = ctx.config.keepers.get(summary.keeper)?.title ?? summary.keeper;
    const lvlInfo = accountLevelFromXp(ctx.profile.account.xp, ctx.config.balance);
    const kMastery = masteryLevelFromXp(
      ctx.profile.keepers[summary.keeper]!.masteryXp,
      ctx.config.balance,
    );

    const seedCode = encodeSeedCode({
      keeper: summary.keeper,
      ascension: summary.ascension,
      seed: summary.seed,
    });
    const lines = [
      `守夜人：${kName}  模式：${summary.mode}  誓约：${summary.ascension}  种子码：${seedCode}`,
      `进度：第 ${summary.act} 章 · 第 ${summary.floor + 1} 层  击杀：${summary.stats.kills}  精英：${summary.stats.elitesKilled}`,
      `最终得分：${summary.score}  （获得灯塔经验 +${rewards?.xpGained ?? 0}）`,
      `灯塔等级：Lv.${lvlInfo.level} (${lvlInfo.intoLevel}/${lvlInfo.needed || 'MAX'})   守夜人熟练：Lv.${kMastery}`,
      `牌组：${summary.deck.length} 张   遗物：${summary.relics.length} 件   最高单击：${summary.stats.maxHit}`,
    ];

    const lineStep = m.isPortrait ? 64 : 36;
    const textPadX = px + (m.isPortrait ? 18 : 28);
    const wrapW = pw - (m.isPortrait ? 36 : 56);

    lines.forEach((line, i) => {
      const txt = createPixelText(this, textPadX - 16, 102 + i * lineStep, line, {
        size: m.isPortrait ? 13 : 10,
        color: i === 2 ? THEME_HEX.emberYellow : THEME_HEX.textPrimary,
        wordWrapWidth: wrapW,
        lineSpacing: 5,
      }).setAlpha(0);
      root.add(txt);
      this.tweens.add({
        targets: txt,
        x: textPadX,
        alpha: 1,
        duration: 220,
        delay: i * 80,
        ease: 'Cubic.Out',
      });
    });

    let extraY = 102 + lines.length * lineStep + 14;
    if (rewards && rewards.newUnlocks.length > 0) {
      root.add(
        createPixelText(this, textPadX, extraY, `新解锁：${rewards.newUnlocks.slice(0, 5).join(', ')}`, {
          size: m.isPortrait ? 12 : 10,
          color: PALETTE_HEX.lime,
          wordWrapWidth: wrapW,
        }),
      );
      extraY += m.isPortrait ? 58 : 46;
    }

    if (rewards && rewards.newAchievements.length > 0) {
      const names = rewards.newAchievements
        .map((id) => ctx.config.achievements.find((a) => a.id === id)?.name ?? id)
        .join('、');
      root.add(
        createPixelText(this, textPadX, extraY, `本次新成就：${names}`, {
          size: m.isPortrait ? 12 : 10,
          color: THEME_HEX.frostMain,
          wordWrapWidth: wrapW,
        }),
      );
      extraY += m.isPortrait ? 58 : 46;
    }

    if (summary.killedBy) {
      const killer = ctx.config.enemies.get(summary.killedBy)?.name ?? summary.killedBy;
      root.add(
        createPixelText(this, textPadX, extraY, `终结者：${killer}`, {
          size: m.isPortrait ? 13 : 10,
          color: THEME_HEX.emberOrange,
        }),
      );
    }

    if (m.isPortrait) {
      const btnW = 244;
      const btnH = 48;
      const btnY = m.height - 76;
      root.add(
        new Button(this, 16, btnY, {
          id: 'summary.copySeed',
          label: t('summary.copySeed'),
          width: btnW,
          height: btnH,
          fontSize: 13,
          variant: 'secondary',
          onClick: () => {
            const text = formatRunBuildSummaryText(summary);
            void navigator.clipboard?.writeText(text).catch(() => undefined);
            ctx.toast(t('summary.seedCopied', { code: seedCode }));
          },
        }),
      );
      root.add(
        new Button(this, m.width - btnW - 16, btnY, {
          id: 'summary.continue',
          label: '返回主菜单',
          width: btnW,
          height: btnH,
          fontSize: 14,
          variant: 'primary',
          onClick: () => {
            if (ctx.flow.can('CONTINUE')) ctx.flow.send('CONTINUE');
            this.scene.start('MainMenuScene');
          },
        }),
      );
      if (IS_DEMO_BUILD && summary.result === 'won') {
        root.add(
          new Button(this, cx - 120, btnY - 58, {
            id: 'summary.wishlist',
            label: t('menu.wishlist'),
            width: 240,
            height: 44,
            fontSize: 13,
            variant: 'primary',
            onClick: () => ctx.platform.openStoreWishlist(),
          }),
        );
      }
      return;
    }

    root.add(
      new Button(this, cx - 266, m.height - 56, {
        id: 'summary.copySeed',
        label: t('summary.copySeed'),
        width: 170,
        height: 38,
        fontSize: 10,
        variant: 'secondary',
        onClick: () => {
          const text = formatRunBuildSummaryText(summary);
          void navigator.clipboard?.writeText(text).catch(() => undefined);
          ctx.toast(t('summary.seedCopied', { code: seedCode }));
        },
      }),
    );

    if (IS_DEMO_BUILD && summary.result === 'won') {
      root.add(
        createPixelText(this, cx, m.height - 96, t('demo.act1ClearDesc'), {
          size: 10,
          color: THEME_HEX.emberYellow,
          originX: 0.5,
          wordWrapWidth: m.width - 120,
        }),
      );
      root.add(
        new Button(this, cx + 100, m.height - 56, {
          id: 'summary.wishlist',
          label: t('menu.wishlist'),
          width: 170,
          height: 38,
          fontSize: 10,
          variant: 'primary',
          onClick: () => ctx.platform.openStoreWishlist(),
        }),
      );
    }

    root.add(
      new Button(this, IS_DEMO_BUILD && summary.result === 'won' ? cx - 86 : cx - 80, m.height - 56, {
        id: 'summary.continue',
        label: '返回主菜单',
        width: 176,
        height: 38,
        fontSize: 10,
        variant: 'primary',
        onClick: () => {
          if (ctx.flow.can('CONTINUE')) ctx.flow.send('CONTINUE');
          this.scene.start('MainMenuScene');
        },
      }),
    );
  }
}
