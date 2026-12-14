import type Phaser from 'phaser';
import { accountLevelFromXp } from '../core/meta/progression';
import { addRelicToRun } from '../core/run/runState';
import { Rng } from '../core/rng';
import type { BattleCommand, CommandResult, ProfileV2, RunSave, UnlockToken } from '../core/types';
import type { BattleSim } from '../core/sim/battleSim';
import type { AppContext } from './appContext';

export interface DebugGrantParams {
  accountXp?: number;
  unlockAll?: boolean;
  embers?: number;
  relic?: string;
  card?: string;
  consumable?: string;
  hp?: number;
}

export interface EmberlightDebugApi {
  scene(): string | null;
  press(id: string): boolean;
  buttons(): string[];
  sim(): BattleSim | null;
  dispatch(cmd: BattleCommand): CommandResult | null;
  run(): Readonly<RunSave> | null;
  profile(): Readonly<ProfileV2>;
  setSpeed(speed: 0.5 | 1 | 2 | 8): void;
  timeScale(): number;
  isPaused(): boolean;
  errors: string[];
  debugGrant(params: DebugGrantParams): void;
  debugWinBattle(): void;
  textures(): Array<{ key: string; frameTotal: number }>;
  layoutMode(): 'landscape' | 'portrait';
}

declare global {
  interface Window {
    __EMBERLIGHT__?: EmberlightDebugApi;
  }
}

export function isDebugEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === '1') return true;
  } catch {
    // ignore URL parse errors
  }
  return Boolean(import.meta.env.DEV);
}

export function installDebugHook(game: Phaser.Game, ctx: AppContext): void {
  if (!isDebugEnabled()) return;

  const errors: string[] = [];
  window.addEventListener('error', (ev) => {
    errors.push(String(ev.message ?? ev.error ?? 'Unknown error'));
  });
  window.addEventListener('unhandledrejection', (ev) => {
    errors.push(String(ev.reason ?? 'Unhandled promise rejection'));
  });

  const api: EmberlightDebugApi = {
    scene(): string | null {
      const active = game.scene.getScenes(true);
      if (active.length === 0) return null;
      return active[active.length - 1]!.scene.key;
    },

    press(id: string): boolean {
      const fn = ctx.buttons.get(id);
      if (!fn) return false;
      fn();
      return true;
    },

    buttons(): string[] {
      return Array.from(ctx.buttons.keys()).sort();
    },

    sim(): BattleSim | null {
      return ctx.activeBattle?.getSim() ?? null;
    },

    dispatch(cmd: BattleCommand): CommandResult | null {
      const sim = ctx.activeBattle?.getSim();
      if (!sim) return null;
      return sim.dispatch(cmd);
    },

    run(): Readonly<RunSave> | null {
      return ctx.profile.run;
    },

    profile(): Readonly<ProfileV2> {
      return ctx.profile;
    },

    setSpeed(speed: 0.5 | 1 | 2 | 8): void {
      ctx.activeBattle?.setSpeed(speed);
    },

    timeScale(): number {
      return ctx.activeBattle?.getTimeScale() ?? 1;
    },

    isPaused(): boolean {
      return ctx.activeBattle?.isPaused() ?? false;
    },

    errors,

    debugGrant(params: DebugGrantParams): void {
      ctx.commitProfile((prev) => {
        const next: ProfileV2 = {
          ...prev,
          account: { ...prev.account },
          unlocks: [...prev.unlocks],
          keepers: { ...prev.keepers },
        };

        if (params.accountXp !== undefined) {
          next.account.xp = Math.max(0, next.account.xp + params.accountXp);
          const lvl = accountLevelFromXp(next.account.xp, ctx.config.balance).level;
          next.account.level = lvl;
          const tokenSet = new Set<UnlockToken>(next.unlocks);
          for (const ul of ctx.config.unlocks) {
            if (ul.level <= lvl) {
              for (const tok of ul.tokens) {
                tokenSet.add(tok);
              }
            }
          }
          next.unlocks = Array.from(tokenSet);
        }

        if (params.unlockAll) {
          next.account.xp = Math.max(next.account.xp, 9000);
          next.account.level = 30;
          next.prologueDone = true;
          next.act4Unlocked = true;
          const tokenSet = new Set<UnlockToken>(next.unlocks);
          for (const ul of ctx.config.unlocks) {
            for (const tok of ul.tokens) {
              tokenSet.add(tok);
            }
          }
          next.unlocks = Array.from(tokenSet);
          for (const kId of ctx.config.keepers.keys()) {
            const k = next.keepers[kId];
            if (!k) continue;
            next.keepers[kId] = {
              masteryXp: Math.max(k.masteryXp, 1620),
              maxAscension: 20,
              wins: Math.max(k.wins, 1),
              runs: Math.max(k.runs, 1),
              bestScore: k.bestScore,
            };
          }
        }

        if (next.run) {
          const runCopy: RunSave = {
            ...next.run,
            deck: [...next.run.deck],
            relics: next.run.relics.map((r) => ({ ...r })),
          };
          if (params.embers !== undefined) {
            runCopy.embers = Math.max(0, runCopy.embers + params.embers);
          }
          if (params.hp !== undefined) {
            runCopy.hp = Math.max(1, Math.min(runCopy.maxHp, params.hp));
          }
          if (params.card !== undefined) {
            const baseId = params.card.endsWith('+') ? params.card.slice(0, -1) : params.card;
            if (ctx.config.cards.has(baseId)) {
              runCopy.deck.push(params.card);
            }
          }
          if (params.relic !== undefined && ctx.config.relics.has(params.relic)) {
            addRelicToRun(runCopy, params.relic, ctx.config, next, new Rng(runCopy.seed ^ 0x55aa), true);
          }
          if (params.consumable !== undefined && ctx.config.consumables.has(params.consumable)) {
            const slots = [...runCopy.consumables];
            const emptyIdx = slots.findIndex((c) => c === null);
            const targetIdx = emptyIdx >= 0 ? emptyIdx : 0;
            slots[targetIdx] = params.consumable;
            runCopy.consumables = slots;
          }
          next.run = runCopy;
        }

        return next;
      });
    },

    debugWinBattle(): void {
      ctx.activeBattle?.debugWinBattle();
    },

    textures(): Array<{ key: string; frameTotal: number }> {
      const out: Array<{ key: string; frameTotal: number }> = [];
      for (const key of game.textures.getTextureKeys()) {
        if (key === '__DEFAULT' || key === '__MISSING' || key === '__WHITE') continue;
        const tex = game.textures.get(key);
        // Subtract __BASE frame when numbered frames exist
        const numbered = tex.getFrameNames().length;
        out.push({ key, frameTotal: numbered > 0 ? numbered : tex.frameTotal });
      }
      return out;
    },

    layoutMode(): 'landscape' | 'portrait' {
      return game.registry.get('layoutMode') === 'portrait' ? 'portrait' : 'landscape';
    },
  };

  window.__EMBERLIGHT__ = api;
}
