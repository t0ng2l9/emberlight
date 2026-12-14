import Phaser from 'phaser';
import { getAppContext } from '../appContext';
import { THEME_HEX } from '../theme';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create(): void {
    this.cameras.main.setBackgroundColor(THEME_HEX.bgDeepest);
    const ctx = getAppContext(this);
    ctx.audio.attachPhaserSound(this.sound);
    this.scene.start('PreloadScene');
  }
}
