import type { BgmKey, SfxKey } from '../assets/manifest';

export type SfxRecipe =
  | {
      kind: 'synth';
      wave: OscillatorType | 'noise';
      fromHz: number;
      toHz: number;
      durationMs: number;
      gain: number;
      throttleMs?: number;
    }
  | {
      kind: 'arp';
      wave: OscillatorType;
      notes: number[];
      stepMs: number;
      gain: number;
      throttleMs?: number;
    };

export interface MusicRecipe {
  bpm: number;
  leadWave: OscillatorType;
  lead: string;
  bassWave: OscillatorType;
  bass: string;
  padWave?: OscillatorType;
  pad?: string;
}

export const SFX_RECIPES: Readonly<Record<SfxKey, SfxRecipe>> = {
  sfx_click: { kind: 'synth', wave: 'square', fromHz: 600, toHz: 800, durationMs: 40, gain: 0.2 },
  sfx_error: { kind: 'synth', wave: 'sawtooth', fromHz: 200, toHz: 110, durationMs: 140, gain: 0.25 },
  sfx_card_play: { kind: 'synth', wave: 'triangle', fromHz: 420, toHz: 760, durationMs: 80, gain: 0.22 },
  sfx_draw: { kind: 'synth', wave: 'noise', fromHz: 900, toHz: 500, durationMs: 55, gain: 0.14 },
  sfx_build: { kind: 'arp', wave: 'square', notes: [262, 330, 392], stepMs: 45, gain: 0.24 },
  sfx_hit: { kind: 'synth', wave: 'square', fromHz: 320, toHz: 120, durationMs: 50, gain: 0.16, throttleMs: 60 },
  sfx_crit: { kind: 'arp', wave: 'square', notes: [659, 988], stepMs: 45, gain: 0.26, throttleMs: 80 },
  sfx_explosion: { kind: 'synth', wave: 'noise', fromHz: 220, toHz: 60, durationMs: 220, gain: 0.32, throttleMs: 100 },
  sfx_frost: { kind: 'synth', wave: 'sine', fromHz: 1200, toHz: 600, durationMs: 140, gain: 0.2, throttleMs: 100 },
  sfx_zap: { kind: 'synth', wave: 'sawtooth', fromHz: 1400, toHz: 420, durationMs: 90, gain: 0.22, throttleMs: 80 },
  sfx_enemy_die: { kind: 'synth', wave: 'triangle', fromHz: 300, toHz: 90, durationMs: 110, gain: 0.22, throttleMs: 70 },
  sfx_core_hit: { kind: 'synth', wave: 'sawtooth', fromHz: 180, toHz: 60, durationMs: 260, gain: 0.38 },
  sfx_gold: { kind: 'arp', wave: 'triangle', notes: [880, 1175], stepMs: 45, gain: 0.2, throttleMs: 80 },
  sfx_wave_start: { kind: 'arp', wave: 'sawtooth', notes: [220, 294, 330], stepMs: 90, gain: 0.26 },
  sfx_wave_clear: { kind: 'arp', wave: 'triangle', notes: [392, 494, 587, 784], stepMs: 70, gain: 0.26 },
  sfx_upgrade: { kind: 'arp', wave: 'triangle', notes: [440, 554, 659, 880], stepMs: 55, gain: 0.28 },
  sfx_reward: { kind: 'arp', wave: 'triangle', notes: [523, 659, 784], stepMs: 70, gain: 0.25 },
  sfx_victory: { kind: 'arp', wave: 'triangle', notes: [523, 659, 784, 1047, 1319], stepMs: 110, gain: 0.32 },
  sfx_defeat: { kind: 'arp', wave: 'sawtooth', notes: [392, 349, 311, 262], stepMs: 150, gain: 0.28 },
  sfx_trap: { kind: 'synth', wave: 'square', fromHz: 300, toHz: 80, durationMs: 90, gain: 0.3 },
  sfx_barricade_hit: { kind: 'synth', wave: 'noise', fromHz: 400, toHz: 180, durationMs: 60, gain: 0.2, throttleMs: 100 },
  sfx_barricade_break: { kind: 'synth', wave: 'noise', fromHz: 300, toHz: 70, durationMs: 300, gain: 0.4 },
  sfx_hex: { kind: 'synth', wave: 'sine', fromHz: 500, toHz: 250, durationMs: 120, gain: 0.2, throttleMs: 100 },
  sfx_charge: { kind: 'synth', wave: 'triangle', fromHz: 700, toHz: 1400, durationMs: 70, gain: 0.2 },
  sfx_shield: { kind: 'arp', wave: 'sine', notes: [523, 784], stepMs: 80, gain: 0.25 },
  sfx_relic: { kind: 'arp', wave: 'triangle', notes: [784, 1047, 1319, 1568], stepMs: 90, gain: 0.3, throttleMs: 300 },
  sfx_buy: { kind: 'arp', wave: 'square', notes: [988, 1319], stepMs: 60, gain: 0.25 },
  sfx_map_step: { kind: 'synth', wave: 'triangle', fromHz: 330, toHz: 440, durationMs: 60, gain: 0.2 },
  sfx_disable: { kind: 'synth', wave: 'sawtooth', fromHz: 400, toHz: 100, durationMs: 200, gain: 0.3 },
  sfx_achievement: { kind: 'arp', wave: 'square', notes: [659, 880, 1175, 1760], stepMs: 100, gain: 0.3 },
  sfx_levelup: { kind: 'arp', wave: 'triangle', notes: [523, 659, 784, 1047, 1319], stepMs: 90, gain: 0.35 },
  // Thermal shock: bright glassy crack + ping (layered on top of the base hit sound)
  sfx_thermal: { kind: 'arp', wave: 'triangle', notes: [1568, 2093, 1760], stepMs: 38, gain: 0.26, throttleMs: 180 },
  // Lighthouse beam steering: soft low hum, throttled so continuous dragging doesn't machine-gun
  sfx_beam_turn: { kind: 'synth', wave: 'sine', fromHz: 150, toHz: 190, durationMs: 110, gain: 0.1, throttleMs: 150 },
  // Bullet-time enter/exit whooshes
  sfx_slowmo_in: { kind: 'synth', wave: 'sine', fromHz: 900, toHz: 220, durationMs: 260, gain: 0.2, throttleMs: 200 },
  sfx_slowmo_out: { kind: 'synth', wave: 'sine', fromHz: 220, toHz: 900, durationMs: 200, gain: 0.16, throttleMs: 200 },
  // Right-click recast: quick descending-then-up flick
  sfx_recast: { kind: 'arp', wave: 'triangle', notes: [523, 392, 659], stepMs: 48, gain: 0.22 },
  // Boss arrival: low ominous drone steps
  sfx_boss_warn: { kind: 'arp', wave: 'sawtooth', notes: [110, 98, 82], stepMs: 190, gain: 0.34 },
};

export const BGM_RECIPES: Readonly<Record<BgmKey, MusicRecipe>> = {
  // 24-bar A-B-C-A' coastal lighthouse nocturne (A minor, ~65s seamless loop)
  bgm_menu: {
    bpm: 88,
    leadWave: 'triangle',
    lead: [
      'A3 C4 E4 - G4 E4 C4 - A3 B3 C4 E4 D4 - B3 -',
      'A3 C4 E4 A4 G4 E4 D4 - E4 G4 A4 G4 E4 - - -',
      'F4 E4 D4 C4 D4 C4 B3 A3 C4 E4 G4 E4 D4 - - -',
      'F4 A4 G4 E4 D4 F4 E4 C4 B3 C4 D4 B3 A3 - - -',
      'E4 - G4 - A4 - - E4 D4 - F4 - E4 - - -',
      'C4 - E4 - D4 - B3 - A3 - C4 E4 A4 - - -',
      'A3 C4 E4 - G4 E4 C4 - F4 E4 D4 C4 B3 - - -',
      'E4 G4 A4 B4 A4 G4 E4 D4 C4 B3 A3 G3 A3 - - -',
    ].join(' '),
    bassWave: 'sine',
    bass: [
      'A2 - - - E2 - - - F2 - - - G2 - - -',
      'A2 - - - C3 - - - G2 - - - E2 - - -',
      'F2 - - - D2 - - - C2 - - - G2 - - -',
      'F2 - - - G2 - - - E2 - - - A2 - - -',
      'C3 - - - A2 - - - D2 - - - E2 - - -',
      'F2 - - - G2 - - - A2 - - - A2 - - -',
      'A2 - - - C3 - - - F2 - - - G2 - - -',
      'E2 - - - G2 - - - A2 - - - - - - -',
    ].join(' '),
    padWave: 'sine',
    pad: 'A3 - - - - - - - F3 - - - - - - - C4 - - - - - - - G3 - - - - - - -',
  },

  // 24-bar nautical chart drift (E minor, ~70s seamless loop)
  bgm_map: {
    bpm: 82,
    leadWave: 'triangle',
    lead: [
      'E4 G4 B4 - A4 G4 E4 - D4 F#4 A4 G4 F#4 - - -',
      'E4 G4 B4 D5 B4 A4 G4 - E4 F#4 G4 E4 D4 - - -',
      'C4 E4 G4 B4 A4 G4 F#4 E4 D4 F#4 A4 F#4 E4 - - -',
      'G4 A4 B4 D5 C5 B4 A4 G4 F#4 G4 A4 F#4 E4 - - -',
      'B3 - E4 - G4 - - - A3 - D4 - F#4 - - -',
      'C4 - E4 - B4 - A4 - G4 - F#4 - E4 - - -',
      'E4 G4 B4 - D5 B4 G4 - C5 B4 A4 G4 F#4 - - -',
      'G4 F#4 E4 D4 E4 G4 B4 A4 G4 F#4 E4 D4 E4 - - -',
    ].join(' '),
    bassWave: 'sine',
    bass: [
      'E2 - - - B1 - - - D2 - - - A1 - - -',
      'E2 - - - G2 - - - C2 - - - D2 - - -',
      'C2 - - - A1 - - - D2 - - - E2 - - -',
      'G2 - - - C2 - - - D2 - - - E2 - - -',
      'E2 - - - - - - - D2 - - - - - - -',
      'C2 - - - D2 - - - E2 - - - - - - -',
      'E2 - - - G2 - - - C2 - - - D2 - - -',
      'B1 - - - D2 - - - E2 - - - - - - -',
    ].join(' '),
    padWave: 'triangle',
    pad: 'E3 - - - - - - - C3 - - - - - - - D3 - - - - - - - B2 - - - - - - -',
  },

  // 24-bar Act 1 Misty Harbor defense (E minor, 124 BPM, ~46s)
  bgm_act1: {
    bpm: 124,
    leadWave: 'triangle',
    lead: [
      'E4 G4 B4 E5 D5 B4 G4 B4 C5 A4 F#4 A4 B4 G4 E4 -',
      'E4 G4 B4 E5 F#5 D5 B4 G4 A4 B4 C5 A4 B4 - - -',
      'G4 B4 D5 G5 F#5 D5 B4 D5 E5 C5 A4 C5 D5 B4 G4 -',
      'C5 B4 A4 G4 F#4 G4 A4 B4 G4 F#4 E4 D4 E4 - - -',
      'B4 - G4 - E4 - - G4 A4 - F#4 - D4 - - -',
      'C5 - A4 - F#4 - - A4 B4 - G4 - E4 - - -',
      'E4 G4 B4 E5 D5 B4 G4 B4 C5 B4 A4 G4 F#4 A4 B4 -',
      'E5 D5 B4 G4 A4 G4 F#4 D4 E4 G4 B4 D5 E5 - - -',
    ].join(' '),
    bassWave: 'triangle',
    bass: [
      'E2 E2 B1 E2 E2 E2 G2 E2 C2 C2 D2 D2 E2 E2 B1 D2',
      'E2 E2 B1 E2 G2 G2 D2 D2 A1 A1 C2 C2 B1 B1 E2 -',
      'G2 G2 D2 G2 B1 B1 G2 B1 C2 C2 A1 C2 G2 G2 D2 B1',
      'C2 C2 A1 A1 D2 D2 B1 B1 E2 E2 D2 D2 E2 - - -',
      'E2 - G2 - E2 - B1 - D2 - F#2 - D2 - A1 -',
      'C2 - E2 - A1 - D2 - E2 - B1 - E2 - - -',
      'E2 E2 B1 E2 G2 G2 D2 D2 C2 C2 A1 A1 D2 D2 B1 D2',
      'E2 E2 G2 G2 A1 A1 D2 D2 E2 B1 G2 D2 E2 - - -',
    ].join(' '),
  },

  // 24-bar Act 2 Frozen Harbor (B minor, 112 BPM, ~51s)
  bgm_act2: {
    bpm: 112,
    leadWave: 'triangle',
    lead: [
      'B3 D4 F#4 B4 A4 F#4 D4 F#4 G4 E4 C#4 E4 F#4 D4 B3 -',
      'B3 D4 F#4 B4 C#5 A4 F#4 D4 E4 F#4 G4 E4 F#4 - - -',
      'D4 F#4 A4 D5 C#5 A4 F#4 A4 B4 G4 E4 G4 A4 F#4 D4 -',
      'G4 F#4 E4 D4 C#4 D4 E4 F#4 D4 C#4 B3 A3 B3 - - -',
      'F#4 - D4 - B3 - - D4 E4 - C#4 - A3 - - -',
      'G4 - E4 - C#4 - - E4 F#4 - D4 - B3 - - -',
      'B3 D4 F#4 B4 A4 F#4 D4 F#4 G4 F#4 E4 D4 C#4 E4 F#4 -',
      'B4 A4 F#4 D4 E4 D4 C#4 A3 B3 D4 F#4 A4 B4 - - -',
    ].join(' '),
    bassWave: 'sine',
    bass: [
      'B1 - B1 F#2 D2 - B1 - G1 - A1 - B1 - F#1 -',
      'B1 - D2 - F#2 - A1 - E2 - G1 - F#1 - - -',
      'D2 - A1 - F#2 - D2 - G1 - E2 - D2 - A1 -',
      'G1 - E2 - A1 - F#1 - B1 - A1 - B1 - - -',
      'B1 - - - D2 - - - A1 - - - E2 - - -',
      'G1 - - - A1 - - - B1 - - - F#1 - - -',
      'B1 - B1 F#2 D2 - A1 - G1 - E2 - F#1 - A1 -',
      'B1 - D2 - E2 - A1 - B1 - F#1 - B1 - - -',
    ].join(' '),
    padWave: 'sine',
    pad: 'B3 - - - - - - - G3 - - - - - - - A3 - - - - - - - F#3 - - - - - - -',
  },

  // 24-bar Act 3 Dark Forest (D minor, 104 BPM, ~55s)
  bgm_act3: {
    bpm: 104,
    leadWave: 'triangle',
    lead: [
      'D4 F4 A4 D5 C5 A4 F4 A4 Bb4 G4 E4 G4 A4 F4 D4 -',
      'D4 F4 A4 D5 E5 C5 A4 F4 G4 A4 Bb4 G4 A4 - - -',
      'F4 A4 C5 F5 E5 C5 A4 C5 D5 Bb4 G4 Bb4 C5 A4 F4 -',
      'Bb4 A4 G4 F4 E4 F4 G4 A4 F4 E4 D4 C4 D4 - - -',
      'A4 - F4 - D4 - - F4 G4 - E4 - C4 - - -',
      'Bb4 - G4 - E4 - - G4 A4 - F4 - D4 - - -',
      'D4 F4 A4 D5 C5 A4 F4 A4 Bb4 A4 G4 F4 E4 G4 A4 -',
      'D5 C5 A4 F4 G4 F4 E4 C4 D4 F4 A4 C5 D5 - - -',
    ].join(' '),
    bassWave: 'triangle',
    bass: [
      'D2 - D2 A1 F2 - D2 - Bb1 - C2 - D2 - A1 -',
      'D2 - F2 - A2 - C2 - G2 - Bb1 - A1 - - -',
      'F2 - C2 - A2 - F2 - Bb1 - G2 - F2 - C2 -',
      'Bb1 - G2 - C2 - A1 - D2 - C2 - D2 - - -',
      'D2 - - - F2 - - - C2 - - - G2 - - -',
      'Bb1 - - - C2 - - - D2 - - - A1 - - -',
      'D2 - D2 A1 F2 - C2 - Bb1 - G2 - A1 - C2 -',
      'D2 - F2 - G2 - C2 - D2 - A1 - D2 - - -',
    ].join(' '),
  },

  // 24-bar Act 4 Ember Heart (C minor, 136 BPM, ~42s)
  bgm_act4: {
    bpm: 136,
    leadWave: 'sawtooth',
    lead: [
      'C4 D#4 G4 C5 B4 G4 D#4 G4 G#4 F4 D4 F4 G4 D#4 C4 -',
      'C4 D#4 G4 C5 D5 B4 G4 D#4 F4 G4 G#4 F4 G4 - - -',
      'D#4 G4 Bb4 D#5 D5 Bb4 G4 Bb4 C5 G#4 F4 G#4 Bb4 G4 D#4 -',
      'G#4 G4 F4 D#4 D4 D#4 F4 G4 D#4 D4 C4 B3 C4 - - -',
      'G4 - D#4 - C4 - - D#4 F4 - D4 - B3 - - -',
      'G#4 - F4 - D4 - - F4 G4 - D#4 - C4 - - -',
      'C4 D#4 G4 C5 B4 G4 D#4 G4 G#4 G4 F4 D#4 D4 F4 G4 -',
      'C5 B4 G4 D#4 F4 D#4 D4 B3 C4 D#4 G4 B4 C5 - - -',
    ].join(' '),
    bassWave: 'triangle',
    bass: [
      'C2 C2 G1 C2 C2 D#2 G1 C2 G#1 G#1 Bb1 Bb1 C2 C2 G1 Bb1',
      'C2 C2 D#2 D#2 G2 G2 B1 B1 F1 F1 G#1 G#1 G1 G1 C2 -',
      'D#2 D#2 Bb1 D#2 G2 G2 Bb1 Bb1 G#1 G#1 F1 G#1 D#2 D#2 Bb1 G1',
      'G#1 G#1 F1 F1 G1 G1 B1 B1 C2 C2 G1 G1 C2 - - -',
      'C2 - D#2 - C2 - G1 - F1 - G#1 - G1 - B1 -',
      'G#1 - F1 - G1 - B1 - C2 - G1 - C2 - - -',
      'C2 C2 G1 C2 D#2 D#2 Bb1 Bb1 G#1 G#1 F1 F1 G1 G1 B1 G1',
      'C2 C2 D#2 D#2 F1 F1 G1 G1 C2 G1 D#2 B1 C2 - - -',
    ].join(' '),
  },

  // 24-bar Boss encounter (E Phrygian, 146 BPM, ~39s)
  bgm_boss: {
    bpm: 146,
    leadWave: 'sawtooth',
    lead: [
      'E4 F4 E4 D#4 E4 B3 C4 D4 E4 F4 G4 F4 E4 D4 C4 B3',
      'E4 G4 B4 E5 D5 C5 B4 A4 G4 F4 E4 D4 E4 - - -',
      'F4 A4 C5 F5 E5 D5 C5 A4 G4 B4 D5 G5 F5 D5 B4 G4',
      'E5 D5 C5 B4 A4 G4 F4 E4 D4 F4 E4 D4 E4 - - -',
      'B4 - E5 - D5 - C5 - B4 - G4 - A4 - F4 -',
      'E4 - F4 - G4 - A4 - B4 - C5 - D5 - B4 -',
      'E4 F4 E4 D#4 E4 B3 C4 D4 E4 G4 B4 E5 D5 C5 B4 A4',
      'G4 F4 E4 D4 C4 B3 A3 G3 A3 B3 C4 D4 E4 - - -',
    ].join(' '),
    bassWave: 'triangle',
    bass: [
      'E2 E2 E2 E2 F2 F2 D#2 D#2 E2 E2 G2 G2 F2 F2 D2 D2',
      'E2 E2 B1 B1 C2 C2 D2 D2 G1 G1 B1 B1 E2 E2 - -',
      'F2 F2 C2 C2 F2 F2 A1 A1 G2 G2 D2 D2 G2 G2 B1 B1',
      'C2 C2 B1 B1 A1 A1 F1 F1 D2 D2 B1 B1 E2 - - -',
      'E2 - G2 - F2 - D2 - E2 - B1 - F2 - D2 -',
      'C2 - D2 - E2 - F2 - G2 - A2 - B2 - G2 -',
      'E2 E2 F2 F2 E2 E2 D2 D2 C2 C2 A1 A1 B1 B1 D2 D2',
      'E2 E2 F2 F2 G2 G2 D2 D2 E2 B1 G1 B1 E2 - - -',
    ].join(' '),
  },

  // 32-bar Act 4 Final Boss / Extinguisher (C minor -> triumphant C, 152 BPM, ~50s)
  bgm_final: {
    bpm: 152,
    leadWave: 'sawtooth',
    lead: [
      'C5 B4 C5 G4 G#4 G4 F4 D#4 D4 D#4 F4 G4 G#4 G4 F4 D4',
      'C5 B4 C5 D#5 D5 C5 B4 G4 G#4 Bb4 C5 D5 B4 G4 D4 -',
      'D#5 D5 C5 Bb4 G#4 Bb4 C5 D#5 F5 D#5 D5 C5 B4 C5 D5 G4',
      'G#4 G4 F4 D#4 D4 F4 G4 B4 C5 B4 C5 D5 C5 - - -',
      'G4 - C5 - B4 - G4 - G#4 - F4 - D4 - G4 -',
      'D#4 - G4 - F4 - D4 - C4 - D4 - G4 - B4 -',
      'C5 D5 D#5 F5 G5 F5 D#5 D5 C5 Bb4 G#4 G4 F4 G4 G#4 Bb4',
      'C5 B4 C5 D#5 F5 D#5 D5 B4 C5 E5 G5 C6 G5 E5 C5 -',
    ].join(' '),
    bassWave: 'triangle',
    bass: [
      'C2 C2 G1 G1 G#1 G#1 G1 G1 F1 F1 D2 D2 G1 G1 B1 G1',
      'C2 C2 D#2 D#2 G2 G2 D2 D2 G#1 G#1 Bb1 Bb1 G1 G1 B1 G1',
      'D#2 D#2 Bb1 Bb1 G#1 G#1 C2 C2 F1 F1 G#1 G#1 G1 G1 B1 G1',
      'G#1 G#1 F1 F1 G1 G1 B1 B1 C2 C2 G1 G1 C2 - - -',
      'C2 - G1 - C2 - D#2 - G#1 - F1 - G1 - B1 -',
      'D#2 - Bb1 - F1 - G1 - C2 - D2 - G1 - B1 -',
      'C2 C2 D#2 D#2 G2 G2 Bb1 Bb1 G#1 G#1 F1 F1 D2 D2 G1 G1',
      'C2 C2 D#2 D#2 F1 F1 G1 G1 C2 E2 G2 C3 G2 E2 C2 -',
    ].join(' '),
  },
};

const NOTE_SEMITONES: Readonly<Record<string, number>> = {
  C: 0,
  'C#': 1,
  D: 2,
  'D#': 3,
  E: 4,
  F: 5,
  'F#': 6,
  G: 7,
  'G#': 8,
  A: 9,
  'A#': 10,
  B: 11,
};

export function noteToHz(token: string): number | null {
  if (token === '-' || token.trim() === '') return null;
  const m = /^([A-G]#?)(\d)$/.exec(token.trim());
  if (!m) return null;
  const semi = NOTE_SEMITONES[m[1]!];
  const octave = Number(m[2]);
  if (semi === undefined) return null;
  const midi = (octave + 1) * 12 + semi;
  return 440 * Math.pow(2, (midi - 69) / 12);
}
