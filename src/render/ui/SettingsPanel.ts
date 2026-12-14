import Phaser from 'phaser';
import { t } from '../../i18n';
import { getAppContext } from '../appContext';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { Button } from './Button';
import { ConfirmDialog } from './ConfirmDialog';
import { Panel } from './Panel';
import { Slider } from './Slider';
import { Toggle } from './Toggle';

export class SettingsPanel extends Phaser.GameObjects.Container {
  constructor(scene: Phaser.Scene, onClose?: () => void) {
    super(scene, 0, 0);
    addToUiLayer(scene, this);
    this.setDepth(DEPTH.OVERLAY + 20);
    const ctx = getAppContext(scene);
    const m = getUiMetrics(scene);

    const backdrop = scene.add
      .rectangle(m.width / 2, m.height / 2, m.width, m.height, THEME_NUM.bgDeepest, 0.78)
      .setInteractive();

    const w = Math.min(520, m.width - 28);
    const h = m.isPortrait ? 560 : 504;
    const px = Math.round((m.width - w) / 2);
    const py = Math.round((m.height - h) / 2);
    const step = m.isPortrait ? 42 : 34;

    const panel = new Panel(scene, px, py, w, h, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.copperMid,
    });
    const title = createPixelText(scene, px + w / 2, py + 18, t('settings.title'), {
      size: 20,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
      originY: 0,
    });

    const s = ctx.profile.settings;
    const padX = m.isPortrait ? 24 : 32;
    let rowY = py + 62;
    const masterSlider = new Slider(scene, px + padX, rowY, {
      label: '主音量',
      width: w - padX * 2,
      value: s.masterVolume,
      onChange: (v) =>
        ctx.commitProfile((p) => ({ ...p, settings: { ...p.settings, masterVolume: v } })),
    });
    rowY += step + 2;
    const musicSlider = new Slider(scene, px + padX, rowY, {
      label: '音乐音量',
      width: w - padX * 2,
      value: s.musicVolume,
      onChange: (v) =>
        ctx.commitProfile((p) => ({ ...p, settings: { ...p.settings, musicVolume: v } })),
    });
    rowY += step + 2;
    const sfxSlider = new Slider(scene, px + padX, rowY, {
      label: '音效音量',
      width: w - padX * 2,
      value: s.sfxVolume,
      onChange: (v) =>
        ctx.commitProfile((p) => ({ ...p, settings: { ...p.settings, sfxVolume: v } })),
    });

    rowY += step + 8;
    const shakeToggle = new Toggle(scene, px + padX, rowY, {
      label: '屏幕震动',
      checked: s.screenShake,
      onChange: (checked) =>
        ctx.commitProfile((p) => ({ ...p, settings: { ...p.settings, screenShake: checked } })),
    });
    rowY += step;
    const dmgToggle = new Toggle(scene, px + padX, rowY, {
      label: '伤害飘字',
      checked: s.showDamageNumbers,
      onChange: (checked) =>
        ctx.commitProfile((p) => ({
          ...p,
          settings: { ...p.settings, showDamageNumbers: checked },
        })),
    });
    rowY += step;
    const speedSteps: Array<0.5 | 1 | 2> = [0.5, 1, 2];
    const speedBtn = new Button(scene, px + padX, rowY, {
      id: 'settings.defaultSpeed',
      label: `${t('settings.defaultSpeed')}: ${s.defaultSpeed}x`,
      width: w - padX * 2,
      height: m.isPortrait ? 34 : 28,
      fontSize: m.isPortrait ? 12 : 10,
      variant: 'secondary',
      onClick: () => {
        const cur = ctx.profile.settings.defaultSpeed;
        const next = speedSteps[(speedSteps.indexOf(cur) + 1) % speedSteps.length]!;
        ctx.commitProfile((p) => ({
          ...p,
          settings: { ...p.settings, defaultSpeed: next },
        }));
        speedBtn.setLabel(`${t('settings.defaultSpeed')}: ${next}x`);
      },
    });
    rowY += m.isPortrait ? 42 : 36;
    const autoSortToggle = new Toggle(scene, px + padX, rowY, {
      id: 'settings.autoSortHand',
      label: '自动整理手牌（按类型与费用分组）',
      checked: Boolean(s.autoSortHand),
      onChange: (checked) =>
        ctx.commitProfile((p) => ({
          ...p,
          settings: { ...p.settings, autoSortHand: checked },
        })),
    });
    rowY += step;
    const colorblindToggle = new Toggle(scene, px + padX, rowY, {
      id: 'settings.colorblind',
      label: t('settings.colorblind'),
      checked: Boolean(s.colorblindMode),
      onChange: (checked) =>
        ctx.commitProfile((p) => ({
          ...p,
          settings: { ...p.settings, colorblindMode: checked },
        })),
    });
    rowY += step;
    const fullscreenToggle = new Toggle(scene, px + padX, rowY, {
      id: 'settings.fullscreen',
      label: '全屏显示',
      checked: s.fullscreen,
      onChange: (checked) => {
        ctx.commitProfile((p) => ({
          ...p,
          settings: { ...p.settings, fullscreen: checked },
        }));
        if (typeof document !== 'undefined') {
          if (checked && !document.fullscreenElement) {
            if (typeof document.documentElement.requestFullscreen === 'function') {
              void document.documentElement.requestFullscreen().catch(() => {
                ctx.toast('当前浏览器不支持网页全屏，可添加到主屏幕体验全屏');
              });
            } else {
              ctx.toast('当前浏览器不支持网页全屏，可添加到主屏幕体验全屏');
            }
          } else if (!checked && document.fullscreenElement) {
            void document.exitFullscreen?.().catch(() => undefined);
          }
        }
      },
    });

    const footerBtnW = Math.min(168, Math.floor((w - padX * 2 - 20) / 2));
    const footerBtnH = m.isPortrait ? 40 : 32;
    const footerY = py + h - footerBtnH - 20;

    const resetBtn = new Button(scene, px + padX, footerY, {
      id: 'settings.resetSave',
      label: '重置存档',
      width: footerBtnW,
      height: footerBtnH,
      fontSize: m.isPortrait ? 12 : 10,
      variant: 'danger',
      onClick: () => {
        new ConfirmDialog(scene, {
          title: '重置全部存档',
          message: '将清空灯塔等级、解锁、成就、图鉴与当前远征，且不可撤销！确定重置？',
          onConfirm: () => {
            const fresh = ctx.saveManager.reset();
            ctx.commitProfile(() => fresh);
            ctx.toast('存档已重置为初始状态');
            this.destroy();
            onClose?.();
            scene.scene.start('MainMenuScene');
          },
        });
      },
    });

    const closeBtn = new Button(scene, px + w - padX - footerBtnW, footerY, {
      id: 'settings.close',
      label: '关闭',
      width: footerBtnW,
      height: footerBtnH,
      fontSize: m.isPortrait ? 12 : 10,
      onClick: () => {
        this.destroy();
        onClose?.();
      },
    });

    this.add([
      backdrop,
      panel,
      title,
      masterSlider,
      musicSlider,
      sfxSlider,
      shakeToggle,
      dmgToggle,
      speedBtn,
      autoSortToggle,
      colorblindToggle,
      fullscreenToggle,
      resetBtn,
      closeBtn,
    ]);
    scene.add.existing(this);
  }
}
