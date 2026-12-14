import Phaser from 'phaser';
import { DEPTH } from '../layout';
import { createPixelText } from '../text';

export type FloatingTextPriority = 'normal' | 'high';

const MAX_FLOATING_TEXTS = 48;

interface PoolEntry {
  text: Phaser.GameObjects.Text;
  active: boolean;
  priority: FloatingTextPriority;
  spawnSeq: number;
  tween: Phaser.Tweens.Tween | null;
}

export class FloatingTextPool {
  private readonly scene: Phaser.Scene;
  private readonly pool: PoolEntry[] = [];
  private nextSeq = 1;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const txt = createPixelText(scene, -100, -100, '', {
        size: 8,
        originX: 0.5,
        originY: 0.5,
      })
        .setDepth(DEPTH.FX + 15)
        .setVisible(false);
      this.pool.push({
        text: txt,
        active: false,
        priority: 'normal',
        spawnSeq: 0,
        tween: null,
      });
    }
  }

  spawn(
    x: number,
    y: number,
    content: string,
    color: string,
    scaleStart = 1,
    priority: FloatingTextPriority = 'normal',
  ): void {
    let entry = this.pool.find((p) => !p.active);
    if (!entry && priority === 'high') {
      // Preempt oldest 'normal' entry first (fallback to oldest overall) so critical callouts are never dropped
      let oldestNormal: PoolEntry | undefined;
      let oldestAny: PoolEntry | undefined;
      for (const p of this.pool) {
        if (!oldestAny || p.spawnSeq < oldestAny.spawnSeq) {
          oldestAny = p;
        }
        if (p.priority === 'normal' && (!oldestNormal || p.spawnSeq < oldestNormal.spawnSeq)) {
          oldestNormal = p;
        }
      }
      entry = oldestNormal ?? oldestAny;
    }
    if (!entry) return;

    if (entry.tween) {
      entry.tween.stop();
      entry.tween.remove();
      entry.tween = null;
    }
    this.scene.tweens.killTweensOf(entry.text);

    const seq = this.nextSeq++;
    entry.active = true;
    entry.priority = priority;
    entry.spawnSeq = seq;

    const t = entry.text;
    t.setText(content);
    t.setColor(color);
    t.setPosition(Math.round(x), Math.round(y));
    t.setScale(scaleStart);
    t.setAlpha(1);
    t.setDepth(DEPTH.FX + (priority === 'high' ? 16 : 15));
    t.setVisible(true);

    entry.tween = this.scene.tweens.add({
      targets: t,
      y: Math.round(y - 12),
      scaleX: 1,
      scaleY: 1,
      alpha: 0,
      duration: priority === 'high' ? 680 : 600,
      ease: 'Cubic.Out',
      onComplete: () => {
        if (entry.spawnSeq !== seq) return;
        entry.active = false;
        entry.tween = null;
        if (t.scene) t.setVisible(false);
      },
    });
  }

  destroy(): void {
    for (const p of this.pool) {
      if (p.tween) {
        p.tween.stop();
        p.tween.remove();
        p.tween = null;
      }
      p.text.destroy();
    }
    this.pool.length = 0;
  }
}
