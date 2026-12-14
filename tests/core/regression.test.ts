import { describe, expect, it } from 'vitest';
import { createFullUnlockProfile } from '../../src/core/bot/pacing';
import { playRun } from '../../src/core/bot/runBot';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { dailyConfig } from '../../src/core/meta/daily';
import { applyRunEnd } from '../../src/core/meta/progression';
import { RunManager } from '../../src/core/run/runManager';
import type { KeeperId, ProfileV2 } from '../../src/core/types';

const KEEPERS: readonly KeeperId[] = ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'];
const SEEDS = [101, 202, 303];

describe('T-24 full regression across all keepers, Act 4, daily, and custom modes', () => {
  const config = loadGameConfig();

  function assertProfileIntegrity(profile: ProfileV2): void {
    expect(Number.isFinite(profile.account.xp)).toBe(true);
    expect(profile.account.xp).toBeGreaterThanOrEqual(0);
    expect(profile.account.level).toBeGreaterThanOrEqual(1);
    expect(profile.account.level).toBeLessThanOrEqual(30);

    const achIds = new Set(config.achievements.map((a) => a.id));
    for (const id of Object.keys(profile.achievements)) {
      expect(achIds.has(id)).toBe(true);
    }
    for (const cid of profile.codex.cardsSeen) expect(config.cards.has(cid)).toBe(true);
    for (const cid of profile.codex.cardsOwned) expect(config.cards.has(cid)).toBe(true);
    for (const rid of profile.codex.relicsSeen) expect(config.relics.has(rid)).toBe(true);
    for (const rid of profile.codex.relicsOwned) expect(config.relics.has(rid)).toBe(true);
    for (const eid of profile.codex.enemies) expect(config.enemies.has(eid)).toBe(true);
    for (const evId of profile.codex.events) expect(config.events.has(evId)).toBe(true);
    for (const cId of profile.codex.consumables) expect(config.consumables.has(cId)).toBe(true);
  }

  it('runs 4 keepers × 3 seeds including Act 4 unlocked with zero NaN, negative values, or unknown IDs', () => {
    let profile = createFullUnlockProfile(config);
    profile.act4Unlocked = true;

    for (const keeper of KEEPERS) {
      for (const seed of SEEDS) {
        const run = RunManager.newRun(config, profile, {
          keeper,
          ascension: 0,
          mode: 'standard',
          modifiers: [],
          seed,
          useAltRelic: seed % 2 === 0,
          now: 1_700_000_000_000,
        });
        const res = playRun(config, profile, run);
        expect(Number.isFinite(res.summary.score)).toBe(true);
        expect(res.summary.score).toBeGreaterThanOrEqual(0);
        expect(res.battleTicks).toBeGreaterThan(0);

        const end = applyRunEnd(profile, config, res.summary, res.summary.endedAt);
        profile = end.profile;
        assertProfileIntegrity(profile);
      }
    }
  });

  it('completes a full daily run and a full custom run with modifiers without errors', () => {
    const profile = createFullUnlockProfile(config);

    // Daily run
    const dc = dailyConfig('20261205', config);
    const dailyRun = RunManager.newRun(config, profile, {
      keeper: dc.keeper,
      ascension: 0,
      mode: 'daily',
      modifiers: [...dc.modifiers],
      seed: dc.seed,
      useAltRelic: false,
      now: 1_700_000_000_000,
    });
    const dailyRes = playRun(config, profile, dailyRun);
    expect(Number.isFinite(dailyRes.summary.score)).toBe(true);
    const afterDaily = applyRunEnd(profile, config, dailyRes.summary, dailyRes.summary.endedAt).profile;
    assertProfileIntegrity(afterDaily);

    // Custom run with multiple modifiers
    const modIds = Array.from(config.modifiers.keys()).slice(0, 4);
    const customRun = RunManager.newRun(config, profile, {
      keeper: 'lamplighter',
      ascension: 0,
      mode: 'custom',
      modifiers: modIds,
      seed: 99999,
      useAltRelic: false,
      now: 1_700_000_000_000,
    });
    const customRes = playRun(config, profile, customRun);
    expect(Number.isFinite(customRes.summary.score)).toBe(true);
    const afterCustom = applyRunEnd(profile, config, customRes.summary, customRes.summary.endedAt);
    expect(afterCustom.xpGained).toBe(0);
    expect(afterCustom.newAchievements).toEqual([]);
    assertProfileIntegrity(afterCustom.profile);
  });
});
