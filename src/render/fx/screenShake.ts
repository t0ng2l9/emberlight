import type Phaser from 'phaser';

export function triggerScreenShake(
  scene: Phaser.Scene,
  enabled: boolean,
  durationMs: number,
  intensity: number,
): void {
  if (!enabled) return;
  scene.cameras.main.shake(durationMs, intensity, false);
}
