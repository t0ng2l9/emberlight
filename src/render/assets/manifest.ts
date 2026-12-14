import type { GameConfig } from '../../core/config/loadConfig';

export interface SpriteManifestEntry {
  key: string;
  path: string;
  frameWidth: number;
  frameHeight: number;
  frames: number;
  anchor: [number, number];
  category:
    | 'tileset'
    | 'core'
    | 'tower'
    | 'structure'
    | 'enemy'
    | 'card'
    | 'relic'
    | 'consumable'
    | 'portrait'
    | 'node'
    | 'achievement'
    | 'ui'
    | 'fx'
    | 'illustration';
}

export interface AudioManifestEntry {
  key: string;
  path: string;
  kind: 'sfx' | 'bgm';
}

export interface AssetManifest {
  sprites: SpriteManifestEntry[];
  audio: AudioManifestEntry[];
}

export const SFX_KEYS = [
  'sfx_click',
  'sfx_error',
  'sfx_card_play',
  'sfx_draw',
  'sfx_build',
  'sfx_hit',
  'sfx_crit',
  'sfx_explosion',
  'sfx_frost',
  'sfx_zap',
  'sfx_enemy_die',
  'sfx_core_hit',
  'sfx_gold',
  'sfx_wave_start',
  'sfx_wave_clear',
  'sfx_upgrade',
  'sfx_reward',
  'sfx_victory',
  'sfx_defeat',
  'sfx_trap',
  'sfx_barricade_hit',
  'sfx_barricade_break',
  'sfx_hex',
  'sfx_charge',
  'sfx_shield',
  'sfx_relic',
  'sfx_buy',
  'sfx_map_step',
  'sfx_disable',
  'sfx_achievement',
  'sfx_levelup',
  'sfx_thermal',
  'sfx_beam_turn',
  'sfx_slowmo_in',
  'sfx_slowmo_out',
  'sfx_recast',
  'sfx_boss_warn',
] as const;

export type SfxKey = (typeof SFX_KEYS)[number];

export const BGM_KEYS = [
  'bgm_menu',
  'bgm_map',
  'bgm_act1',
  'bgm_act2',
  'bgm_act3',
  'bgm_act4',
  'bgm_boss',
  'bgm_final',
] as const;

export type BgmKey = (typeof BGM_KEYS)[number];

export function buildAssetManifest(config: GameConfig): AssetManifest {
  const sprites: SpriteManifestEntry[] = [
    {
      key: 'tileset_base',
      path: 'assets/sprites/tileset_base.png',
      frameWidth: 24,
      frameHeight: 24,
      frames: 8,
      anchor: [0, 0],
      category: 'tileset',
    },
    {
      key: 'core',
      path: 'assets/sprites/core.png',
      frameWidth: 24,
      frameHeight: 48,
      frames: 2,
      anchor: [0.5, 1],
      category: 'core',
    },
  ];

  for (const tower of config.towers.values()) {
    sprites.push({
      key: tower.spriteKey,
      path: `assets/sprites/${tower.spriteKey}.png`,
      frameWidth: 24,
      frameHeight: 24,
      frames: 3,
      anchor: [0.5, 0.5],
      category: 'tower',
    });
  }

  for (const structure of config.structures.values()) {
    sprites.push({
      key: structure.spriteKey,
      path: `assets/sprites/${structure.spriteKey}.png`,
      frameWidth: 24,
      frameHeight: 24,
      frames: 2,
      anchor: [0.5, 0.5],
      category: 'structure',
    });
  }

  for (const enemy of config.enemies.values()) {
    const dim = enemy.role === 'boss' || enemy.size >= 32 ? 40 : 20;
    sprites.push({
      key: enemy.spriteKey,
      path: `assets/sprites/${enemy.spriteKey}.png`,
      frameWidth: dim,
      frameHeight: dim,
      frames: 4,
      anchor: [0.5, 0.5],
      category: 'enemy',
    });
  }

  sprites.push(
    {
      key: 'card_frame',
      path: 'assets/sprites/card_frame.png',
      frameWidth: 88,
      frameHeight: 120,
      frames: 6,
      anchor: [0, 0],
      category: 'card',
    },
    {
      key: 'card_icons',
      path: 'assets/sprites/card_icons.png',
      frameWidth: 24,
      frameHeight: 24,
      frames: config.cards.size,
      anchor: [0.5, 0.5],
      category: 'card',
    },
    {
      key: 'relic_icons',
      path: 'assets/sprites/relic_icons.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: config.relics.size,
      anchor: [0.5, 0.5],
      category: 'relic',
    },
    {
      key: 'consumable_icons',
      path: 'assets/sprites/consumable_icons.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: config.consumables.size,
      anchor: [0.5, 0.5],
      category: 'consumable',
    },
    {
      key: 'keeper_portraits',
      path: 'assets/sprites/keeper_portraits.png',
      frameWidth: 48,
      frameHeight: 48,
      frames: config.keepers.size,
      anchor: [0.5, 0.5],
      category: 'portrait',
    },
    {
      key: 'node_icons',
      path: 'assets/sprites/node_icons.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: 8,
      anchor: [0.5, 0.5],
      category: 'node',
    },
    {
      key: 'achievement_icons',
      path: 'assets/sprites/achievement_icons.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: config.achievements.length,
      anchor: [0.5, 0.5],
      category: 'achievement',
    },
    {
      key: 'ui_icons',
      path: 'assets/sprites/ui_icons.png',
      frameWidth: 8,
      frameHeight: 8,
      frames: 14,
      anchor: [0.5, 0.5],
      category: 'ui',
    },
    {
      key: 'status_icons',
      path: 'assets/sprites/status_icons.png',
      frameWidth: 10,
      frameHeight: 10,
      frames: 6,
      anchor: [0.5, 0.5],
      category: 'ui',
    },
    {
      key: 'ui_panel',
      path: 'assets/sprites/ui_panel.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: 1,
      anchor: [0, 0],
      category: 'ui',
    },
    {
      key: 'ui_button',
      path: 'assets/sprites/ui_button.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: 3,
      anchor: [0, 0],
      category: 'ui',
    },
    {
      key: 'fx_dot',
      path: 'assets/sprites/fx_dot.png',
      frameWidth: 2,
      frameHeight: 2,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    {
      key: 'fx_ring',
      path: 'assets/sprites/fx_ring.png',
      frameWidth: 32,
      frameHeight: 32,
      frames: 4,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    {
      key: 'fx_burst',
      path: 'assets/sprites/fx_burst.png',
      frameWidth: 32,
      frameHeight: 32,
      frames: 5,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    {
      key: 'fx_arrow',
      path: 'assets/sprites/fx_arrow.png',
      frameWidth: 8,
      frameHeight: 8,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    {
      key: 'fx_ball',
      path: 'assets/sprites/fx_ball.png',
      frameWidth: 8,
      frameHeight: 8,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    {
      key: 'fx_bolt',
      path: 'assets/sprites/fx_bolt.png',
      frameWidth: 8,
      frameHeight: 8,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    {
      key: 'fx_rune',
      path: 'assets/sprites/fx_rune.png',
      frameWidth: 16,
      frameHeight: 16,
      frames: 4,
      anchor: [0.5, 0.5],
      category: 'fx',
    },
    // Flagship high-craft pixel-art illustrations
    {
      key: 'menu_keyart',
      path: 'assets/sprites/menu_keyart.png',
      frameWidth: 960,
      frameHeight: 540,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
    {
      key: 'scene_campfire',
      path: 'assets/sprites/scene_campfire.png',
      frameWidth: 960,
      frameHeight: 540,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
    {
      key: 'keeper_hd_lamplighter',
      path: 'assets/sprites/keeper_hd_lamplighter.png',
      frameWidth: 256,
      frameHeight: 256,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'illustration',
    },
    {
      key: 'keeper_hd_stormcaller',
      path: 'assets/sprites/keeper_hd_stormcaller.png',
      frameWidth: 256,
      frameHeight: 256,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'illustration',
    },
    {
      key: 'keeper_hd_mistweaver',
      path: 'assets/sprites/keeper_hd_mistweaver.png',
      frameWidth: 256,
      frameHeight: 256,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'illustration',
    },
    {
      key: 'keeper_hd_ironwarden',
      path: 'assets/sprites/keeper_hd_ironwarden.png',
      frameWidth: 256,
      frameHeight: 256,
      frames: 1,
      anchor: [0.5, 0.5],
      category: 'illustration',
    },
    {
      key: 'event_art_shipwreck',
      path: 'assets/sprites/event_art_shipwreck.png',
      frameWidth: 840,
      frameHeight: 168,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
    {
      key: 'event_art_frozen',
      path: 'assets/sprites/event_art_frozen.png',
      frameWidth: 840,
      frameHeight: 168,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
    {
      key: 'event_art_forest',
      path: 'assets/sprites/event_art_forest.png',
      frameWidth: 840,
      frameHeight: 168,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
    {
      key: 'event_art_forge',
      path: 'assets/sprites/event_art_forge.png',
      frameWidth: 840,
      frameHeight: 168,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
    {
      key: 'event_art_monolith',
      path: 'assets/sprites/event_art_monolith.png',
      frameWidth: 840,
      frameHeight: 168,
      frames: 1,
      anchor: [0, 0],
      category: 'illustration',
    },
  );

  const audio: AudioManifestEntry[] = [
    ...SFX_KEYS.map((key) => ({
      key,
      path: `assets/audio/${key}.ogg`,
      kind: 'sfx' as const,
    })),
    ...BGM_KEYS.map((key) => ({
      key,
      path: `assets/audio/${key}.ogg`,
      kind: 'bgm' as const,
    })),
  ];

  return { sprites, audio };
}
