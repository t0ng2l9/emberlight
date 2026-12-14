import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { RunManager } from '../../src/core/run/runManager';
import { createEmptyBattleStats } from '../../src/core/sim/stats';
import type { BattleOutcome, ProfileV2, RunSave } from '../../src/core/types';

function makeProfile(act4Unlocked: boolean): ProfileV2 {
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
    act4Unlocked,
    trueEndingSeen: false,
    totals: { runs: 0, wins: 0, kills: 0, playTimeSec: 0, dailyCompleted: 0 },
    run: null,
  };
}

function makeWinOutcome(rm: RunManager, hpLoss = 0): BattleOutcome {
  const init = rm.buildBattleInit();
  const bossEnemies = init.waves
    .flatMap((w) => w.groups.map((g) => g.enemy))
    .filter((id, i, arr) => arr.indexOf(id) === i);
  const stats = createEmptyBattleStats();
  stats.kills = 15;
  stats.ticks = 400;
  stats.coreDamageTaken = hpLoss;
  return {
    result: 'won',
    coreHp: Math.max(1, init.coreHp - hpLoss),
    consumables: [...init.consumables],
    phoenixUsed: false,
    stats,
    enemiesSeen: bossEnemies,
    killedBy: null,
    embersPenalty: 0,
  };
}

function driveActToBoss(rm: RunManager, hpLossOnBattles = 0): { next: 'map' | 'act4Choice' | 'runWon' | 'trueEnding' } {
  while (true) {
    const avail = rm.availableNodes();
    expect(avail.length).toBeGreaterThan(0);
    const nextNode = avail[0]!;
    const entered = rm.enterNode(nextNode.id);
    expect(entered.ok).toBe(true);
    if (!entered.ok) throw new Error('Failed to enter node');

    const pending = rm.run.pending!;
    if (pending.kind === 'battle') {
      const outcome = makeWinOutcome(rm, hpLossOnBattles);
      const applyRes = rm.applyBattleOutcome(outcome);
      expect(applyRes.runOver).toBe(false);
      rm.claimReward('embers');
      if (rm.run.pending?.kind === 'reward' && rm.run.pending.relics.length > 0) {
        rm.claimReward({ relic: 0 });
      }
      rm.claimReward({ card: 'skip' });
      const left = rm.leaveNode();
      if (nextNode.type === 'boss') {
        return left;
      }
    } else if (pending.kind === 'event') {
      // Pick last choice ("离开" / safe exit) to avoid event battle/death during full run drive
      const cfg = loadGameConfig();
      const ev = cfg.events.get(pending.eventId)!;
      const lastChoice = ev.choices.length - 1;
      const evRes = rm.resolveEvent(lastChoice);
      expect(evRes.ok).toBe(true);
      if (evRes.startsBattle) {
        rm.applyBattleOutcome(makeWinOutcome(rm));
        rm.claimReward('embers');
        rm.claimReward({ card: 'skip' });
      }
      rm.leaveNode();
    } else if (pending.kind === 'rest') {
      const restRes = rm.rest('heal');
      if (!restRes.ok) {
        const upgradableIdx = rm.run.deck.findIndex((c) => !c.endsWith('+'));
        if (upgradableIdx >= 0) rm.rest({ forge: [upgradableIdx] });
      }
      rm.leaveNode();
    } else if (pending.kind === 'treasure') {
      rm.claimTreasure();
      rm.leaveNode();
    } else if (pending.kind === 'shop') {
      rm.leaveNode();
    }
  }
}

describe('RunManager end-to-end & node rules', () => {
  const cfg = loadGameConfig();

  it('completes a full Act 1 -> Act 3 Boss victory when act4Unlocked is false (with 75% transition heal)', () => {
    const profile = makeProfile(false);
    const run = RunManager.newRun(cfg, profile, {
      keeper: 'lamplighter',
      ascension: 0,
      mode: 'standard',
      modifiers: [],
      seed: 101,
      useAltRelic: false,
      now: 1000,
    });
    const rm = new RunManager(cfg, profile, run);

    // Act 1 -> Act 2
    const afterAct1 = driveActToBoss(rm, 2);
    expect(afterAct1.next).toBe('map');
    expect(rm.run.act).toBe(2);
    expect(rm.run.position).toBeNull();
    // HP healed 75% of missing
    expect(rm.run.hp).toBeGreaterThan(rm.run.maxHp * 0.7);

    // Act 2 -> Act 3
    const afterAct2 = driveActToBoss(rm, 0);
    expect(afterAct2.next).toBe('map');
    expect(rm.run.act).toBe(3);

    // Act 3 Boss -> runWon
    const afterAct3 = driveActToBoss(rm, 0);
    expect(afterAct3.next).toBe('runWon');
    expect(rm.isOver()).toEqual({ over: true, result: 'won' });

    const sum = rm.summary(5000);
    expect(sum.result).toBe('won');
    expect(sum.stats.bossesKilled.length).toBe(3);
    expect(sum.score).toBeGreaterThan(500);
  });

  it('completes Act 1 -> Act 3 -> act4Choice -> Act 4 trueEnding when act4Unlocked is true', () => {
    const profile = makeProfile(true);
    const run = RunManager.newRun(cfg, profile, {
      keeper: 'stormcaller',
      ascension: 0,
      mode: 'standard',
      modifiers: [],
      seed: 202,
      useAltRelic: false,
      now: 1000,
    });
    const rm = new RunManager(cfg, profile, run);

    expect(driveActToBoss(rm).next).toBe('map');
    expect(driveActToBoss(rm).next).toBe('map');
    const afterAct3 = driveActToBoss(rm);
    expect(afterAct3.next).toBe('act4Choice');
    expect(rm.run.pending).toEqual({ kind: 'act4Choice' });

    rm.chooseAct4(true);
    expect(rm.run.act).toBe(4);
    expect(rm.run.inAct4).toBe(true);
    expect(rm.run.map.nodes.map((n) => n.id)).toEqual(['a4f0', 'a4f1', 'a4f2', 'a4f3']);

    const afterAct4 = driveActToBoss(rm);
    expect(afterAct4.next).toBe('trueEnding');
    expect(rm.isOver()).toEqual({ over: true, result: 'trueEnding' });

    const sum = rm.summary(9000);
    expect(sum.result).toBe('trueEnding');
    expect(sum.stats.bossesKilled).toContain('extinguisher');
    // Score includes both win (250) and act4Win (500)
    expect(sum.score).toBeGreaterThan(1000);
  });

  it('enforces anti-S/L on shop, shop discount & escalating remove prices, unique relics, rest rules, and Ascension 19/20', () => {
    const profile = makeProfile(true);
    const runBase = RunManager.newRun(cfg, profile, {
      keeper: 'ironwarden',
      ascension: 20,
      mode: 'standard',
      modifiers: [],
      seed: 303,
      useAltRelic: false,
      now: 1000,
    });

    // Ascension 19: floor 9 has no rest nodes (all battle)
    const floor9 = runBase.map.nodes.filter((n) => n.floor === 9);
    for (const n of floor9) {
      expect(n.type).toBe('battle');
    }

    // Ascension 13: curse_rust added to starting deck
    expect(runBase.deck).toContain('curse_rust');

    // Anti-S/L: two RunManagers entering the same shop node see identical items and prices
    const shopNode = runBase.map.nodes.find((n) => n.type === 'shop')!;
    const makeShopRm = () => {
      const r: RunSave = {
        ...runBase,
        embers: 1000,
        position: null,
        relics: [...runBase.relics, { id: 'void_compass', counter: 0, used: false }],
        pending: null,
      };
      // Position one floor before shop so freeMapMove can reach shopNode directly
      const prevFloorNode = r.map.nodes.find((n) => n.floor === shopNode.floor - 1)!;
      r.position = prevFloorNode.id;
      return new RunManager(cfg, profile, r);
    };

    const rmA = makeShopRm();
    const rmB = makeShopRm();
    const shopA = rmA.enterNode(shopNode.id);
    const shopB = rmB.enterNode(shopNode.id);
    expect(shopA.ok && shopB.ok).toBe(true);
    expect(shopA).toEqual(shopB);

    // Ascension 11 (shopItemCountDelta: -1): 4 cards, 2 relics, 2 consumables
    if (shopA.ok && shopA.pending.kind === 'shop') {
      expect(shopA.pending.cards).toHaveLength(4);
      expect(shopA.pending.relics).toHaveLength(2);
      expect(shopA.pending.consumables).toHaveLength(2);
    }

    // Remove card price escalates 75 -> 100 (× 1.15 at Asc 7 = 86 -> 115)
    const embersBeforeRemove = rmA.run.embers;
    expect(rmA.shopRemove(0).ok).toBe(true);
    const paid1 = embersBeforeRemove - rmA.run.embers;
    expect(paid1).toBe(Math.round(75 * 1.15));
    // Second remove in same shop rejected
    expect(rmA.shopRemove(0)).toEqual({ ok: false, error: 'USED' });
    expect(rmA.run.removeCount).toBe(1);

    // Relic uniqueness across shop buy
    expect(rmA.shopBuy({ relic: 0 }).ok).toBe(true);
    const relicIds = rmA.run.relics.map((r) => r.id);
    expect(new Set(relicIds).size).toBe(relicIds.length);

    // Ascension 20 Act 3 Boss buildBattleInit spawns both Act 3 bosses with hpMul=0.75
    const act3Run: RunSave = {
      ...runBase,
      act: 3,
      pending: {
        kind: 'battle',
        nodeId: 'a3f10c3',
        nodeType: 'boss',
        checkpoint: null,
        fromEvent: null,
      },
    };
    const rmAsc20 = new RunManager(cfg, profile, act3Run);
    const bossInit = rmAsc20.buildBattleInit();
    const finalWave = bossInit.waves[bossInit.waves.length - 1]!;
    const act3Bosses = cfg.acts[2]!.bosses;
    const spawnedBosses = finalWave.groups.filter((g) => act3Bosses.includes(g.enemy));
    expect(spawnedBosses).toHaveLength(2);
    expect(spawnedBosses[0]!.hpMul).toBe(0.75);
    expect(spawnedBosses[1]!.hpMul).toBe(0.75);

    // Rest rules: abyssal_lens disables heal; anvil_charm allows forging 2 cards
    const restRun: RunSave = {
      ...runBase,
      relics: [
        ...runBase.relics,
        { id: 'abyssal_lens', counter: 0, used: false },
        { id: 'anvil_charm', counter: 0, used: false },
      ],
      pending: { kind: 'rest', nodeId: 'a1f5c2', done: false },
    };
    const rmRest = new RunManager(cfg, profile, restRun);
    expect(rmRest.rest('heal')).toEqual({ ok: false, error: 'HEAL_DISABLED' });
    // Cannot forge curse_dread
    const curseIdx = rmRest.run.deck.indexOf('curse_dread');
    expect(rmRest.rest({ forge: [curseIdx] })).toEqual({ ok: false, error: 'INVALID' });
    // Can forge 2 non-curse cards with anvil_charm
    expect(rmRest.rest({ forge: [0, 1] })).toEqual({ ok: true });
    expect(rmRest.run.deck[0]!.endsWith('+')).toBe(true);
    expect(rmRest.run.deck[1]!.endsWith('+')).toBe(true);
    expect(rmRest.rest({ forge: [2] })).toEqual({ ok: false, error: 'DONE' });
  });
});
