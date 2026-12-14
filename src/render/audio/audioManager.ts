import type Phaser from 'phaser';
import type { Settings } from '../../core/types';
import type { BgmKey, SfxKey } from '../assets/manifest';
import { MusicSequencer } from './musicSequencer';
import { BGM_RECIPES, SFX_RECIPES } from './recipes';
import { playSfxRecipe } from './synth';

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private ambientFilter: BiquadFilterNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sequencer: MusicSequencer | null = null;
  private phaserSound: Phaser.Sound.BaseSoundManager | null = null;
  private externalBgm: Phaser.Sound.BaseSound | null = null;
  private currentBgmKey: BgmKey | null = null;
  private readonly lastPlayedMs = new Map<string, number>();
  private recentSfxTimestamps: number[] = [];

  private masterVol = 0.8;
  private musicVol = 0.6;
  private sfxVol = 0.8;
  private unlocked = false;
  private lastCombatSig = '';
  private lifecycleAttached = false;

  constructor() {
    this.attachLifecycleListeners();
  }

  private getPhaserContext(): AudioContext | null {
    return this.phaserSound && 'context' in this.phaserSound
      ? ((this.phaserSound as Phaser.Sound.WebAudioSoundManager).context as AudioContext)
      : null;
  }

  private attachLifecycleListeners(): void {
    if (this.lifecycleAttached) return;
    this.lifecycleAttached = true;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        const phaserCtx = this.getPhaserContext();
        if (document.hidden) {
          if (this.ctx && this.ctx.state === 'running') {
            void this.ctx.suspend().catch(() => undefined);
          }
          if (phaserCtx && phaserCtx.state === 'running') {
            void phaserCtx.suspend().catch(() => undefined);
          }
        } else if (this.unlocked) {
          this.sequencer?.resync();
          if (this.ctx && this.ctx.state !== 'running') {
            void this.ctx.resume().then(() => this.sequencer?.resync()).catch(() => undefined);
          }
          if (phaserCtx && phaserCtx.state !== 'running') {
            void phaserCtx.resume().catch(() => undefined);
          }
        }
      });
    }

    if (typeof window !== 'undefined') {
      window.addEventListener(
        'pointerdown',
        () => {
          const phaserCtx = this.getPhaserContext();
          if (
            !this.unlocked ||
            (this.ctx && this.ctx.state !== 'running') ||
            (phaserCtx && phaserCtx.state !== 'running')
          ) {
            this.unlock();
          }
        },
        { passive: true },
      );
    }
  }

  attachPhaserSound(sound: Phaser.Sound.BaseSoundManager): void {
    this.phaserSound = sound;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const master = ctx.createGain();
      const sfx = ctx.createGain();
      const music = ctx.createGain();
      master.gain.value = this.masterVol;
      sfx.gain.value = this.sfxVol;
      music.gain.value = this.musicVol * 0.72;
      sfx.connect(master);
      // Music bus goes through a low-pass filter so bullet-time can muffle it smoothly
      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = 20000;
      musicFilter.Q.value = 0.7;
      music.connect(musicFilter);
      musicFilter.connect(master);
      this.attachMusicReverb(ctx, musicFilter, master);
      master.connect(ctx.destination);

      this.ctx = ctx;
      this.masterGain = master;
      this.sfxGain = sfx;
      this.musicGain = music;
      this.musicFilter = musicFilter;
      this.sequencer = new MusicSequencer(ctx, music);
      this.startCoastalAmbience(ctx, music);
      return ctx;
    } catch {
      return null;
    }
  }

  private attachMusicReverb(ctx: AudioContext, music: GainNode, master: GainNode): void {
    try {
      const durationSec = 1.4;
      const len = Math.floor(ctx.sampleRate * durationSec);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = impulse.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const decay = Math.pow(1 - i / len, 2.8);
          const white = Math.random() * 2 - 1;
          lp = lp * 0.68 + white * 0.32;
          data[i] = lp * decay * 0.65;
        }
      }
      const convolver = ctx.createConvolver();
      convolver.buffer = impulse;
      const wet = ctx.createGain();
      wet.gain.value = 0.24;
      music.connect(convolver);
      convolver.connect(wet);
      wet.connect(master);
    } catch {
      // Ignore if ConvolverNode is unavailable
    }
  }

  private startCoastalAmbience(ctx: AudioContext, dest: AudioNode): void {
    try {
      const sampleRate = ctx.sampleRate;
      const len = sampleRate * 3;
      const buf = ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.03 * white) / 1.03;
        data[i] = last * 2.2;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 340;
      filter.Q.value = 0.8;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const ambGain = ctx.createGain();
      ambGain.gain.value = 0.042;
      src.connect(filter);
      filter.connect(ambGain);
      ambGain.connect(dest);

      src.start();
      lfo.start();
      this.ambientGain = ambGain;
      this.ambientFilter = filter;
    } catch {
      // ignore audio graph errors
    }
  }

  setCombatState(inWave: boolean, lowHp: boolean): void {
    const sig = `${inWave ? 1 : 0}:${lowHp ? 1 : 0}`;
    if (sig === this.lastCombatSig) return;
    this.lastCombatSig = sig;
    if (this.sequencer) {
      this.sequencer.setIntensity(lowHp ? 'danger' : inWave ? 'wave' : 'calm');
    }
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(inWave ? 0.028 : 0.045, this.ctx.currentTime, 0.4);
    }
  }

  /** Bullet-time: muffle music & ambience with a smooth low-pass sweep (and restore on exit). */
  setSlowMo(on: boolean): void {
    if (!this.musicFilter || !this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicFilter.frequency.cancelScheduledValues(t);
    this.musicFilter.frequency.setTargetAtTime(on ? 900 : 20000, t, on ? 0.08 : 0.12);
  }

  setAmbienceAct(act: number): void {
    if (!this.ambientFilter || !this.ctx) return;
    const freq = act === 2 ? 480 : act === 4 ? 220 : 340;
    this.ambientFilter.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.5);
  }

  unlock(): void {
    const wasUnlocked = this.unlocked;
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && ctx.state !== 'running') {
      void ctx.resume().then(() => this.sequencer?.resync()).catch(() => undefined);
    } else {
      this.sequencer?.resync();
    }
    const phaserCtx = this.getPhaserContext();
    if (phaserCtx && phaserCtx.state !== 'running') {
      void phaserCtx.resume().catch(() => undefined);
    }
    if (this.currentBgmKey && (!wasUnlocked || (!this.externalBgm && !this.sequencer?.isPlaying()))) {
      const key = this.currentBgmKey;
      this.currentBgmKey = null;
      this.playBgm(key);
    }
  }

  applySettings(settings: Pick<Settings, 'masterVolume' | 'musicVolume' | 'sfxVolume'>): void {
    this.masterVol = settings.masterVolume;
    this.musicVol = settings.musicVolume;
    this.sfxVol = settings.sfxVolume;
    if (this.masterGain) this.masterGain.gain.value = this.masterVol;
    if (this.musicGain) this.musicGain.gain.value = this.musicVol * 0.72;
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVol;
    if (this.externalBgm && 'setVolume' in this.externalBgm) {
      (this.externalBgm as Phaser.Sound.WebAudioSound).setVolume(this.masterVol * this.musicVol * 0.65);
    }
  }

  playSfx(key: SfxKey, pitchMul = 1.0): void {
    const recipe = SFX_RECIPES[key];
    if (!recipe) return;

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (recipe.throttleMs !== undefined) {
      const prev = this.lastPlayedMs.get(key) ?? -Infinity;
      if (nowMs - prev < recipe.throttleMs) return;
      this.lastPlayedMs.set(key, nowMs);
    }

    if (!this.unlocked) return;

    const isUi = key === 'sfx_click' || key === 'sfx_draw' || key === 'sfx_map_step';
    const isAlert =
      key === 'sfx_core_hit' ||
      key === 'sfx_wave_start' ||
      key === 'sfx_boss_warn' ||
      key === 'sfx_victory' ||
      key === 'sfx_defeat';

    // Polyphony cap: max 6 rapid non-alert SFX in any 100ms window to prevent clipping; alerts are exempt
    this.recentSfxTimestamps = this.recentSfxTimestamps.filter((t) => nowMs - t < 100);
    if (!isAlert) {
      if (this.recentSfxTimestamps.length >= 6) return;
      this.recentSfxTimestamps.push(nowMs);
    }

    const mixMul = isUi ? 0.62 : isAlert ? 1.0 : 0.85;
    const clampedPitch = Math.max(0.75, Math.min(1.75, pitchMul));
    // Per-play pitch/volume variation so rapid combat sounds don't feel machine-gunned
    const detune = (isUi ? 1.0 : 0.94 + Math.random() * 0.12) * clampedPitch;
    const gainVar = isUi ? 1.0 : 0.88 + Math.random() * 0.12;

    // Prefer loaded external audio if present in Phaser cache
    if (this.phaserSound && this.phaserSound.game.cache.audio.exists(key)) {
      this.phaserSound.play(key, {
        volume: Math.min(1, this.masterVol * this.sfxVol * mixMul),
        rate: detune,
      });
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    if (ctx.state !== 'running') return;
    // Vary pitch for single-shot synth + throttled combat arps; keep melodic jingles in tune
    const pitchRate =
      recipe.kind === 'synth' || recipe.throttleMs !== undefined ? detune : clampedPitch;
    playSfxRecipe(ctx, this.sfxGain, recipe, pitchRate, gainVar);
  }

  playBgm(key: BgmKey): void {
    if (this.currentBgmKey === key) return;
    this.currentBgmKey = key;

    // Stop any previous external BGM
    if (this.externalBgm) {
      this.externalBgm.stop();
      this.externalBgm.destroy();
      this.externalBgm = null;
    }

    if (!this.unlocked) return;

    if (this.phaserSound && this.phaserSound.game.cache.audio.exists(key)) {
      this.sequencer?.stop(500);
      const snd = this.phaserSound.add(key, {
        loop: true,
        volume: this.masterVol * this.musicVol * 0.65,
      });
      snd.play();
      this.externalBgm = snd;
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.sequencer) return;
    const recipe = BGM_RECIPES[key];
    if (recipe) {
      this.sequencer.play(key, recipe, 500);
    }
  }

  stopBgm(): void {
    this.currentBgmKey = null;
    if (this.externalBgm) {
      this.externalBgm.stop();
      this.externalBgm.destroy();
      this.externalBgm = null;
    }
    this.sequencer?.stop(500);
  }
}
