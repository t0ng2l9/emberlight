import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { RunManager } from '../../src/core/run/runManager';
import type { ProfileV2, RunSave } from '../../src/core/types';

function makeProfile(overrides?: Partial<ProfileV2>): ProfileV2 {
  return {
    version: 3,
    createdAt: 1000,
    updatedAt: 1000,
    settings: {
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      fullscreen: false,
      defaultSpeed: 1,
      screenShake: true,
      showDamageNumbers: true,
    },
    account: { level: 30, xp: 8410 },
    keepers: {
      lamplighter: { masteryXp: 1620, maxAscension: 20, wins: 1, runs: 1, bestScore: 1000 },
      stormcaller: { masteryXp: 1620, maxAscension: 20, wins: 1, runs: 1, bestScore: 1000 },
      mistweaver: { masteryXp: 1620, maxAscension: 20, wins: 1, runs: 1, bestScore: 1000 },
      ironwarden: { masteryXp: 1620, maxAscension: 20, wins: 1, runs: 1, bestScore: 1000 },
    },
    unlocks: [],
    codex: {
      cardsSeen: [],
      cardsOwned: [],
      relicsSeen: [],
      relicsOwned: [],
      enemies: [],
      events: [],
      consumables: [],
    },
    achievements: {},
    history: [],
    daily: {},
    prologueDone: true,
    act4Unlocked: true,
    trueEndingSeen: false,
    totals: { runs: 0, wins: 0, kills: 0, playTimeSec: 0, dailyCompleted: 0 },
    run: null,
    ...overrides,
  };
}

describe('all 24 events & eventRunner', () => {
  const cfg = loadGameConfig();
  const profile = makeProfile();

  it('executes every choice of all 18 events cleanly with no unhandled outcomes', () => {
    expect(cfg.events.size).toBe(18);
    let totalChoicesTested = 0;

    for (const eventDef of cfg.events.values()) {
      for (let choiceIdx = 0; choiceIdx < eventDef.choices.length; choiceIdx++) {
        const run = RunManager.newRun(cfg, profile, {
          keeper: 'lamplighter',
          ascension: 0,
          mode: 'standard',
          modifiers: [],
          seed: 1000 + choiceIdx,
          useAltRelic: false,
          now: 1000,
        });
        // Ensure plenty of embers & HP so every requirement is met
        run.embers = 500;
        run.hp = 40;
        run.maxHp = 50;
        run.pending = {
          kind: 'event',
          nodeId: 'a1f2c3',
          eventId: eventDef.id,
          resolved: false,
          resultText: null,
        };

        const rm = new RunManager(cfg, profile, run);
        const res = rm.resolveEvent(choiceIdx, [0, 1]);
        expect(res.ok).toBe(true);
        expect(res.text.length).toBeGreaterThan(0);

        const choice = eventDef.choices[choiceIdx]!;
        const hasBattle = choice.outcomes.some((o) => o.kind === 'battle');
        expect(res.startsBattle).toBe(hasBattle);
        if (hasBattle) {
          expect(rm.run.pending?.kind).toBe('battle');
          if (rm.run.pending?.kind === 'battle') {
            expect(rm.run.pending.fromEvent).toBe(eventDef.id);
          }
        } else {
          // Calling resolveEvent a second time returns RESOLVED
          const second = rm.resolveEvent(choiceIdx);
          expect(second.ok).toBe(false);
          expect(second.error).toBe('RESOLVED');
        }

        totalChoicesTested += 1;
      }
    }

    expect(totalChoicesTested).toBeGreaterThanOrEqual(50);
  });

  it('enforces choice requirements, scales damage with eventDamageMul (asc 9), and loses run on lethal event damage', () => {
    // 1. Requirement check: ev_shrine choice 1 requires embers >= 60
    const run1 = RunManager.newRun(cfg, profile, {
      keeper: 'lamplighter',
      ascension: 0,
      mode: 'standard',
      modifiers: [],
      seed: 12,
      useAltRelic: false,
      now: 1000,
    });
    run1.embers = 20;
    run1.pending = {
      kind: 'event',
      nodeId: 'a1f2c1',
      eventId: 'ev_shrine',
      resolved: false,
      resultText: null,
    };
    const rm1 = new RunManager(cfg, profile, run1);
    const failRes = rm1.resolveEvent(1);
    expect(failRes).toEqual({
      ok: false,
      error: 'REQUIREMENT_NOT_MET',
      startsBattle: false,
      text: '',
    });
    expect(rm1.run.embers).toBe(20);

    // 2. eventDamageMul at Ascension 8 (+30%): ev_mirror_pool choice 0 deals 5 * 1.3 = 6.5 -> 7 dmg
    const run2 = RunManager.newRun(cfg, profile, {
      keeper: 'lamplighter',
      ascension: 8,
      mode: 'standard',
      modifiers: [],
      seed: 13,
      useAltRelic: false,
      now: 1000,
    });
    run2.hp = 30;
    run2.pending = {
      kind: 'event',
      nodeId: 'a1f2c2',
      eventId: 'ev_mirror_pool',
      resolved: false,
      resultText: null,
    };
    const rm2 = new RunManager(cfg, profile, run2);
    expect(rm2.resolveEvent(0, [0]).ok).toBe(true);
    expect(rm2.run.hp).toBe(23); // 30 - round(5 * 1.3) = 23

    // 3. Lethal event damage ends the run immediately
    const run3: RunSave = {
      ...run2,
      hp: 4,
      pending: {
        kind: 'event',
        nodeId: 'a1f2c2',
        eventId: 'ev_mirror_pool',
        resolved: false,
        resultText: null,
      },
    };
    const rm3 = new RunManager(cfg, profile, run3);
    // ev_mirror_pool choice 0 deals 5 * 1.3 = 7 damage -> hp 0 -> run lost
    expect(rm3.resolveEvent(0, [0]).ok).toBe(true);
    expect(rm3.run.hp).toBe(0);
    expect(rm3.isOver()).toEqual({ over: true, result: 'lost' });
  });
});
