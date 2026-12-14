import Phaser from 'phaser';
import type { GameConfig } from '../../core/config/loadConfig';
import { type AssetManifest, buildAssetManifest } from './manifest';
import {
  generateActTilesets,
  generateMissingPlaceholders,
  registerSpriteAnimations,
} from './placeholderFactory';

export interface LoadedAssetsSummary {
  manifest: AssetManifest;
  externalSpritesLoaded: string[];
  externalAudioLoaded: string[];
}

export const ASSET_CACHE_BUST = 'v4.0.3';

function bustUrl(path: string): string {
  return path.includes('?') ? `${path}&v=${ASSET_CACHE_BUST}` : `${path}?v=${ASSET_CACHE_BUST}`;
}

export async function fetchAvailableAssets(timeoutMs = 3500): Promise<Set<string>> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller !== null && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : null;
  try {
    const res = await fetch(
      bustUrl('assets/available.json'),
      controller ? { signal: controller.signal } : undefined,
    );
    if (!res.ok) return new Set();
    const list = (await res.json()) as unknown;
    if (!Array.isArray(list)) return new Set();
    return new Set(list.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export function supportsOggVorbis(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const audio = document.createElement('audio');
    if (!audio || typeof audio.canPlayType !== 'function') return false;
    return audio.canPlayType('audio/ogg; codecs="vorbis"') !== '' || audio.canPlayType('audio/ogg') !== '';
  } catch {
    return false;
  }
}

function isDeferredIllustration(key: string): boolean {
  return key === 'scene_campfire' || key.startsWith('event_art_');
}

export function queueAvailableExternalAssets(
  scene: Phaser.Scene,
  manifest: AssetManifest,
  available: ReadonlySet<string>,
  opts?: {
    deferNonMenuBgm?: boolean;
    deferSecondaryIllustrations?: boolean;
    skipAudio?: boolean;
  },
): { externalSprites: string[]; externalAudio: string[] } {
  const externalSprites: string[] = [];
  const externalAudio: string[] = [];
  const deferNonMenuBgm = opts?.deferNonMenuBgm ?? false;
  const deferSecondary = opts?.deferSecondaryIllustrations ?? false;
  const skipAudio = opts?.skipAudio ?? !supportsOggVorbis();

  for (const s of manifest.sprites) {
    if (!available.has(s.path)) continue;
    if (s.category === 'illustration') {
      if (deferSecondary && isDeferredIllustration(s.key)) {
        continue;
      }
      scene.load.image(s.key, bustUrl(s.path));
      externalSprites.push(s.key);
    } else {
      scene.load.spritesheet(s.key, bustUrl(s.path), {
        frameWidth: s.frameWidth,
        frameHeight: s.frameHeight,
      });
      externalSprites.push(s.key);
    }
  }

  if (!skipAudio) {
    for (const a of manifest.audio) {
      if (deferNonMenuBgm && a.key.startsWith('bgm_') && a.key !== 'bgm_menu') {
        continue;
      }
      if (available.has(a.path)) {
        scene.load.audio(a.key, bustUrl(a.path));
        externalAudio.push(a.key);
      }
    }
  }

  return { externalSprites, externalAudio };
}

export function queueDeferredBgmAssets(
  scene: Phaser.Scene,
  manifest: AssetManifest,
  available: ReadonlySet<string>,
  opts?: { skipAudio?: boolean },
): number {
  let queued = 0;
  const skipAudio = opts?.skipAudio ?? !supportsOggVorbis();
  for (const s of manifest.sprites) {
    if (
      s.category === 'illustration' &&
      isDeferredIllustration(s.key) &&
      available.has(s.path) &&
      !scene.textures.exists(s.key)
    ) {
      scene.load.image(s.key, bustUrl(s.path));
      queued++;
    }
  }
  if (!skipAudio) {
    for (const a of manifest.audio) {
      if (a.key.startsWith('bgm_') && a.key !== 'bgm_menu' && available.has(a.path)) {
        if (!scene.cache.audio.exists(a.key)) {
          scene.load.audio(a.key, bustUrl(a.path));
          queued++;
        }
      }
    }
  }
  return queued;
}

export const queueDeferredAssets = queueDeferredBgmAssets;

export function finalizeAssets(
  scene: Phaser.Scene,
  config: GameConfig,
  manifest?: AssetManifest,
): AssetManifest {
  const m = manifest ?? buildAssetManifest(config);
  generateMissingPlaceholders(scene, config, m.sprites);
  generateActTilesets(scene, config);
  registerSpriteAnimations(scene, config);
  return m;
}
