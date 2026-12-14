/**
 * Atmospheric Dark-Fantasy Theme Palette (Chapter 1 Specification)
 * Low-saturation moody foundations + Copper/Brass UI + Scarcely-used Ember highlights.
 * Preserves Sweetie-16 exports in palette.ts for core schema/test compatibility.
 */

export const THEME_HEX = {
  // Background & UI base (4 shades)
  bgDeepest: '#0e1016',
  bgDark: '#171a22',
  bgMid: '#232733',
  bgLight: '#33384a',

  // Parchment / Nautical Map
  parchmentDark: '#1c1812',
  parchmentMid: '#2a2418',
  parchmentEdge: '#3e3324',

  // Copper / Brass Frame (4 shades)
  copperDark: '#2e2318',
  copperMid: '#5a4630',
  copperBright: '#9a7a4a',
  copperHighlight: '#d6b676',

  // Ember Light (5 shades)
  emberDarkRed: '#7a2a22',
  emberRed: '#c4452c',
  emberOrange: '#ee8a35',
  emberYellow: '#ffc45a',
  emberWhite: '#fff0c8',

  // Typography
  textPrimary: '#ebe2cf',
  textSecondary: '#8f887a',
  textMuted: '#5b564e',

  // Semantic Status (3-shade ramps)
  fireDark: '#8a2f1d',
  fireMain: '#e8662a',
  fireBright: '#ffc060',

  frostDark: '#2f5e8a',
  frostMain: '#5fb0e0',
  frostBright: '#d6f0fa',

  lightningDark: '#6a4fa8',
  lightningMain: '#b890ff',
  lightningBright: '#f0e2ff',

  hexDark: '#5a2a5e',
  hexMain: '#a24a9a',
  hexBright: '#e590d8',

  hpDark: '#6e1f2a',
  hpMain: '#c93a44',
  hpBright: '#f58a8e',

  shieldDark: '#4a5a70',
  shieldMain: '#8fa8c4',
  shieldBright: '#e4eef8',

  energyDark: '#244b66',
  energyMain: '#5fa8d3',
  energyBright: '#a9dbf5',

  // Debuffs, Spores, Ocean & Overlays
  debuffLockDark: '#4a1632',
  debuffLockDeep: '#6a1242',
  debuffLock: '#e04898',
  debuffLockMid: '#f078b8',
  debuffLockBright: '#ffb8dc',
  disabledTint: '#7c7e88',
  forbiddenPink: '#b82e6a',

  sporeDark: '#16381c',
  sporeGreen: '#38b764',
  sporeLime: '#a7f070',

  seaDeep: '#16222c',
  skyNight: '#141724',
  fogIndigo: '#1f2336',
  scrimDark: '#05070c',
  uiPositive: '#38b764',
  uiWarn: '#ff6b35',
} as const;

export const THEME_NUM = {
  bgDeepest: 0x0e1016,
  bgDark: 0x171a22,
  bgMid: 0x232733,
  bgLight: 0x33384a,

  parchmentDark: 0x1c1812,
  parchmentMid: 0x2a2418,
  parchmentEdge: 0x3e3324,

  copperDark: 0x2e2318,
  copperMid: 0x5a4630,
  copperBright: 0x9a7a4a,
  copperHighlight: 0xd6b676,

  emberDarkRed: 0x7a2a22,
  emberRed: 0xc4452c,
  emberOrange: 0xee8a35,
  emberYellow: 0xffc45a,
  emberWhite: 0xfff0c8,

  textPrimary: 0xebe2cf,
  textSecondary: 0x8f887a,
  textMuted: 0x5b564e,

  fireDark: 0x8a2f1d,
  fireMain: 0xe8662a,
  fireBright: 0xffc060,

  frostDark: 0x2f5e8a,
  frostMain: 0x5fb0e0,
  frostBright: 0xd6f0fa,

  lightningDark: 0x6a4fa8,
  lightningMain: 0xb890ff,
  lightningBright: 0xf0e2ff,

  hexDark: 0x5a2a5e,
  hexMain: 0xa24a9a,
  hexBright: 0xe590d8,

  hpDark: 0x6e1f2a,
  hpMain: 0xc93a44,
  hpBright: 0xf58a8e,

  shieldDark: 0x4a5a70,
  shieldMain: 0x8fa8c4,
  shieldBright: 0xe4eef8,

  energyDark: 0x244b66,
  energyMain: 0x5fa8d3,
  energyBright: 0xa9dbf5,

  debuffLockDark: 0x4a1632,
  debuffLockDeep: 0x6a1242,
  debuffLock: 0xe04898,
  debuffLockMid: 0xf078b8,
  debuffLockBright: 0xffb8dc,
  disabledTint: 0x7c7e88,
  forbiddenPink: 0xb82e6a,

  sporeDark: 0x16381c,
  sporeGreen: 0x38b764,
  sporeLime: 0xa7f070,

  seaDeep: 0x16222c,
  skyNight: 0x141724,
  fogIndigo: 0x1f2336,
  scrimDark: 0x05070c,
  uiPositive: 0x38b764,
  uiWarn: 0xff6b35,
} as const;

export interface ActTheme {
  act: number;
  name: string;
  ground: readonly [string, string, string, string];
  path: readonly [string, string, string];
  envWater: string;
  envMist: string;
  envAccent: string;
  darknessAlpha: number;
  darknessTint: number;
  mistAlpha: number;
  isAsh: boolean;
}

export const ACT_THEMES: Readonly<Record<number, ActTheme>> = {
  1: {
    act: 1,
    name: '雾岸',
    ground: ['#232d2d', '#2c3837', '#364442', '#42524e'],
    path: ['#5a5346', '#6f6755', '#8a7f69'],
    envWater: '#16222c',
    envMist: '#9fb2b8',
    envAccent: '#d6f0fa',
    darknessAlpha: 0.44,
    darknessTint: 0x0e1820,
    mistAlpha: 0.14,
    isAsh: false,
  },
  2: {
    act: 2,
    name: '霜峡',
    ground: ['#2a3340', '#343f4e', '#404d5e', '#4f5e72'],
    path: ['#5d7488', '#7790a6', '#9cb5c8'],
    envWater: '#121a26',
    envMist: '#b8d0e0',
    envAccent: '#d3e6f0',
    darknessAlpha: 0.49,
    darknessTint: 0x0c1424,
    mistAlpha: 0.15,
    isAsh: false,
  },
  3: {
    act: 3,
    name: '腐沼',
    ground: ['#1f2a1d', '#283524', '#33432d', '#415239'],
    path: ['#4d3f33', '#605042', '#78654f'],
    envWater: '#17281e',
    envMist: '#869e7a',
    envAccent: '#a8d46a',
    darknessAlpha: 0.54,
    darknessTint: 0x0e1812,
    mistAlpha: 0.16,
    isAsh: false,
  },
  4: {
    act: 4,
    name: '灰烬',
    ground: ['#241c1e', '#2f2527', '#3c3033', '#4b3d40'],
    path: ['#553a2c', '#6e4a38', '#8b5d44'],
    envWater: '#1e1012',
    envMist: '#6d5f60',
    envAccent: '#e0622e',
    darknessAlpha: 0.59,
    darknessTint: 0x1a0e10,
    mistAlpha: 0.15,
    isAsh: true,
  },
};

export function getActTheme(act: number): ActTheme {
  return ACT_THEMES[act] ?? ACT_THEMES[1]!;
}
