import Phaser from 'phaser';
import { getAppContext } from '../appContext';
import {
  fetchAvailableAssets,
  finalizeAssets,
  queueAvailableExternalAssets,
  queueDeferredAssets,
} from '../assets/assetLoader';
import { buildAssetManifest } from '../assets/manifest';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { enableFullUiScene, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';

const SKIP_BTN_DELAY_MS = 4000;
const HARD_TIMEOUT_MS = 10_000;
const XHR_FILE_TIMEOUT_MS = 5000;
const INITIAL_MAX_PARALLEL = 6;
const DEFERRED_MAX_PARALLEL = 4;

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'PreloadScene' });
  }

  create(): void {
    if (typeof document !== 'undefined') {
      document.getElementById('boot-splash')?.remove();
    }
    enableFullUiScene(this);
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const m = getUiMetrics(this);
    const cx = Math.round(m.width / 2);
    const cy = Math.round(m.height / 2);

    createPixelText(this, cx, cy - 34, '余烬灯塔 EMBERLIGHT', {
      size: 24,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
      originY: 0.5,
    });
    const status = createPixelText(this, cx, cy + 8, '加载资源中...', {
      size: 13,
      color: THEME_HEX.textSecondary,
      originX: 0.5,
      originY: 0.5,
    });
    const detail = createPixelText(this, cx, cy + 56, '', {
      size: 11,
      color: THEME_HEX.textMuted,
      originX: 0.5,
      originY: 0.5,
      wordWrapWidth: Math.min(460, m.width - 40),
      align: 'center',
    });

    const barW = 240;
    const barBg = this.add.rectangle(cx, cy + 34, barW, 8, THEME_NUM.bgMid);
    const barFill = this.add
      .rectangle(cx - barW / 2 + 2, cy + 34, 2, 6, THEME_NUM.emberOrange)
      .setOrigin(0, 0.5);

    const ctx = getAppContext(this);
    const manifest = buildAssetManifest(ctx.config);

    let finished = false;
    let skipTimer: ReturnType<typeof setTimeout> | null = null;
    let hardTimer: ReturnType<typeof setTimeout> | null = null;
    let skipBtn: Button | null = null;

    const clearTimers = (): void => {
      if (skipTimer !== null) {
        clearTimeout(skipTimer);
        skipTimer = null;
      }
      if (hardTimer !== null) {
        clearTimeout(hardTimer);
        hardTimer = null;
      }
    };

    const showFatalRecovery = (err: unknown): void => {
      const msg = err instanceof Error ? err.message : String(err);
      status.setText('初始化出现异常');
      status.setColor(THEME_HEX.emberRed);
      detail.setText(`请刷新页面重试（${msg.slice(0, 90)}）`);
      new Button(this, cx - 72, cy + 84, {
        id: 'preload.retry',
        label: '刷新重试',
        width: 144,
        height: 36,
        fontSize: 13,
        variant: 'primary',
        onClick: () => {
          if (typeof window !== 'undefined') {
            window.location.reload();
          }
        },
      });
    };

    const finishLoad = (
      available?: ReadonlySet<string>,
      opts?: { fallbackReason?: 'skip' | 'timeout'; failedCount?: number },
    ): void => {
      if (finished) return;
      finished = true;
      clearTimers();
      this.load.removeAllListeners('progress');
      this.load.removeAllListeners('filecomplete');
      this.load.removeAllListeners('loaderror');
      this.load.removeAllListeners('complete');

      if (opts?.fallbackReason) {
        // Cancel any stalled pending XHRs so late callbacks never mutate textures
        this.load.reset();
      }
      if (!this.scene.isActive('PreloadScene')) return;

      try {
        finalizeAssets(this, ctx.config, manifest);
        barBg.setVisible(true);
        barFill.width = barW - 4;
        status.setText(opts?.fallbackReason ? '已切换内置像素资源，正在进入...' : '准备就绪');
        if (ctx.flow.can('BOOT_DONE')) {
          ctx.flow.send('BOOT_DONE');
        }
        this.scene.start('MainMenuScene');

        if (opts?.fallbackReason) {
          setTimeout(() => {
            ctx.toast('网络较慢，已启用内置像素资源保障流畅游玩');
          }, 350);
        } else if (available && available.size > 0) {
          const game = this.game;
          setTimeout(() => {
            if (!game || !game.isRunning) return;
            const menuScene = game.scene.getScene('MainMenuScene');
            if (!menuScene || !menuScene.scene.isActive()) return;
            menuScene.load.maxParallelDownloads = DEFERRED_MAX_PARALLEL;
            menuScene.load.xhr.timeout = XHR_FILE_TIMEOUT_MS;
            if (queueDeferredAssets(menuScene, manifest, available) > 0) {
              menuScene.load.start();
            }
          }, 250);
        }
      } catch (err) {
        showFatalRecovery(err);
      }
    };

    const revealSkipButton = (available?: ReadonlySet<string>): void => {
      if (finished || skipBtn || !this.scene.isActive('PreloadScene')) return;
      detail.setText('当前网络连接较慢，可直接跳过高清资源用内置像素版游玩');
      skipBtn = new Button(this, cx - 108, cy + 84, {
        id: 'preload.skip',
        label: '跳过加载直接进入',
        width: 216,
        height: 38,
        fontSize: 13,
        variant: 'primary',
        onClick: () => finishLoad(available, { fallbackReason: 'skip' }),
      });
    };

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      clearTimers();
    });

    // Global safety timers start immediately so even a hung available.json / font cannot freeze boot
    skipTimer = setTimeout(() => revealSkipButton(), SKIP_BTN_DELAY_MS);
    hardTimer = setTimeout(() => finishLoad(undefined, { fallbackReason: 'timeout' }), HARD_TIMEOUT_MS);

    const fontReady =
      typeof document !== 'undefined' && 'fonts' in document
        ? Promise.race([
            document.fonts.load('10px FusionPixel10').catch(() => []),
            new Promise((resolve) => setTimeout(resolve, 1500)),
          ])
        : Promise.resolve([]);

    void Promise.all([fetchAvailableAssets(3500), fontReady])
      .then(([available]) => {
        if (finished || !this.scene.isActive('PreloadScene')) return;
        this.load.maxParallelDownloads = INITIAL_MAX_PARALLEL;
        this.load.xhr.timeout = XHR_FILE_TIMEOUT_MS;

        const queued = queueAvailableExternalAssets(this, manifest, available, {
          deferNonMenuBgm: true,
          deferSecondaryIllustrations: true,
        });
        const totalQueued = queued.externalSprites.length + queued.externalAudio.length;
        if (totalQueued === 0) {
          finishLoad(available);
          return;
        }

        let completedCount = 0;
        let failedCount = 0;
        const updateProgressLabel = (): void => {
          const done = Math.min(totalQueued, completedCount + failedCount);
          const pct = Math.round((done / totalQueued) * 100);
          status.setText(`加载资源中 (${done}/${totalQueued} · ${pct}%)`);
        };
        updateProgressLabel();

        this.load.on('progress', (val: number) => {
          if (finished) return;
          barFill.width = Math.max(2, Math.round((barW - 4) * val));
        });
        this.load.on('filecomplete', () => {
          if (finished) return;
          completedCount += 1;
          updateProgressLabel();
        });
        this.load.on('loaderror', () => {
          if (finished) return;
          failedCount += 1;
          updateProgressLabel();
        });
        this.load.once('complete', () => {
          if (finished || !this.scene.isActive('PreloadScene')) return;
          finishLoad(available, { failedCount });
        });
        this.load.start();
      })
      .catch((err) => {
        if (!finished && this.scene.isActive('PreloadScene')) {
          showFatalRecovery(err);
        }
      });
  }
}
