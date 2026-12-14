import Phaser from 'phaser';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';
import { THEME_HEX, THEME_NUM } from '../theme';
import { addToUiLayer, getUiMetrics } from '../uiCamera';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Panel } from '../ui/Panel';
import { SettingsPanel } from '../ui/SettingsPanel';

export interface PauseOverlayOptions {
  inWave: boolean;
  isPrologue: boolean;
  onResume: () => void;
  onQuitToMenu: () => void;
  onAbandonRun: () => void;
}

export class PauseOverlay extends Phaser.GameObjects.Container {
  constructor(scene: Phaser.Scene, opts: PauseOverlayOptions) {
    super(scene, 0, 0);
    addToUiLayer(scene, this);
    this.setDepth(DEPTH.OVERLAY);

    const m = getUiMetrics(scene);
    const backdrop = scene.add
      .rectangle(m.width / 2, m.height / 2, m.width, m.height, THEME_NUM.bgDeepest, 0.78)
      .setInteractive();

    const w = Math.min(380, m.width - 48);
    const h = m.isPortrait ? 336 : 300;
    const px = Math.round((m.width - w) / 2);
    const py = Math.round((m.height - h) / 2);
    const btnW = w - 80;
    const btnH = m.isPortrait ? 44 : 36;
    const btnStep = m.isPortrait ? 58 : 50;
    const btnX = px + Math.round((w - btnW) / 2);
    const btnStartY = py + 74;

    const panel = new Panel(scene, px, py, w, h, {
      bgColor: THEME_NUM.bgDark,
      innerBorderColor: THEME_NUM.emberOrange,
    });

    const title = createPixelText(scene, px + w / 2, py + 22, '战斗暂停', {
      size: 20,
      color: THEME_HEX.emberYellow,
      originX: 0.5,
    });

    const resumeBtn = new Button(scene, btnX, btnStartY, {
      id: 'pause.resume',
      label: '继续战斗',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 13 : 10,
      variant: 'primary',
      onClick: () => {
        this.destroy();
        opts.onResume();
      },
    });

    const settingsBtn = new Button(scene, btnX, btnStartY + btnStep, {
      id: 'pause.settings',
      label: '系统设置',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 13 : 10,
      onClick: () => {
        new SettingsPanel(scene);
      },
    });

    const quitBtn = new Button(scene, btnX, btnStartY + btnStep * 2, {
      id: 'pause.quit',
      label: '返回主菜单',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 13 : 10,
      onClick: () => {
        if (opts.inWave && !opts.isPrologue) {
          new ConfirmDialog(scene, {
            title: '返回主菜单',
            message: '当前波次尚未结束，退出后下次继续将回退到本波开始前检查点。确定退出？',
            onConfirm: () => {
              this.destroy();
              opts.onQuitToMenu();
            },
          });
        } else {
          this.destroy();
          opts.onQuitToMenu();
        }
      },
    });

    const abandonBtn = new Button(scene, btnX, btnStartY + btnStep * 3, {
      id: 'pause.abandon',
      label: opts.isPrologue ? '跳过序章' : '放弃远征',
      width: btnW,
      height: btnH,
      fontSize: m.isPortrait ? 13 : 10,
      variant: 'danger',
      onClick: () => {
        new ConfirmDialog(scene, {
          title: opts.isPrologue ? '跳过序章' : '放弃远征',
          message: opts.isPrologue
            ? '跳过序章教学并返回主菜单？'
            : '确定放弃当前远征？将直接进入结算界面。',
          onConfirm: () => {
            this.destroy();
            opts.onAbandonRun();
          },
        });
      },
    });

    this.add([backdrop, panel, title, resumeBtn, settingsBtn, quitBtn, abandonBtn]);
    scene.add.existing(this);
  }
}
