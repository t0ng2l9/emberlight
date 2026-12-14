export const PALETTE_HEX = {
  black: '#1a1c2c',
  purple: '#5d275d',
  red: '#b13e53',
  orange: '#ef7d57',
  yellow: '#ffcd75',
  lime: '#a7f070',
  green: '#38b764',
  teal: '#257179',
  navy: '#29366f',
  blue: '#3b5dc9',
  sky: '#41a6f6',
  cyan: '#73eff7',
  white: '#f4f4f4',
  silver: '#94b0c2',
  slate: '#566c86',
  charcoal: '#333c57',
} as const;

export type PaletteName = keyof typeof PALETTE_HEX;

export const PALETTE_NUM: Readonly<Record<PaletteName, number>> = {
  black: 0x1a1c2c,
  purple: 0x5d275d,
  red: 0xb13e53,
  orange: 0xef7d57,
  yellow: 0xffcd75,
  lime: 0xa7f070,
  green: 0x38b764,
  teal: 0x257179,
  navy: 0x29366f,
  blue: 0x3b5dc9,
  sky: 0x41a6f6,
  cyan: 0x73eff7,
  white: 0xf4f4f4,
  silver: 0x94b0c2,
  slate: 0x566c86,
  charcoal: 0x333c57,
};

export function isPaletteName(name: string): name is PaletteName {
  return Object.prototype.hasOwnProperty.call(PALETTE_HEX, name);
}

export function paletteColor(name: string): string {
  if (!isPaletteName(name)) {
    throw new Error(`Unknown palette color: "${name}"`);
  }
  return PALETTE_HEX[name];
}

export function paletteNumber(name: string): number {
  if (!isPaletteName(name)) {
    throw new Error(`Unknown palette color: "${name}"`);
  }
  return PALETTE_NUM[name];
}
