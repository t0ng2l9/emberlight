import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import {
  LEGACY_V1_KEY,
  PROFILE_BACKUP_KEY,
  PROFILE_INCOMPATIBLE_KEY,
  PROFILE_KEY,
} from '../../src/core/constants';
import { createDefaultProfile } from '../../src/core/meta/profile';
import { accountLevelFromXp } from '../../src/core/meta/progression';
import { createEmptyRunStats } from '../../src/core/run/runState';
import { RunManager } from '../../src/core/run/runManager';
import { wrapEnvelope } from '../../src/core/save/checksum';
import { SaveManager } from '../../src/core/save/saveManager';
import { MemoryStorageAdapter } from '../../src/core/save/storage';
import { BattleSim } from '../../src/core/sim/battleSim';
import type { ProfileV2 } from '../../src/core/types';

describe('SaveManager (ProfileV2)', () => {
  const config = loadGameConfig();

  it('roundtrips complex ProfileV2 with RunSave and BattleCheckpoint deep-equal', () => {
    let nowVal = 1_700_000_000_000;
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => nowVal);

    const achId = config.achievements[0]!.id;
    const cardId = Array.from(config.cards.keys())[0]!;

    const profile = createDefaultProfile(config, nowVal);
    profile.account.xp = 320;
    profile.account.level = accountLevelFromXp(320, config.balance).level;
    profile.prologueDone = true;
    profile.achievements[achId] = nowVal;
    profile.codex.cardsSeen = [cardId];

    const run = RunManager.newRun(config, profile, {
      keeper: 'lamplighter',
      ascension: 0,
      seed: 12345,
      mode: 'standard',
      modifiers: [],
      useAltRelic: false,
      now: nowVal,
    });
    const rm = new RunManager(config, profile, run);
    const firstNode = rm.availableNodes()[0]!;
    const enterRes = rm.enterNode(firstNode.id);
    expect(enterRes.ok).toBe(true);

    const init = rm.buildBattleInit();
    const sim = new BattleSim(config, init);
    rm.saveBattleCheckpoint(sim.toCheckpoint());

    profile.run = { ...rm.run };

    nowVal += 5000;
    saveMgr.save(profile);

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('none');
    expect(loaded.data).toEqual({
      ...profile,
      updatedAt: nowVal,
    });
    expect(loaded.data.run?.pending?.kind).toBe('battle');
    if (loaded.data.run?.pending?.kind === 'battle' && rm.run.pending?.kind === 'battle') {
      expect(loaded.data.run.pending.checkpoint).toEqual(rm.run.pending.checkpoint);
    }
  });

  it('recovers from backup when primary payload is tampered by 1 char', () => {
    let nowVal = 1_700_000_000_000;
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => nowVal);

    const p1 = createDefaultProfile(config, nowVal);
    p1.account.xp = 150;
    p1.account.level = 3;
    saveMgr.save(p1);

    // Save a second time so .bak holds p1
    nowVal += 1000;
    const p2 = createDefaultProfile(config, nowVal);
    p2.account.xp = 250;
    p2.account.level = 4;
    saveMgr.save(p2);

    const primaryRaw = storage.getItem(PROFILE_KEY)!;
    const idx = Math.floor(primaryRaw.length / 2);
    const flippedChar = primaryRaw[idx] === 'a' ? 'b' : 'a';
    const tampered = primaryRaw.slice(0, idx) + flippedChar + primaryRaw.slice(idx + 1);
    storage.setItem(PROFILE_KEY, tampered);

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('backup');
    expect(loaded.data.account.xp).toBe(150);
  });

  it('falls back to default when both primary and backup are corrupted', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => 1000);
    storage.setItem(PROFILE_KEY, '{not-valid-json');
    storage.setItem(PROFILE_BACKUP_KEY, '{"hash":"bad","payload":"{}"}');

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('default');
    expect(loaded.data.version).toBe(3);
    expect(loaded.data.account.level).toBe(1);
  });

  it('isolates future save version > 3 to incompatible key and returns default', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => 2000);
    const futureData = { version: 4, foo: 'bar' };
    const wrapped = wrapEnvelope(futureData);
    storage.setItem(PROFILE_KEY, wrapped);

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('default');
    expect(storage.getItem(PROFILE_INCOMPATIBLE_KEY)).toBe(wrapped);
    expect(loaded.data.version).toBe(3);
  });

  it('auto-migrates legacy v1 save preserving settings and prologueDone and removes legacy key', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => 3000);
    storage.setItem(
      LEGACY_V1_KEY,
      JSON.stringify({
        version: 1,
        levels: { lvl1: { cleared: true } },
        settings: {
          masterVolume: 0.4,
          sfxVolume: 0.6,
          musicVolume: 0.2,
          fullscreen: true,
          screenShake: false,
          showDamageNumbers: false,
          defaultSpeed: 2,
        },
      }),
    );

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('none');
    expect(loaded.data.version).toBe(3);
    expect(loaded.data.prologueDone).toBe(true);
    expect(loaded.data.settings.masterVolume).toBe(0.4);
    expect(loaded.data.settings.sfxVolume).toBe(0.6);
    expect(loaded.data.settings.musicVolume).toBe(0.2);
    expect(loaded.data.settings.fullscreen).toBe(true);
    expect(loaded.data.settings.screenShake).toBe(false);
    expect(loaded.data.settings.showDamageNumbers).toBe(false);
    expect(loaded.data.settings.defaultSpeed).toBe(2);
    expect(storage.getItem(LEGACY_V1_KEY)).toBeNull();
  });

  it('nulls out corrupted run while preserving account, achievements, and codex', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => 4000);
    const ach1 = config.achievements[0]!.id;
    const ach2 = config.achievements[1]!.id;
    const cardId = Array.from(config.cards.keys())[0]!;
    const profile = createDefaultProfile(config, 4000);
    profile.account.xp = 600;
    profile.account.level = accountLevelFromXp(600, config.balance).level;
    profile.achievements[ach1] = 4000;
    profile.achievements[ach2] = 4000;
    profile.codex.cardsSeen = [cardId];

    const corrupted: ProfileV2 = {
      ...profile,
      run: {
        seed: 1,
        mode: 'standard',
        keeper: 'nonexistent_keeper' as unknown as ProfileV2['history'][number]['keeper'],
        ascension: 0,
        modifiers: [],
        act: 1,
        map: { act: 1, nodes: [] },
        position: null,
        visited: [],
        hp: 20,
        maxHp: 20,
        embers: 50,
        deck: [],
        relics: [],
        consumables: [null, null, null],
        removeCount: 0,
        seenEvents: [],
        act4Unlocked: false,
        inAct4: false,
        pending: null,
        stats: createEmptyRunStats(),
        startedAt: 4000,
      },
    };
    storage.setItem(PROFILE_KEY, wrapEnvelope(corrupted));

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('none');
    expect(loaded.data.run).toBeNull();
    expect(loaded.data.account.xp).toBe(600);
    expect(loaded.data.account.level).toBe(accountLevelFromXp(600, config.balance).level);
    expect(loaded.data.achievements[ach1]).toBe(4000);
    expect(loaded.data.achievements[ach2]).toBe(4000);
    expect(loaded.data.codex.cardsSeen).toEqual([cardId]);
  });

  it('migrates ProfileV2 -> ProfileV3 preserving account/codex/achievements while clearing incompatible run (CR-01)', () => {
    const storage = new MemoryStorageAdapter();
    const saveMgr = new SaveManager(storage, config, () => 9000);
    const achId = config.achievements[0]!.id;
    const cardId = Array.from(config.cards.keys())[0]!;

    const base = createDefaultProfile(config, 1000);
    const v2Raw = {
      ...base,
      version: 2,
      account: { level: 5, xp: 520 },
      achievements: { [achId]: 2000 },
      codex: { ...base.codex, cardsSeen: [cardId] },
      run: RunManager.newRun(config, base, {
        keeper: 'lamplighter',
        ascension: 0,
        seed: 77,
        mode: 'standard',
        modifiers: [],
        useAltRelic: false,
        now: 1000,
      }),
    };
    storage.setItem(PROFILE_KEY, wrapEnvelope(v2Raw));

    const loaded = saveMgr.load();
    expect(loaded.recovered).toBe('none');
    expect(loaded.data.version).toBe(3);
    expect(loaded.data.account.xp).toBe(520);
    expect(loaded.data.achievements[achId]).toBe(2000);
    expect(loaded.data.codex.cardsSeen).toEqual([cardId]);
    expect(loaded.data.run).toBeNull();
  });
});
