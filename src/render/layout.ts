// Base logical world resolution (CR-02): exact integer scaling on 720p (2x), 1080p (3x), 1440p (4x), 4K (6x), Deck (2x)
export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

// Unified UI logical space (1.5x of 640x360 world; exact 2x on 1080p)
export const UI_WIDTH = 960;
export const UI_HEIGHT = 540;

// Battle map area in 640x360 world: x[4, 484), y[4, 292) -> 480x288 (75% screen width!)
export const MAP_X = 4;
export const MAP_Y = 4;
export const TILE = 24;
export const MAP_COLS = 20;
export const MAP_ROWS = 12;
export const MAP_W = MAP_COLS * TILE;
export const MAP_H = MAP_ROWS * TILE;

// UI-space Battle HUD & Fan-out Hand coordinates (960x540, aligned 1.5:1 with 640x360 world)
// Map maps to x[6, 726), y[6, 438) in UI space
export const UI_PANEL_X = 732;
export const UI_PANEL_Y = 6;
export const UI_PANEL_W = 222;
export const UI_PANEL_H = 432;

export const UI_HUD_RESOURCE_Y = 6;
export const UI_HUD_RESOURCE_H = 104;
export const UI_HUD_INFO_Y = 114;
export const UI_HUD_INFO_H = 212;
export const UI_HUD_CONSUMABLE_Y = 330;
export const UI_HUD_CONSUMABLE_H = 38;
export const UI_HUD_CONSUMABLE_SIZE = 32;
export const UI_HUD_CONSUMABLE_GAP = 8;
export const UI_HUD_CONTROLS_Y = 374;
export const UI_HUD_CONTROLS_H = 64;

// Bottom fan-out hand & pile area (y[436, 540), full resting cards fit with zero bottom clipping)
export const UI_HAND_X = 12;
export const UI_HAND_Y = 436;
export const UI_CARD_W = 96;
export const UI_CARD_H = 102;
export const UI_CARD_GAP = 8;
export const UI_CARD_STEP_COMPACT = 76;
export const UI_PILE_X = 852;

export const UI_TOPBAR_Y = 0;
export const UI_TOPBAR_H = 36;
export const UI_CONTENT_Y = 40;
export const UI_CONTENT_H = UI_HEIGHT - UI_CONTENT_Y;

// World-space legacy panel aliases (derived cleanly from 640x360 geometry)
export const PANEL_X = 488;
export const PANEL_Y = 4;
export const PANEL_W = 148;
export const PANEL_H = 288;

export const HUD_RESOURCE_Y = 4;
export const HUD_RESOURCE_H = 64;
export const HUD_INFO_Y = 72;
export const HUD_INFO_H = 144;
export const HUD_CONSUMABLE_Y = 220;
export const HUD_CONSUMABLE_H = 26;
export const HUD_CONSUMABLE_SIZE = 22;
export const HUD_CONSUMABLE_GAP = 6;
export const HUD_CONTROLS_Y = 250;
export const HUD_CONTROLS_H = 42;

export const HAND_X = 8;
export const HAND_Y = 296;
export const CARD_W = 88;
export const CARD_H = 120;
export const CARD_GAP = 4;
export const CARD_STEP_COMPACT = 64;
export const PILE_X = 568;

// Expedition scenes layout
export const TOPBAR_Y = 0;
export const TOPBAR_H = 24;
export const CONTENT_Y = 26;
export const CONTENT_H = GAME_HEIGHT - CONTENT_Y;

// Render depth layers (SPEC v3.0 §1.7)
export const DEPTH = {
  GROUND: 0,
  PATH_DECOR: 1,
  STRUCTURE: 5,
  TOWER_BASE: 10,
  GROUND_ENEMY_BASE: 20,
  FLYING_ENEMY_BASE: 60,
  PROJECTILE: 70,
  LIGHTING: 75,
  FX: 80,
  HUD: 100,
  HAND_HOVER: 120,
  OVERLAY: 200,
  DIALOG: 300,
  TOAST: 400,
} as const;

export function tileToScreen(col: number, row: number): { x: number; y: number } {
  return {
    x: MAP_X + col * TILE,
    y: MAP_Y + row * TILE,
  };
}

export function tileCenterToScreen(col: number, row: number): { x: number; y: number } {
  return {
    x: MAP_X + col * TILE + TILE / 2,
    y: MAP_Y + row * TILE + TILE / 2,
  };
}

export function worldToScreen(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.round(MAP_X + x * TILE),
    y: Math.round(MAP_Y + y * TILE),
  };
}

export function worldToUi(wx: number, wy: number): { x: number; y: number } {
  return {
    x: Math.round((wx * UI_WIDTH) / GAME_WIDTH),
    y: Math.round((wy * UI_HEIGHT) / GAME_HEIGHT),
  };
}
