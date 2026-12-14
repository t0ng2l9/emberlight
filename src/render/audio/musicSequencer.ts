import { type MusicRecipe, noteToHz } from './recipes';

export type MusicIntensity = 'calm' | 'wave' | 'danger';

interface ActiveTrack {
  gain: GainNode;
  filter: BiquadFilterNode;
  timer: number;
  step: number;
  stepSec: number;
  nextTime: number;
}

export class MusicSequencer {
  private readonly ctx: AudioContext;
  private readonly dest: AudioNode;
  private active: ActiveTrack | null = null;
  private currentKey: string | null = null;
  private intensity: MusicIntensity = 'calm';

  constructor(ctx: AudioContext, dest: AudioNode) {
    this.ctx = ctx;
    this.dest = dest;
  }

  isPlaying(): boolean {
    return this.active !== null;
  }

  resync(): void {
    if (!this.active) return;
    const now = this.ctx.currentTime;
    if (this.active.nextTime < now - this.active.stepSec) {
      this.active.nextTime = now + 0.05;
    }
  }

  setIntensity(intensity: MusicIntensity): void {
    if (this.intensity === intensity) return;
    this.intensity = intensity;
    if (!this.active) return;
    const now = this.ctx.currentTime;
    const targetGain = intensity === 'danger' ? 0.21 : intensity === 'wave' ? 0.19 : 0.14;
    const targetFreq = intensity === 'danger' ? 6200 : intensity === 'wave' ? 4400 : 1600;
    try {
      this.active.gain.gain.setTargetAtTime(targetGain, now, 0.25);
      this.active.filter.frequency.setTargetAtTime(targetFreq, now, 0.3);
    } catch {
      // ignore closed context
    }
  }

  play(key: string, recipe: MusicRecipe, fadeMs = 500): void {
    if (this.currentKey === key && this.active) return;
    this.stop(fadeMs);
    this.currentKey = key;

    const leadTokens = recipe.lead.trim().split(/\s+/);
    const bassTokens = recipe.bass.trim().split(/\s+/);
    const padTokens = recipe.pad ? recipe.pad.trim().split(/\s+/) : null;
    const stepSec = 60 / recipe.bpm / 2; // eighth note
    const fadeSec = fadeMs / 1000;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value =
      this.intensity === 'danger' ? 6200 : this.intensity === 'wave' ? 4400 : 1600;
    filter.Q.value = 0.7;

    const trackGain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    const baseTarget = this.intensity === 'danger' ? 0.21 : this.intensity === 'wave' ? 0.19 : 0.14;
    trackGain.gain.setValueAtTime(0.0001, now);
    trackGain.gain.linearRampToValueAtTime(baseTarget, now + fadeSec);
    trackGain.connect(filter);
    filter.connect(this.dest);

    const track: ActiveTrack = {
      gain: trackGain,
      filter,
      timer: 0,
      step: 0,
      stepSec,
      nextTime: now + 0.05,
    };

    const scheduleNote = (
      hz: number | null,
      wave: OscillatorType,
      time: number,
      vol: number,
      durMul = 0.85,
    ): void => {
      if (hz === null) return;
      const osc = this.ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(hz, time);

      const dur = stepSec * durMul;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, time);
      env.gain.linearRampToValueAtTime(vol, time + Math.min(0.02, dur * 0.2));
      env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

      osc.connect(env);
      env.connect(trackGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    };

    const tick = (): void => {
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      if (track.nextTime < now - stepSec) {
        track.nextTime = now + 0.05;
      }
      const lookahead = 0.1; // 100ms lookahead
      while (track.nextTime < now + lookahead) {
        const lTok = leadTokens[track.step % leadTokens.length] ?? '-';
        const bTok = bassTokens[track.step % bassTokens.length] ?? '-';
        scheduleNote(noteToHz(lTok), recipe.leadWave, track.nextTime, 0.38, 0.86);
        scheduleNote(noteToHz(bTok), recipe.bassWave, track.nextTime, 0.3, 0.92);
        if (padTokens) {
          const pTok = padTokens[track.step % padTokens.length] ?? '-';
          scheduleNote(
            noteToHz(pTok),
            recipe.padWave ?? 'sine',
            track.nextTime,
            0.16,
            6.5,
          );
        }
        track.step += 1;
        track.nextTime += stepSec;
      }
    };

    track.timer = window.setInterval(tick, 50);
    tick();
    this.active = track;
  }

  stop(fadeMs = 500): void {
    const prev = this.active;
    this.active = null;
    this.currentKey = null;
    if (!prev) return;
    window.clearInterval(prev.timer);
    const now = this.ctx.currentTime;
    const fadeSec = fadeMs / 1000;
    try {
      prev.gain.gain.cancelScheduledValues(now);
      prev.gain.gain.setValueAtTime(Math.max(0.0001, prev.gain.gain.value), now);
      prev.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      window.setTimeout(() => {
        try {
          prev.gain.disconnect();
          prev.filter.disconnect();
        } catch {
          // ignore disconnect errors
        }
      }, fadeMs + 60);
    } catch {
      // ignore closed audio context
    }
  }
}
