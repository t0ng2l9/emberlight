import Phaser from 'phaser';
import { resolveCard } from '../../core/config/loadConfig';
import { computeRunModifiers } from '../../core/run/runHooks';
import { getAppContext } from '../appContext';
import { PALETTE_NUM } from '../palette';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { CardPicker } from '../ui/CardPicker';
import { showFirstVisitHint } from '../ui/FirstVisitHint';
import { TopBar } from '../ui/TopBar';

export class RestScene extends Phaser.Scene {
  private topBar: TopBar | null = null;
  private bgContainer: Phaser.GameObjects.Container | null = null;
  private root: Phaser.GameObjects.Container | null = null;
  private hintBanner: Phaser.GameObjects.Container | null = null;
  private picker: CardPicker | null = null;
  private flameDots: Array<{ rect: Phaser.GameObjects.Rectangle; speed: number; baseX: number }> = [];
  private fireHalo: Phaser.GameObjects.Arc | null = null;
  private fireCenterY = 292;
  private elapsedMs = 0;

  constructor() {
    super({ key: 'RestScene' });
  }

  create(): void {
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'rest') {
      this.scene.start('RunMapScene');
      return;
    }

    ctx.audio.playBgm('bgm_map');
    this.elapsedMs = 0;
    this.rebuildScene();

    bindLayoutModeChange(this, () => {
      this.picker?.destroy();
      this.picker = null;
      this.rebuildScene();
    });

    this.events.once('shutdown', () => {
      this.picker?.destroy();
      this.picker = null;
      this.root?.destroy(true);
      this.root = null;
      this.bgContainer?.destroy(true);
      this.bgContainer = null;
      this.hintBanner?.destroy(true);
      this.hintBanner = null;
      this.topBar?.destroy();
      this.topBar = null;
      this.flameDots = [];
      this.fireHalo = null;
    });
  }

  private rebuildScene(): void {
    this.bgContainer?.destroy(true);
    this.hintBanner?.destroy(true);
    this.topBar?.destroy();
    this.flameDots = [];
    this.fireHalo = null;

    const m = getUiMetrics(this);
    const cx = Math.round(m.width / 2);
    const hasCampArt = this.textures.exists('scene_campfire');
    const bgC = this.add.container(0, 0);
    this.bgContainer = bgC;

    if (hasCampArt) {
      if (m.isPortrait) {
        const heroH = 448;
        const heroW = Math.round((960 / 540) * heroH); // 796
        const imgX = Math.round((m.width - heroW) / 2);
        const imgY = m.contentY;
        this.fireCenterY = imgY + Math.round(heroH * (292 / 540));
        bgC.add(this.add.image(imgX, imgY, 'scene_campfire').setOrigin(0, 0).setDisplaySize(heroW, heroH));
        // Smooth vertical gradient into deep slate controls panel
        const fade = this.add.graphics();
        const fadeStart = imgY + heroH - 110;
        for (let s = 0; s < 10; s++) {
          fade.fillStyle(THEME_NUM.bgDeepest, ((s + 1) / 10) * 0.96);
          fade.fillRect(0, fadeStart + s * 11, m.width, 12);
        }
        fade.fillStyle(THEME_NUM.bgDeepest, 1);
        fade.fillRect(0, imgY + heroH, m.width, m.height - (imgY + heroH));
        bgC.add(fade);
      } else {
        this.fireCenterY = 292;
        bgC.add(this.add.image(0, 0, 'scene_campfire').setOrigin(0, 0).setDisplaySize(m.width, m.height));
      }

      this.fireHalo = this.add
        .circle(cx, this.fireCenterY, 96, THEME_NUM.emberOrange, 0.06)
        .setBlendMode(Phaser.BlendModes.ADD);
      bgC.add([
        this.fireHalo,
        this.add.circle(cx, this.fireCenterY + 4, 56, THEME_NUM.emberOrange, 0.08).setBlendMode(Phaser.BlendModes.ADD),
        this.add.circle(cx, this.fireCenterY + 8, 28, THEME_NUM.emberYellow, 0.12).setBlendMode(Phaser.BlendModes.ADD),
      ]);
    } else {
      this.fireCenterY = m.isPortrait ? m.contentY + 220 : m.contentY + 132;
      this.ensureBonfireAnim();

      this.fireHalo = this.add
        .circle(cx, this.fireCenterY + 16, 92, THEME_NUM.emberOrange, 0.18)
        .setBlendMode(Phaser.BlendModes.ADD);
      const bonfire = this.add.sprite(cx, this.fireCenterY, 'bonfire_sheet', 0).setScale(4).setOrigin(0.5, 0.5);
      if (this.anims.exists('bonfire_burn')) {
        bonfire.play('bonfire_burn');
      }
      bgC.add([
        this.fireHalo,
        this.add.circle(cx, this.fireCenterY + 20, 44, THEME_NUM.emberYellow, 0.22).setBlendMode(Phaser.BlendModes.ADD),
        bonfire,
      ]);
    }

    for (let i = 0; i < 16; i++) {
      const bx = cx - 30 + ((i * 11) % 60);
      const dot = this.add.rectangle(
        bx,
        this.fireCenterY + 12 - ((i * 7) % 62),
        i % 3 === 0 ? 4 : 2,
        i % 3 === 0 ? 4 : 2,
        i % 2 === 0 ? THEME_NUM.emberYellow : THEME_NUM.emberOrange,
        0.82,
      );
      bgC.add(dot);
      this.flameDots.push({ rect: dot, speed: 24 + (i % 4) * 10, baseX: bx });
    }

    this.topBar = new TopBar(this);
    this.hintBanner = showFirstVisitHint(
      this,
      'rest',
      '篝火营地：血量健康时优先【锻造升级】核心牌，往往比单纯回血收益更高。',
      40,
    );
    this.renderUi(hasCampArt);
  }

  private ensureBonfireAnim(): void {
    if (!this.textures.exists('bonfire_sheet')) {
      const tex = this.textures.createCanvas('bonfire_sheet', 128, 32);
      if (tex) {
        const c = tex.getContext();
        const flameShifts = [0, 1, -1, 2];
        for (let f = 0; f < 4; f++) {
          const ox = f * 32;
          const s = flameShifts[f]!;
          c.fillStyle = THEME_HEX.bgLight;
          c.fillRect(ox + 6, 25, 20, 4);
          c.fillStyle = THEME_HEX.textMuted;
          c.fillRect(ox + 7, 24, 4, 3);
          c.fillRect(ox + 14, 25, 4, 3);
          c.fillRect(ox + 21, 24, 4, 3);
          c.fillStyle = THEME_HEX.copperMid;
          c.fillRect(ox + 9, 22, 14, 3);
          c.fillStyle = THEME_HEX.copperDark;
          c.fillRect(ox + 10, 21, 12, 2);
          c.fillStyle = THEME_HEX.emberRed;
          c.fillRect(ox + 10, 14, 12, 8);
          c.fillRect(ox + 12 + s, 9, 8, 6);
          c.fillRect(ox + 14 - s, 5, 4, 5);
          c.fillStyle = THEME_HEX.emberOrange;
          c.fillRect(ox + 12, 15, 8, 7);
          c.fillRect(ox + 13 + s, 11, 6, 5);
          c.fillRect(ox + 15, 8, 2, 4);
          c.fillStyle = THEME_HEX.emberYellow;
          c.fillRect(ox + 13, 17, 6, 4);
          c.fillRect(ox + 14, 14, 4, 4);
          c.fillStyle = THEME_HEX.emberWhite;
          c.fillRect(ox + 15, 18, 2, 3);
        }
        tex.refresh();
        for (let f = 0; f < 4; f++) {
          tex.add(f, 0, f * 32, 0, 32, 32);
        }
      }
    }
    if (!this.anims.exists('bonfire_burn')) {
      this.anims.create({
        key: 'bonfire_burn',
        frames: [0, 1, 2, 3].map((frame) => ({ key: 'bonfire_sheet', frame })),
        frameRate: 8,
        repeat: -1,
      });
    }
  }

  override update(_time: number, delta: number): void {
    this.elapsedMs += delta;
    const dt = delta / 1000;
    const baseCy = this.fireCenterY;
    if (this.fireHalo) {
      this.fireHalo.setScale(1 + 0.08 * Math.sin(this.elapsedMs * 0.006));
    }
    for (let i = 0; i < this.flameDots.length; i++) {
      const d = this.flameDots[i]!;
      d.rect.y -= d.speed * dt;
      d.rect.x = d.baseX + Math.sin(this.elapsedMs * 0.005 + i) * 4;
      d.rect.setAlpha(Math.max(0.1, 1 - (baseCy + 16 - d.rect.y) / 70));
      if (d.rect.y < baseCy - 54) {
        d.rect.y = baseCy + 16;
      }
    }
  }

  private renderUi(hasCampArt = this.textures.exists('scene_campfire')): void {
    this.root?.destroy(true);
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm || rm.run.pending?.kind !== 'rest') {
      this.scene.start('RunMapScene');
      return;
    }
    const rest = rm.run.pending;
    const run = rm.run;
    const mods = computeRunModifiers(ctx.config, run);
    const m = getUiMetrics(this);
    const root = this.add.container(0, 0);
    this.root = root;
    this.topBar?.refresh();

    const cx = Math.round(m.width / 2);
    const healAmt = Math.round(run.maxHp * ctx.config.balance.run.restHealPct) + mods.restHealAdd;
    const healDisabled = rest.done || mods.restHealDisabled;
    const upgradeableCount = run.deck.filter((c) => {
      if (c.endsWith('+')) return false;
      const d = resolveCard(ctx.config, c);
      return !d.unplayable && d.type !== 'curse';
    }).length;
    const forgeCount = Math.min(mods.forgeCount, upgradeableCount);

    if (m.isPortrait) {
      root.add(
        createPixelText(this, cx, 536, '灯塔篝火', {
          size: 24,
          color: THEME_HEX.emberYellow,
          originX: 0.5,
        }),
      );
      root.add(
        createPixelText(this, cx, 574, '在温暖的火堆旁整备状态，或锻造强化核心卡牌', {
          size: 12,
          color: THEME_HEX.textSecondary,
          originX: 0.5,
        }),
      );

      root.add(
        new Button(this, cx - 210, 622, {
          id: 'rest.heal',
          label: mods.restHealDisabled ? '休息(已禁用)' : `休息回复 +${healAmt} HP`,
          width: 420,
          height: 58,
          fontSize: 15,
          disabled: healDisabled,
          bgColor: PALETTE_NUM.green,
          onClick: () => {
            ctx.commitRun((mgr) => mgr.rest('heal'));
            ctx.audio.playSfx('sfx_shield');
            this.renderUi(hasCampArt);
          },
        }),
      );

      root.add(
        new Button(this, cx - 210, 698, {
          id: 'rest.forge',
          label: `锻造升级 (${forgeCount} 张)`,
          width: 420,
          height: 58,
          fontSize: 15,
          disabled: rest.done || forgeCount <= 0,
          variant: 'primary',
          onClick: () => {
            this.openForgePicker(forgeCount, hasCampArt);
          },
        }),
      );

      root.add(
        new Button(this, cx - 140, m.height - 86, {
          id: 'rest.leave',
          label: rest.done ? '继续远征' : '跳过离开',
          width: 280,
          height: 48,
          fontSize: 14,
          variant: 'secondary',
          onClick: () => {
            ctx.commitRun((mgr) => mgr.leaveNode());
            if (ctx.flow.can('NODE_DONE')) ctx.flow.send('NODE_DONE');
            this.scene.start('RunMapScene');
          },
        }),
      );
      return;
    }

    const titleY = hasCampArt ? m.height - 156 : m.contentY + 28;
    const btnY = hasCampArt ? m.height - 122 : m.contentY + 212;
    root.add(
      createPixelText(this, cx, titleY, '灯塔篝火', {
        size: 20,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
      }),
    );

    root.add(
      new Button(this, cx - 288, btnY, {
        id: 'rest.heal',
        label: mods.restHealDisabled ? '休息(已禁用)' : `休息回复 +${healAmt} HP`,
        width: 272,
        height: 44,
        fontSize: 10,
        disabled: healDisabled,
        bgColor: PALETTE_NUM.green,
        onClick: () => {
          ctx.commitRun((mgr) => mgr.rest('heal'));
          ctx.audio.playSfx('sfx_shield');
          this.renderUi(hasCampArt);
        },
      }),
    );

    root.add(
      new Button(this, cx + 16, btnY, {
        id: 'rest.forge',
        label: `锻造升级 (${forgeCount} 张)`,
        width: 272,
        height: 44,
        fontSize: 10,
        disabled: rest.done || forgeCount <= 0,
        variant: 'primary',
        onClick: () => {
          this.openForgePicker(forgeCount, hasCampArt);
        },
      }),
    );

    root.add(
      new Button(this, cx - 112, m.height - 64, {
        id: 'rest.leave',
        label: rest.done ? '继续远征' : '跳过离开',
        width: 224,
        height: 36,
        fontSize: 10,
        variant: 'secondary',
        onClick: () => {
          ctx.commitRun((mgr) => mgr.leaveNode());
          if (ctx.flow.can('NODE_DONE')) ctx.flow.send('NODE_DONE');
          this.scene.start('RunMapScene');
        },
      }),
    );
  }

  private openForgePicker(forgeCount: number, hasCampArt: boolean): void {
    const ctx = getAppContext(this);
    const rm = ctx.runManager();
    if (!rm) return;
    this.picker = new CardPicker(this, {
      config: ctx.config,
      title: '选择要锻造升级的卡牌',
      deck: rm.run.deck,
      count: forgeCount,
      filter: (c) => {
        if (c.endsWith('+')) return false;
        const d = resolveCard(ctx.config, c);
        return !d.unplayable && d.type !== 'curse';
      },
      onConfirm: (indices) => {
        this.picker = null;
        ctx.commitRun((mgr) => mgr.rest({ forge: indices }));
        ctx.audio.playSfx('sfx_upgrade');
        this.renderUi(hasCampArt);
      },
      onCancel: () => {
        this.picker = null;
      },
    });
  }
}
