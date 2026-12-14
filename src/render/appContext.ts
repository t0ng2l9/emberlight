import type Phaser from 'phaser';
import { type GameConfig, loadGameConfig } from '../core/config/loadConfig';
import { GameFlow } from '../core/flow/gameFlow';
import { type PlatformAdapter, WebPlatformAdapter } from '../core/platform/platformAdapter';
import { RunManager } from '../core/run/runManager';
import { SaveManager } from '../core/save/saveManager';
import { MemoryStorageAdapter, type StorageAdapter } from '../core/save/storage';
import type { BattleSim } from '../core/sim/battleSim';
import type { ProfileV2, RunSummary } from '../core/types';
import { setLocale } from '../i18n';
import { AudioManager } from './audio/audioManager';

export class BrowserStorageAdapter implements StorageAdapter {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  setItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota / privacy errors safely
    }
  }

  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

export interface ToastMessage {
  text: string;
  icon?: { key: string; frame: number };
}

export interface ActiveBattleBridge {
  getSim(): BattleSim;
  setSpeed(speed: 0.5 | 1 | 2 | 8): void;
  getTimeScale(): number;
  isPaused(): boolean;
  debugWinBattle(): void;
}

export interface AppContext {
  config: GameConfig;
  saveManager: SaveManager;
  profile: ProfileV2;
  flow: GameFlow;
  audio: AudioManager;
  platform: PlatformAdapter;
  recovered: 'none' | 'backup' | 'default';
  lastSummary: RunSummary | null;
  lastEndRewards: {
    xpGained: number;
    levelUps: number[];
    newUnlocks: string[];
    newAchievements: string[];
    masteryUps: number[];
  } | null;
  commitProfile(mutator: (p: ProfileV2) => ProfileV2): void;
  runManager(): RunManager | null;
  commitRun(action: (rm: RunManager) => void): void;
  toast(text: string, icon?: { key: string; frame: number }): void;
  onToast(listener: (msg: ToastMessage) => void): () => void;
  buttons: Map<string, () => void>;
  activeBattle: ActiveBattleBridge | null;
}

const CTX_REGISTRY_KEY = 'emberlight_app_context';

export function createAppContext(storageOverride?: StorageAdapter): AppContext {
  const config = loadGameConfig();
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
      ? new BrowserStorageAdapter()
      : new MemoryStorageAdapter());
  const saveManager = new SaveManager(storage, config, () => Date.now());
  const loaded = saveManager.load();
  const flow = new GameFlow('boot');
  const audio = new AudioManager();
  audio.applySettings(loaded.data.settings);
  setLocale(loaded.data.settings.locale ?? 'zh-CN');
  const platform: PlatformAdapter = new WebPlatformAdapter((url) => {
    if (typeof window !== 'undefined' && typeof window.open === 'function') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  });

  const toastListeners = new Set<(msg: ToastMessage) => void>();
  const pendingToasts: ToastMessage[] = [];
  let cachedRunManager: RunManager | null = null;
  let cachedRunRef: ProfileV2['run'] = null;

  const ctx: AppContext = {
    config,
    saveManager,
    profile: loaded.data,
    flow,
    audio,
    platform,
    recovered: loaded.recovered,
    lastSummary: null,
    lastEndRewards: null,
    buttons: new Map<string, () => void>(),
    activeBattle: null,

    commitProfile(mutator: (p: ProfileV2) => ProfileV2): void {
      ctx.profile = mutator(ctx.profile);
      ctx.audio.applySettings(ctx.profile.settings);
      setLocale(ctx.profile.settings.locale ?? 'zh-CN');
      ctx.saveManager.save(ctx.profile);
      if (ctx.profile.run !== cachedRunRef) {
        cachedRunManager = null;
        cachedRunRef = ctx.profile.run;
      }
    },

    runManager(): RunManager | null {
      if (!ctx.profile.run) {
        cachedRunManager = null;
        cachedRunRef = null;
        return null;
      }
      if (!cachedRunManager || cachedRunRef !== ctx.profile.run) {
        cachedRunManager = new RunManager(ctx.config, ctx.profile, ctx.profile.run);
        cachedRunRef = ctx.profile.run;
      }
      return cachedRunManager;
    },

    commitRun(action: (rm: RunManager) => void): void {
      const rm = ctx.runManager();
      if (!rm) return;
      action(rm);
      const updatedRun = { ...rm.run };
      ctx.profile = { ...ctx.profile, run: updatedRun };
      cachedRunRef = updatedRun;
      ctx.saveManager.save(ctx.profile);
    },

    toast(text: string, icon?: { key: string; frame: number }): void {
      const msg: ToastMessage = icon ? { text, icon } : { text };
      if (toastListeners.size === 0) {
        pendingToasts.push(msg);
        return;
      }
      for (const fn of Array.from(toastListeners)) {
        fn(msg);
      }
    },

    onToast(listener: (msg: ToastMessage) => void): () => void {
      toastListeners.add(listener);
      while (pendingToasts.length > 0) {
        const next = pendingToasts.shift()!;
        listener(next);
      }
      return () => {
        toastListeners.delete(listener);
      };
    },
  };

  return ctx;
}

export function attachAppContext(game: Phaser.Game, ctx: AppContext): void {
  game.registry.set(CTX_REGISTRY_KEY, ctx);
}

export function getAppContext(scene: Phaser.Scene): AppContext {
  const ctx = scene.registry.get(CTX_REGISTRY_KEY) as AppContext | undefined;
  if (!ctx) {
    throw new Error('AppContext is not registered on Phaser.Game registry');
  }
  return ctx;
}
