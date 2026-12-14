import type { SfxRecipe } from './recipes';

let cachedNoiseBuffer: AudioBuffer | null = null;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let seed = 0x12345678;
  for (let i = 0; i < length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

/**
 * Plays a synthesized SFX recipe.
 * @param rate  Pitch multiplier (1 = original). Used for per-play pitch variation.
 * @param gainMul Volume multiplier (1 = original).
 */
export function playSfxRecipe(
  ctx: AudioContext,
  dest: AudioNode,
  recipe: SfxRecipe,
  rate = 1,
  gainMul = 1,
): void {
  const now = ctx.currentTime;

  if (recipe.kind === 'synth') {
    const dur = recipe.durationMs / 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(recipe.gain * gainMul, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    gain.connect(dest);

    if (recipe.wave === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(80, recipe.fromHz * rate), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, recipe.toHz * rate), now + dur);
      src.connect(filter);
      filter.connect(gain);
      src.start(now);
      src.stop(now + dur);
    } else {
      const osc = ctx.createOscillator();
      osc.type = recipe.wave;
      osc.frequency.setValueAtTime(Math.max(20, recipe.fromHz * rate), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, recipe.toHz * rate), now + dur);
      osc.connect(gain);
      osc.start(now);
      osc.stop(now + dur);
    }
    return;
  }

  // Arp recipe
  const stepSec = recipe.stepMs / 1000;
  for (let i = 0; i < recipe.notes.length; i++) {
    const start = now + i * stepSec;
    const end = start + stepSec * 0.95;
    const osc = ctx.createOscillator();
    osc.type = recipe.wave;
    osc.frequency.setValueAtTime(Math.max(20, recipe.notes[i]! * rate), start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(recipe.gain * gainMul, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(end);
  }
}
