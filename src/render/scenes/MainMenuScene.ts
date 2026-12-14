import Phaser from 'phaser';
import { IS_DEMO_BUILD } from '../../core/buildTarget';
import { t } from '../../i18n';
import { getAppContext } from '../appContext';
import { isTouchInputMode, isTouchPointer } from '../input/inputMode';
import { PALETTE_HEX } from '../palette';
import { createPixelText } from '../text';
import { initTelemetrySession } from '../telemetry';
import { THEME_HEX, THEME_NUM } from '../theme';
import { bindLayoutModeChange, enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { SettingsPanel } from '../ui/SettingsPanel';
import { Toast } from '../ui/Toast';

interface MenuEntry {
  id: string;
  label: string;
  badge?: string;
  disabled?: boolean;
  onClick: () => void;
}

export class MainMenuScene extends Phaser.Scene {
  private toastView: Toast | null = null;
  private mistLayers: Array<{ rect: Phaser.GameObjects.Rectangle; speed: number }> = [];
  private seaRipples: Array<{ rect: Phaser.GameObjects.Rectangle; baseAlpha: number; phase: number }> = [];
  private beamGfx: Phaser.GameObjects.Graphics | null = null;
  private haloCircle: Phaser.GameObjects.Arc | null = null;
  private titleMain: Phaser.GameObjects.Text | null = null;
  private emberCursor: Phaser.GameObjects.Graphics | null = null;
  private registeredIds: string[] = [];
  private elapsedMs = 0;
  private beamAngle = -0.15;
  private beamOriginX = 212;
  private beamOriginY = 210;
  private sceneWidth = 960;

  constructor() {
    super({ key: 'MainMenuScene' });
  }

  create(): void {
    enableFullUiScene(this);
    initTelemetrySession();
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    const m = getUiMetrics(this);
    this.sceneWidth = m.width;
    ctx.activeBattle = null;
    this.registeredIds = [];
    this.mistLayers = [];
    this.seaRipples = [];
    this.elapsedMs = 0;

    // 1. Flagship Key Art Backdrop (or clean procedural coastal fallback)
    const hasKeyArt = this.textures.exists('menu_keyart');
    if (m.isPortrait) {
      if (hasKeyArt) {
        const heroH = 420;
        const heroW = Math.round((960 / 540) * heroH); // 747
        this.beamOriginX = Math.round(heroW * 0.25);
        this.beamOriginY = Math.round(heroH * 0.2);
        this.add.image(0, 0, 'menu_keyart').setOrigin(0, 0).setDisplaySize(heroW, heroH);
        // Smooth vertical fade from hero illustration into deep slate navigation backdrop
        const scrim = this.add.graphics();
        const fadeStart = 250;
        const steps = 12;
        const bandH = Math.ceil((heroH - fadeStart) / steps);
        for (let s = 0; s < steps; s++) {
          const alpha = ((s + 1) / steps) * 0.96;
          scrim.fillStyle(THEME_NUM.bgDeepest, alpha);
          scrim.fillRect(0, fadeStart + s * bandH, m.width, bandH + 1);
        }
        scrim.fillStyle(THEME_NUM.bgDeepest, 1);
        scrim.fillRect(0, heroH, m.width, m.height - heroH);
      } else {
        this.beamOriginX = Math.round(m.width / 2);
        this.beamOriginY = 186;
        const skyGfx = this.add.graphics();
        skyGfx.fillStyle(THEME_NUM.bgDeepest, 1);
        skyGfx.fillRect(0, 0, m.width, 250);
        skyGfx.fillStyle(THEME_NUM.seaDeep, 1);
        skyGfx.fillRect(0, 250, m.width, 160);
        skyGfx.fillStyle(THEME_NUM.shieldDark, 0.55);
        skyGfx.fillRect(0, 248, m.width, 2);
        for (let i = 0; i < 20; i++) {
          this.add.rectangle(
            (i * 79 + 24) % m.width,
            (i * 37 + 16) % 210,
            2,
            2,
            i % 5 === 0 ? THEME_NUM.emberYellow : THEME_NUM.textSecondary,
            0.3 + (i % 3) * 0.16,
          );
        }
        this.add.image(this.beamOriginX, 340, 'core', 0).setOrigin(0.5, 1).setScale(3.6);
      }
    } else if (hasKeyArt) {
      this.beamOriginX = 240;
      this.beamOriginY = 108;
      this.add.image(0, 0, 'menu_keyart').setOrigin(0, 0).setDisplaySize(m.width, m.height);
      const scrim = this.add.graphics();
      const gradSteps = 10;
      const startX = 430;
      const bandW = 18;
      for (let s = 0; s < gradSteps; s++) {
        const alpha = ((s + 1) / gradSteps) * 0.44;
        scrim.fillStyle(THEME_NUM.bgDeepest, alpha);
        scrim.fillRect(startX + s * bandW, 0, bandW, m.height);
      }
      scrim.fillStyle(THEME_NUM.bgDeepest, 0.44);
      scrim.fillRect(startX + gradSteps * bandW, 0, m.width - (startX + gradSteps * bandW), m.height);
      scrim.fillStyle(THEME_NUM.bgDeepest, 0.42);
      scrim.fillRect(0, m.height - 44, m.width, 44);
    } else {
      this.beamOriginX = 212;
      this.beamOriginY = 210;
      const skyGfx = this.add.graphics();
      skyGfx.fillStyle(THEME_NUM.bgDeepest, 1);
      skyGfx.fillRect(0, 0, m.width, 272);
      skyGfx.fillStyle(THEME_NUM.bgDark, 0.75);
      skyGfx.fillRect(0, 144, m.width, 128);
      skyGfx.fillStyle(THEME_NUM.seaDeep, 1);
      skyGfx.fillRect(0, 272, m.width, m.height - 272);
      skyGfx.fillStyle(THEME_NUM.shieldDark, 0.55);
      skyGfx.fillRect(0, 270, m.width, 2);
      skyGfx.fillStyle(THEME_NUM.bgDeepest, 0.92);
      const leftIsland: Array<[number, number]> = [
        [36, 268], [48, 260], [62, 248], [76, 254], [92, 246], [108, 258], [122, 268],
      ];
      for (let i = 0; i < leftIsland.length - 1; i++) {
        const pt = leftIsland[i];
        const next = leftIsland[i + 1];
        if (!pt || !next) continue;
        skyGfx.fillRect(pt[0], pt[1], next[0] - pt[0] + 2, 272 - pt[1]);
      }
      const rightIsland: Array<[number, number]> = [
        [374, 268], [392, 262], [412, 252], [434, 258], [454, 250], [474, 260], [490, 268],
      ];
      for (let i = 0; i < rightIsland.length - 1; i++) {
        const pt = rightIsland[i];
        const next = rightIsland[i + 1];
        if (!pt || !next) continue;
        skyGfx.fillRect(pt[0], pt[1], next[0] - pt[0] + 2, 272 - pt[1]);
      }

      const headlandKey = 'menu_coastal_headland';
      if (!this.textures.exists(headlandKey)) {
        const cw = 128;
        const ch = 92;
        const tex = this.textures.createCanvas(headlandKey, cw, ch);
        if (tex) {
          const ctx2d = tex.getContext();
          const px = (x: number, y: number, w: number, h: number, color: string): void => {
            ctx2d.fillStyle = color;
            ctx2d.fillRect(x, y, w, h);
          };
          for (let x = 0; x < cw; x++) {
            const distFromCenter = Math.abs(x - 64);
            let topY = 4;
            if (distFromCenter > 42) topY = 14 + Math.floor((distFromCenter - 42) * 1.4);
            else if (distFromCenter > 26) topY = 6 + Math.floor((distFromCenter - 26) * 0.45);
            else topY = 3 + ((x * 7) % 3);
            if (topY >= ch) continue;

            px(x, topY, 1, ch - topY, PALETTE_HEX.black);
            const strataShift = ((x * 13 + (x >> 2) * 5) % 5) - 2;
            if (topY + 4 < ch) {
              px(x, topY + 2, 1, Math.min(22, ch - topY - 2), PALETTE_HEX.navy);
            }
            if (distFromCenter < 38) {
              px(x, topY, 1, 5 + (strataShift > 0 ? 1 : 0), THEME_HEX.copperMid);
              if ((x + strataShift) % 3 === 0) {
                px(x, topY, 1, 2, PALETTE_HEX.red);
              }
            }
            if ((x * 17 + 3) % 11 === 0 && topY + 10 < ch - 12) {
              px(x, topY + 8, 1, 14 + (x % 9), THEME_HEX.bgDeepest);
            } else if ((x * 7 + 1) % 9 === 0 && topY + 6 < ch - 16) {
              px(x, topY + 6, 1, 6, PALETTE_HEX.blue);
            }
            if (distFromCenter < 44 && (x * 19 + 5) % 13 === 0) {
              px(x, topY + 1, 2, 2, PALETTE_HEX.green);
            }
          }
          px(76, 12, 20, 3, THEME_HEX.copperMid);
          px(78, 12, 16, 1, PALETTE_HEX.white);
          for (let s = 0; s < 5; s++) {
            px(80 + s * 3, 15 + s * 3, 5, 2, PALETTE_HEX.red);
            px(80 + s * 3, 16 + s * 3, 5, 1, PALETTE_HEX.purple);
          }
          for (let x = 2; x < cw - 2; x++) {
            const waveY = ch - 8 + Math.round(Math.sin(x * 0.25) * 2);
            if ((x * 5 + 2) % 4 !== 0) px(x, waveY, 1, 2, PALETTE_HEX.sky);
            if ((x * 11 + 1) % 7 === 0) px(x, waveY - 1, 2, 1, PALETTE_HEX.cyan);
          }
          tex.refresh();
        }
      }
      this.add.image(84, 356, headlandKey).setOrigin(0, 0).setScale(2);

      for (let i = 0; i < 28; i++) {
        const sx = (i * 118 + 38) % m.width;
        const sy = (i * 46 + 18) % 236;
        this.add.rectangle(
          sx,
          sy,
          2,
          2,
          i % 5 === 0 ? THEME_NUM.emberYellow : THEME_NUM.textSecondary,
          0.25 + (i % 3) * 0.16,
        );
      }

      for (let i = 0; i < 20; i++) {
        const rx = (i * 86 + 24) % m.width;
        const ry = 284 + ((i * 38) % 232);
        const w = 20 + (i % 4) * 16;
        const rect = this.add.rectangle(rx, ry, w, 2, THEME_NUM.frostMain, 0.18);
        this.seaRipples.push({ rect, baseAlpha: 0.14 + (i % 3) * 0.06, phase: i * 0.7 });
      }
    }

    // 4. Live Sweeping Lighthouse Beam & Warm Lantern Halo
    this.haloCircle = this.add
      .circle(
        this.beamOriginX,
        this.beamOriginY,
        hasKeyArt ? 64 : 88,
        THEME_NUM.emberOrange,
        hasKeyArt ? 0.14 : 0.16,
      )
      .setBlendMode(Phaser.BlendModes.ADD);
    this.add
      .circle(
        this.beamOriginX,
        this.beamOriginY,
        hasKeyArt ? 28 : 36,
        THEME_NUM.emberYellow,
        hasKeyArt ? 0.2 : 0.25,
      )
      .setBlendMode(Phaser.BlendModes.ADD);

    this.beamGfx = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);

    if (!hasKeyArt && !m.isPortrait) {
      this.add.image(this.beamOriginX, 372, 'core', 0).setOrigin(0.5, 1).setScale(4);
    }

    // 5. Drifting Foreground Sea Mist & Ember Sparks
    for (let i = 0; i < 16; i++) {
      const mx = (i * 82) % m.width;
      const my = m.isPortrait ? 240 + ((i * 34) % 220) : 296 + ((i * 34) % 228);
      const rect = this.add.rectangle(
        mx,
        my,
        36 + (i % 4) * 28,
        3 + (i % 2) * 2,
        i % 5 === 0 ? THEME_NUM.emberOrange : THEME_NUM.shieldMain,
        i % 5 === 0 ? 0.28 : 0.08,
      );
      this.mistLayers.push({ rect, speed: 12 + (i % 5) * 6 });
    }

    // Optional mobile fullscreen button (top-right when supported on touch devices)
    if (
      typeof document !== 'undefined' &&
      typeof document.documentElement.requestFullscreen === 'function' &&
      isTouchInputMode()
    ) {
      new Button(this, m.width - 88, 12, {
        id: 'menu.fullscreen',
        label: document.fullscreenElement ? '退全屏' : '全屏',
        width: 76,
        height: 30,
        fontSize: 11,
        variant: 'secondary',
        onClick: () => {
          if (document.fullscreenElement) {
            void document.exitFullscreen?.().catch(() => undefined);
          } else {
            void document.documentElement.requestFullscreen().catch(() => undefined);
          }
        },
      });
    }

    // 6. Title & Navigation
    const menuX = m.isPortrait ? 90 : 556;
    if (m.isPortrait) {
      const cx = Math.round(m.width / 2);
      createPixelText(this, cx + 2, 356, t('game.title'), {
        size: 42,
        color: THEME_HEX.emberRed,
        originX: 0.5,
      }).setAlpha(0.55);
      this.titleMain = createPixelText(this, cx, 354, t('game.title'), {
        size: 42,
        color: THEME_HEX.emberYellow,
        originX: 0.5,
      });
      createPixelText(this, cx, 412, IS_DEMO_BUILD ? t('menu.demoBadge') : t('game.subtitle'), {
        size: 12,
        color: IS_DEMO_BUILD ? THEME_HEX.emberOrange : THEME_HEX.textSecondary,
        originX: 0.5,
      });
      const divider = this.add.graphics();
      divider.fillStyle(THEME_NUM.copperMid, 1);
      divider.fillRect(cx - 170, 442, 340, 2);
      divider.fillStyle(THEME_NUM.emberOrange, 0.85);
      divider.fillRect(cx - 60, 442, 120, 2);
    } else {
      createPixelText(this, menuX + 2, 74, t('game.title'), {
        size: 40,
        color: THEME_HEX.emberRed,
      }).setAlpha(0.55);
      this.titleMain = createPixelText(this, menuX, 72, t('game.title'), {
        size: 40,
        color: THEME_HEX.emberYellow,
      });
      createPixelText(this, menuX + 4, 124, IS_DEMO_BUILD ? t('menu.demoBadge') : t('game.subtitle'), {
        size: 10,
        color: IS_DEMO_BUILD ? THEME_HEX.emberOrange : THEME_HEX.textSecondary,
      });
      const divider = this.add.graphics();
      divider.fillStyle(THEME_NUM.copperMid, 1);
      divider.fillRect(menuX, 150, 304, 2);
      divider.fillStyle(THEME_NUM.emberOrange, 0.85);
      divider.fillRect(menuX, 150, 96, 2);
    }

    const audioHint = createPixelText(this, m.width - 18, m.height - 30, '♪ 点击任意处开启音乐', {
      size: 10,
      color: THEME_HEX.emberYellow,
      originX: 1,
    });

    const unlockOnce = (): void => {
      ctx.audio.unlock();
      ctx.audio.playBgm('bgm_menu');
      if (audioHint.scene) {
        this.tweens.add({
          targets: audioHint,
          alpha: 0,
          duration: 300,
          onComplete: () => audioHint.destroy(),
        });
      }
    };
    this.input.once('pointerdown', unlockOnce);
    ctx.audio.playBgm('bgm_menu');

    createPixelText(
      this,
      18,
      m.height - 30,
      t('menu.status', { level: ctx.profile.account.level, wins: ctx.profile.totals.wins }),
      { size: 10, color: THEME_HEX.textSecondary },
    );

    const hasRun = ctx.profile.run !== null;
    const entries: MenuEntry[] = [
      {
        id: 'menu.continue',
        label: t('menu.continue'),
        badge: ctx.profile.run?.pending?.kind === 'battle' ? '波前断点' : undefined,
        disabled: !hasRun,
        onClick: () => {
          ctx.audio.unlock();
          if (!ctx.profile.run) return;
          if (ctx.flow.can('CONTINUE_RUN')) ctx.flow.send('CONTINUE_RUN');
          this.scene.start('RunMapScene');
        },
      },
      {
        id: 'menu.newRun',
        label: t('menu.newRun'),
        onClick: () => {
          ctx.audio.unlock();
          if (!ctx.profile.prologueDone) {
            ctx.toast('提示：建议先游玩引导首战熟悉光束与建塔');
          }
          if (ctx.flow.can('NEW_RUN')) ctx.flow.send('NEW_RUN');
          this.scene.start('KeeperSelectScene');
        },
      },
      {
        id: 'menu.prologue',
        label: ctx.profile.prologueDone ? t('menu.prologueReplay') : t('menu.prologue'),
        badge: ctx.profile.prologueDone ? undefined : '推荐',
        onClick: () => {
          ctx.audio.unlock();
          if (ctx.flow.can('START_PROLOGUE')) ctx.flow.send('START_PROLOGUE');
          this.scene.start('PrologueScene', {});
        },
      },
      {
        id: 'menu.codex',
        label: t('menu.codex'),
        onClick: () => {
          ctx.audio.unlock();
          if (ctx.flow.can('OPEN_CODEX')) ctx.flow.send('OPEN_CODEX');
          this.scene.start('CodexScene');
        },
      },
      {
        id: 'menu.profile',
        label: t('menu.profile'),
        onClick: () => {
          ctx.audio.unlock();
          if (ctx.flow.can('OPEN_PROFILE')) ctx.flow.send('OPEN_PROFILE');
          this.scene.start('ProfileScene');
        },
      },
      {
        id: 'menu.settings',
        label: t('menu.settings'),
        onClick: () => {
          ctx.audio.unlock();
          new SettingsPanel(this, () => this.scene.restart());
        },
      },
    ];
    if (IS_DEMO_BUILD) {
      entries.push({
        id: 'menu.wishlist',
        label: t('menu.wishlist'),
        badge: 'STEAM',
        onClick: () => {
          ctx.platform.openStoreWishlist();
        },
      });
    }

    const defaultFocusIdx = hasRun ? 0 : 1;
    const rowStartY = m.isPortrait ? 474 : 184;
    const rowGap = m.isPortrait ? 62 : 48;
    const hitW = m.isPortrait ? 360 : 304;
    const hitH = m.isPortrait ? 48 : 38;

    this.emberCursor = this.add.graphics();
    this.drawEmberCursor(menuX + 4, rowStartY + defaultFocusIdx * rowGap + 14);

    entries.forEach((item, idx) => {
      const ry = rowStartY + idx * rowGap;
      const baseColor = item.disabled
        ? THEME_HEX.textMuted
        : idx === defaultFocusIdx
          ? THEME_HEX.emberYellow
          : THEME_HEX.textPrimary;

      if (m.isPortrait) {
        const rowBg = this.add.graphics();
        rowBg.fillStyle(item.disabled ? THEME_NUM.bgDark : THEME_NUM.bgMid, item.disabled ? 0.5 : 0.72);
        rowBg.fillRoundedRect(menuX - 10, ry - 10, hitW + 20, hitH, 4);
        rowBg.lineStyle(
          1,
          idx === defaultFocusIdx && !item.disabled ? THEME_NUM.emberOrange : THEME_NUM.copperMid,
          item.disabled ? 0.35 : 0.85,
        );
        rowBg.strokeRoundedRect(menuX - 10, ry - 10, hitW + 20, hitH, 4);
      }

      const txt = createPixelText(this, menuX + 32, ry, item.label, {
        size: m.isPortrait ? 22 : 20,
        color: baseColor,
      });

      if (item.badge) {
        const badgeX = m.isPortrait ? menuX + hitW - 36 : menuX + 168;
        const badgeBg = this.add.rectangle(badgeX, ry + 12, 56, 22, THEME_NUM.emberDarkRed, 0.9);
        badgeBg.setStrokeStyle(1, THEME_NUM.emberOrange, 0.85);
        createPixelText(this, badgeX, ry + 12, item.badge, {
          size: 10,
          color: THEME_HEX.emberYellow,
          originX: 0.5,
          originY: 0.5,
        });
      }

      const hit = this.add.rectangle(menuX + hitW / 2, ry + 14, hitW + 20, hitH, 0x000000, 0);
      hit.setInteractive({ useHandCursor: !item.disabled });
      hit.on('pointerover', (ptr: Phaser.Input.Pointer) => {
        if (item.disabled || isTouchPointer(ptr)) return;
        txt.setColor(THEME_HEX.emberYellow);
        txt.setX(menuX + 40);
        this.drawEmberCursor(menuX + 8, ry + 14);
      });
      hit.on('pointerout', () => {
        txt.setColor(baseColor);
        txt.setX(menuX + 32);
      });

      const trigger = (): void => {
        if (item.disabled) {
          ctx.audio.playSfx('sfx_error');
          return;
        }
        ctx.audio.playSfx('sfx_click');
        item.onClick();
      };

      hit.on(
        'pointerdown',
        (
          _ptr: Phaser.Input.Pointer,
          _lx: number,
          _ly: number,
          event: Phaser.Types.Input.EventData,
        ) => {
          event.stopPropagation();
          trigger();
        },
      );
      ctx.buttons.set(item.id, trigger);
      this.registeredIds.push(item.id);
    });

    this.toastView = new Toast(this);
    if (ctx.recovered === 'backup') {
      ctx.toast('主存档损坏，已从备份自动恢复');
      ctx.recovered = 'none';
    } else if (ctx.recovered === 'default') {
      ctx.toast('存档异常，已重置为默认档案');
      ctx.recovered = 'none';
    }

    bindLayoutModeChange(this, () => {
      this.scene.restart();
    });

    this.events.once('shutdown', () => {
      for (const id of this.registeredIds) {
        ctx.buttons.delete(id);
      }
      this.registeredIds = [];
      this.toastView?.destroy();
      this.toastView = null;
      this.mistLayers = [];
      this.seaRipples = [];
    });
  }

  private drawEmberCursor(x: number, y: number): void {
    if (!this.emberCursor) return;
    const g = this.emberCursor;
    g.clear();
    g.fillStyle(THEME_NUM.emberRed, 0.85);
    g.fillRect(x, y - 6, 10, 12);
    g.fillStyle(THEME_NUM.emberOrange, 1);
    g.fillRect(x + 2, y - 4, 8, 8);
    g.fillStyle(THEME_NUM.emberWhite, 1);
    g.fillRect(x + 4, y - 2, 4, 4);
  }

  override update(_time: number, delta: number): void {
    this.elapsedMs += delta;
    const dt = delta / 1000;

    for (const m of this.mistLayers) {
      m.rect.x += m.speed * dt;
      if (m.rect.x > this.sceneWidth + 40) m.rect.x = -48;
    }

    for (const r of this.seaRipples) {
      r.rect.setAlpha(Math.max(0.05, r.baseAlpha + 0.09 * Math.sin(this.elapsedMs * 0.002 + r.phase)));
    }

    if (this.haloCircle) {
      this.haloCircle.setScale(1 + 0.06 * Math.sin(this.elapsedMs * 0.0035));
    }

    if (this.titleMain) {
      const cycle = this.elapsedMs % 6800;
      this.titleMain.setAlpha(cycle > 6620 && cycle < 6720 ? 0.78 : 1);
    }

    if (this.beamGfx) {
      this.beamAngle = -0.18 + 0.34 * Math.sin(this.elapsedMs * 0.00055);
      const lx = this.beamOriginX;
      const ly = this.beamOriginY;
      const len = 860;
      this.beamGfx.clear();
      const cone = (spread: number, alpha: number, col: number): void => {
        if (!this.beamGfx) return;
        this.beamGfx.fillStyle(col, alpha);
        this.beamGfx.beginPath();
        this.beamGfx.moveTo(lx, ly);
        this.beamGfx.lineTo(lx + Math.cos(this.beamAngle - spread) * len, ly + Math.sin(this.beamAngle - spread) * len);
        this.beamGfx.lineTo(lx + Math.cos(this.beamAngle + spread) * len, ly + Math.sin(this.beamAngle + spread) * len);
        this.beamGfx.closePath();
        this.beamGfx.fillPath();
      };
      cone(0.24, 0.045, THEME_NUM.emberOrange);
      cone(0.14, 0.06, THEME_NUM.emberYellow);
      cone(0.05, 0.07, THEME_NUM.emberWhite);
    }
  }
}
