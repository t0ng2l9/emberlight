import { describe, expect, it } from 'vitest';
import { isKeeperAllowedInBuild, maxActForBuild } from '../../src/core/buildTarget';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { DATA_VERSION } from '../../src/core/constants';
import { WebPlatformAdapter } from '../../src/core/platform/platformAdapter';
import { decodeSeedCode, encodeSeedCode, formatRunBuildSummaryText } from '../../src/core/run/seedCode';
import { createEmptyRunStats } from '../../src/core/run/runState';
import { BattleSim } from '../../src/core/sim/battleSim';
import { getLocale, getLocaleKeys, setLocale, t } from '../../src/i18n';

describe('CR-09 / CR-10 commercial infrastructure: i18n, seed codes, checkpoint safety, platform & demo target', () => {
  const cfg = loadGameConfig();

  it('i18n: keeps zh-CN and en-US key sets 100% in parity and switches locales with interpolation', () => {
    const zhKeys = getLocaleKeys('zh-CN');
    const enKeys = getLocaleKeys('en-US');
    expect(zhKeys.length).toBeGreaterThan(20);
    expect(enKeys).toEqual(zhKeys);

    setLocale('zh-CN');
    expect(getLocale()).toBe('zh-CN');
    expect(t('menu.status', { level: 5, wins: 3 })).toBe('灯塔 Lv.5   总胜场 3');

    setLocale('en-US');
    expect(getLocale()).toBe('en-US');
    expect(t('game.title')).toBe('EMBERLIGHT');
    expect(t('menu.status', { level: 5, wins: 3 })).toBe('Lighthouse Lv.5   Wins 3');

    // Reset back to default zh-CN
    setLocale('zh-CN');
  });

  it('Seed Share Code: encodes/decodes losslessly across keepers & ascensions and rejects tampered checksums', () => {
    const samples = [
      { keeper: 'lamplighter', ascension: 0, seed: 42 },
      { keeper: 'stormcaller', ascension: 10, seed: 987654 },
      { keeper: 'mistweaver', ascension: 20, seed: 0 },
      { keeper: 'ironwarden', ascension: 7, seed: 2147483647 },
    ];
    for (const s of samples) {
      const code = encodeSeedCode(s);
      expect(code).toMatch(/^EL-[LSMI]\d{2}-[0-9A-Z]+-[0-9A-Z]$/);
      expect(decodeSeedCode(code)).toEqual(s);
      // Tamper last checksum char -> must reject
      const badChar = code.endsWith('0') ? '1' : '0';
      expect(decodeSeedCode(code.slice(0, -1) + badChar)).toBeNull();
    }

    const txt = formatRunBuildSummaryText({
      seed: 42,
      keeper: 'lamplighter',
      ascension: 3,
      mode: 'standard',
      result: 'won',
      act: 3,
      floor: 6,
      score: 650,
      deck: ['arrow_tower', 'fireball'],
      relics: ['oil_flask'],
      endedAt: 1000,
      killedBy: null,
      stats: { ...createEmptyRunStats(), maxHit: 1250, kills: 140 },
    });
    expect(txt).toContain('1250');
    expect(txt).toContain(encodeSeedCode({ keeper: 'lamplighter', ascension: 3, seed: 42 }));
  });

  it('CR-09 checkpoint hotfix safety: mismatched dataVersion gracefully restarts battle without throwing', () => {
    const map = cfg.maps.get('a1_m1')!;
    const init = {
      seed: 77,
      map,
      mirrored: false,
      waves: [{ groups: [{ enemy: 'wisp', count: 3, intervalTicks: 20, delayTicks: 0, spawn: 0 }] }],
      nodeType: 'battle' as const,
      act: 1,
      floor: 0,
      coreHp: 50,
      maxCoreHp: 50,
      deck: ['arrow_tower', 'fireball', 'sharpen', 'quick_draw', 'flame_brazier'],
      consumables: [null, null, null],
      hooks: [],
      phoenixAvailable: false,
    };
    const sim = new BattleSim(cfg, init);
    const cp = sim.toCheckpoint();
    expect(cp.dataVersion).toBe(DATA_VERSION);

    // Mutate checkpoint to simulate an outdated data schema version -> must cleanly restart at wave 0 build!
    cp.dataVersion = DATA_VERSION - 1;
    cp.state.waveIndex = 2;
    const restored = BattleSim.fromCheckpoint(cfg, init, cp);
    expect(restored.state.phase).toBe('build');
    expect(restored.state.waveIndex).toBe(0);
  });

  it('CR-10 Demo build target helpers & WebPlatformAdapter behave cleanly', async () => {
    expect(isKeeperAllowedInBuild('lamplighter', 'demo')).toBe(true);
    expect(isKeeperAllowedInBuild('stormcaller', 'demo')).toBe(true);
    expect(isKeeperAllowedInBuild('mistweaver', 'demo')).toBe(false);
    expect(isKeeperAllowedInBuild('ironwarden', 'demo')).toBe(false);
    expect(isKeeperAllowedInBuild('mistweaver', 'full')).toBe(true);
    expect(maxActForBuild('demo')).toBe(1);
    expect(maxActForBuild('full')).toBe(4);

    const platform = new WebPlatformAdapter();
    expect(platform.kind).toBe('web');
    expect(await platform.syncCloudSave('{}')).toBe(true);
    expect(await platform.submitDailyScore('20261207', 500)).toBe(true);
  });
});
