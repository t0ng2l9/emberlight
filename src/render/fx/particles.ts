import Phaser from 'phaser';
import { DEPTH } from '../layout';

const MAX_PARTICLES = 320;

export type ParticleShape = 'dot' | 'spark' | 'shard' | 'smoke';

export interface ParticleBurstOpts {
  shape?: ParticleShape;
  drag?: number;
  gravity?: number;
  scaleStart?: number;
  scaleEnd?: number;
  additive?: boolean;
  spin?: number;
}

interface ParticleSlot {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  scaleStart: number;
  scaleEnd: number;
  spin: number;
  alignVelocity: boolean;
  lifeMs: number;
  maxLifeMs: number;
  homingTarget: { x: number; y: number; startX: number; startY: number; arcY: number } | null;
}

function textureForShape(scene: Phaser.Scene, shape: ParticleShape): string {
  if (shape === 'spark' && scene.textures.exists('fx_particle_spark')) return 'fx_particle_spark';
  if (shape === 'shard' && scene.textures.exists('fx_particle_shard')) return 'fx_particle_shard';
  if (shape === 'smoke' && scene.textures.exists('fx_particle_smoke')) return 'fx_particle_smoke';
  return 'fx_dot';
}

export class ParticlePool {
  private readonly scene: Phaser.Scene;
  private readonly slots: ParticleSlot[] = [];
  private rngState = 0x9e3779b9;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const img = scene.add
        .image(-100, -100, 'fx_dot', 0)
        .setDepth(DEPTH.FX + 8)
        .setVisible(false);
      this.slots.push({
        sprite: img,
        active: false,
        vx: 0,
        vy: 0,
        drag: 0,
        gravity: 0,
        scaleStart: 1,
        scaleEnd: 1,
        spin: 0,
        alignVelocity: false,
        lifeMs: 0,
        maxLifeMs: 300,
        homingTarget: null,
      });
    }
  }

  private rand(): number {
    this.rngState = (Math.imul(this.rngState, 1664525) + 1013904223) >>> 0;
    return this.rngState / 0xffffffff;
  }

  burst(
    x: number,
    y: number,
    count: number,
    tint: number,
    speedMin = 16,
    speedMax = 54,
    lifeMs = 340,
    upwardBias = 0,
    opts?: ParticleBurstOpts,
  ): void {
    const shape = opts?.shape ?? 'dot';
    const texKey = textureForShape(this.scene, shape);
    const drag = opts?.drag ?? (shape === 'smoke' ? 2.4 : shape === 'spark' ? 1.8 : 0.8);
    const gravity = opts?.gravity ?? (shape === 'shard' ? 95 : shape === 'smoke' ? -14 : 20);
    const scaleStart = opts?.scaleStart ?? (shape === 'smoke' ? 0.7 : 1);
    const scaleEnd = opts?.scaleEnd ?? (shape === 'smoke' ? 1.65 : shape === 'shard' ? 0.35 : 0.6);
    const additive = opts?.additive ?? (shape === 'spark' || shape === 'dot');
    const spin = opts?.spin ?? (shape === 'shard' ? 8 : 0);

    let spawned = 0;
    for (const slot of this.slots) {
      if (slot.active) continue;
      const ang = this.rand() * Math.PI * 2;
      const spd = speedMin + this.rand() * (speedMax - speedMin);
      const jitterLife = lifeMs * (0.8 + this.rand() * 0.4);
      slot.active = true;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = Math.sin(ang) * spd - upwardBias;
      slot.drag = drag;
      slot.gravity = gravity;
      slot.scaleStart = scaleStart;
      slot.scaleEnd = scaleEnd;
      slot.spin = spin !== 0 ? (this.rand() > 0.5 ? spin : -spin) : 0;
      slot.alignVelocity = shape === 'spark';
      slot.lifeMs = jitterLife;
      slot.maxLifeMs = jitterLife;
      slot.homingTarget = null;

      slot.sprite.setTexture(texKey, 0);
      slot.sprite.setPosition(Math.round(x), Math.round(y));
      slot.sprite.setTint(tint);
      slot.sprite.setScale(scaleStart);
      slot.sprite.setRotation(slot.alignVelocity ? Math.atan2(slot.vy, slot.vx) : this.rand() * Math.PI * 2);
      slot.sprite.setBlendMode(additive ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
      slot.sprite.setAlpha(shape === 'smoke' ? 0.65 : 1);
      slot.sprite.setVisible(true);
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  /**
   * Arc glowing ember orbs from a kill position back into the Lighthouse Core.
   */
  flyTo(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    count: number,
    tint: number,
    durationMs = 520,
  ): void {
    const texKey = textureForShape(this.scene, 'shard');
    let spawned = 0;
    for (const slot of this.slots) {
      if (slot.active) continue;
      const life = durationMs * (0.82 + this.rand() * 0.36);
      const scatterX = (this.rand() - 0.5) * 14;
      const scatterY = (this.rand() - 0.5) * 10;
      const arcY = -18 - this.rand() * 26;
      slot.active = true;
      slot.vx = 0;
      slot.vy = 0;
      slot.drag = 0;
      slot.gravity = 0;
      slot.scaleStart = 1.1;
      slot.scaleEnd = 0.45;
      slot.spin = 6;
      slot.alignVelocity = false;
      slot.lifeMs = life;
      slot.maxLifeMs = life;
      slot.homingTarget = {
        x: toX,
        y: toY,
        startX: fromX + scatterX,
        startY: fromY + scatterY,
        arcY,
      };

      slot.sprite.setTexture(texKey, 0);
      slot.sprite.setPosition(Math.round(fromX + scatterX), Math.round(fromY + scatterY));
      slot.sprite.setTint(tint);
      slot.sprite.setScale(1.1);
      slot.sprite.setBlendMode(Phaser.BlendModes.ADD);
      slot.sprite.setAlpha(1);
      slot.sprite.setVisible(true);
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    for (const slot of this.slots) {
      if (!slot.active) continue;
      slot.lifeMs -= deltaMs;
      if (slot.lifeMs <= 0) {
        slot.active = false;
        slot.homingTarget = null;
        slot.sprite.setVisible(false);
        continue;
      }
      const progress = 1 - Math.max(0, slot.lifeMs / slot.maxLifeMs);
      const scale = slot.scaleStart + (slot.scaleEnd - slot.scaleStart) * progress;
      slot.sprite.setScale(scale);

      if (slot.homingTarget) {
        const h = slot.homingTarget;
        const ease = progress * progress * (3 - 2 * progress);
        const mx = (h.startX + h.x) * 0.5;
        const my = (h.startY + h.y) * 0.5 + h.arcY;
        const inv = 1 - ease;
        const px = inv * inv * h.startX + 2 * inv * ease * mx + ease * ease * h.x;
        const py = inv * inv * h.startY + 2 * inv * ease * my + ease * ease * h.y;
        slot.sprite.setPosition(px, py);
        slot.sprite.rotation += slot.spin * dt;
        slot.sprite.setAlpha(progress < 0.85 ? 0.95 : (1 - progress) / 0.15);
      } else {
        if (slot.drag > 0) {
          const damp = Math.max(0, 1 - slot.drag * dt);
          slot.vx *= damp;
          slot.vy *= damp;
        }
        slot.vy += slot.gravity * dt;
        slot.sprite.x += slot.vx * dt;
        slot.sprite.y += slot.vy * dt;
        if (slot.alignVelocity) {
          slot.sprite.setRotation(Math.atan2(slot.vy, slot.vx));
        } else if (slot.spin !== 0) {
          slot.sprite.rotation += slot.spin * dt;
        }
        slot.sprite.setAlpha(Math.max(0, 1 - progress));
      }
    }
  }

  destroy(): void {
    for (const slot of this.slots) {
      slot.sprite.destroy();
    }
    this.slots.length = 0;
  }
}
