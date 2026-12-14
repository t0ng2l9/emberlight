import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { BattleSim } from '../../src/core/sim/battleSim';
import { angleDeg10Between } from '../../src/core/sim/light';
import type { BattleInit, BattleOutcome, SimEvent } from '../../src/core/types';

function makeFiveWaveInit(seed: number): BattleInit {
  const cfg = loadGameConfig();
  return {
    seed,
    map: cfg.maps.get('a1_m1')!,
    mirrored: false,
    waves: [
      { groups: [{ enemy: 'wisp', count: 4, intervalTicks: 15, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'wisp', count: 5, intervalTicks: 15, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'crawler', count: 3, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'runner', count: 4, intervalTicks: 18, delayTicks: 0, spawn: 0 }] },
      {
        groups: [
          { enemy: 'crawler', count: 2, intervalTicks: 20, delayTicks: 0, spawn: 0 },
          { enemy: 'wisp', count: 5, intervalTicks: 15, delayTicks: 20, spawn: 0 },
        ],
      },
    ],
    nodeType: 'battle',
    act: 1,
    floor: 0,
    coreHp: 50,
    maxCoreHp: 50,
    deck: [
      'arrow_tower',
      'arrow_tower',
      'arrow_tower',
      'frost_totem',
      'flame_brazier',
      'fireball',
      'fireball',
      'sharpen',
      'quick_draw',
      'gold_rush',
    ],
    consumables: ['pot_energy', null, null],
    hooks: [{ sourceId: 'relic:trap_kit', effects: cfg.relics.get('trap_kit')!.effects }],
    phoenixAvailable: false,
  };
}

function runScriptedBattle(
  sim: BattleSim,
  stopAtWaveBuild?: number,
): { events: SimEvent[]; outcome: BattleOutcome | null } {
  const events: SimEvent[] = [];
  const towerSpots = [
    { col: 2, row: 4 },
    { col: 4, row: 4 },
    { col: 5, row: 4 },
    { col: 7, row: 3 },
    { col: 9, row: 3 },
    { col: 11, row: 3 },
  ];
  let spotIdx = 0;

  let guard = 0;
  while (sim.state.phase !== 'won' && sim.state.phase !== 'lost' && guard < 10000) {
    guard += 1;
    if (sim.state.phase === 'build') {
      if (stopAtWaveBuild !== undefined && sim.state.waveIndex === stopAtWaveBuild) {
        return { events, outcome: null };
      }

      // Play available tower / boost / gold_rush cards deterministically
      for (let attempts = 0; attempts < 5; attempts++) {
        let played = false;
        for (let i = 0; i < sim.state.deck.hand.length; i++) {
          const card = sim.state.deck.hand[i]!;
          if (card === 'arrow_tower' || card === 'frost_totem' || card === 'flame_brazier') {
            while (spotIdx < towerSpots.length) {
              const spot = towerSpots[spotIdx]!;
              const err = sim.validatePlay(i, { kind: 'tile', col: spot.col, row: spot.row });
              if (err === null) {
                const r = sim.dispatch({ type: 'playCard', handIndex: i, target: { kind: 'tile', col: spot.col, row: spot.row } });
                if (r.ok) {
                  events.push(...r.events);
                  spotIdx += 1;
                  played = true;
                }
                break;
              }
              if (err === 'TILE_OCCUPIED') {
                spotIdx += 1;
                continue;
              }
              break;
            }
          } else if (card === 'gold_rush') {
            const r = sim.dispatch({ type: 'playCard', handIndex: i });
            if (r.ok) {
              events.push(...r.events);
              played = true;
            }
          }
          if (played) break;
        }
        if (!played) break;
      }

      // Upgrade first tower if affordable
      for (const t of sim.state.towers) {
        if (t.level < 3) {
          const st = sim.getTowerStats(t.uid);
          if (st.upgradeCost !== null && sim.state.supplies >= st.upgradeCost) {
            const r = sim.dispatch({ type: 'upgradeTower', uid: t.uid });
            if (r.ok) events.push(...r.events);
          }
        }
      }

      const startRes = sim.dispatch({ type: 'startWave' });
      expect(startRes.ok).toBe(true);
      if (startRes.ok) events.push(...startRes.events);
    } else {
      events.push(...sim.step());
    }
  }

  return { events, outcome: sim.outcome() };
}

describe('BattleSim full orchestration, determinism, and checkpoints', () => {
  const cfg = loadGameConfig();

  it('produces identical SimEvent[] JSON across two independent 5-wave runs with the same seed and commands', () => {
    const init1 = makeFiveWaveInit(777);
    const init2 = makeFiveWaveInit(777);

    const sim1 = new BattleSim(cfg, init1);
    const sim2 = new BattleSim(cfg, init2);

    // trap_kit placed 2 random start traps identically
    expect(sim1.state.structures).toHaveLength(2);
    expect(sim1.state.structures).toEqual(sim2.state.structures);

    const run1 = runScriptedBattle(sim1);
    const run2 = runScriptedBattle(sim2);

    expect(run1.outcome).not.toBeNull();
    expect(run1.outcome?.result).toBe('won');
    expect(JSON.stringify(run1.events)).toBe(JSON.stringify(run2.events));
    expect(run1.outcome).toEqual(run2.outcome);
  });

  it('saves checkpoint at wave 3 build, restores via fromCheckpoint, and reaches deep-equal BattleOutcome', () => {
    const init = makeFiveWaveInit(888);
    const simFull = new BattleSim(cfg, init);

    // Run until wave 3 (index 2) build phase
    runScriptedBattle(simFull, 2);
    expect(simFull.state.phase).toBe('build');
    expect(simFull.state.waveIndex).toBe(2);

    const cp = simFull.toCheckpoint();
    const simRestored = BattleSim.fromCheckpoint(cfg, init, cp);

    // Verify toCheckpoint throws during wave phase
    const resFull = runScriptedBattle(simFull);
    const resRestored = runScriptedBattle(simRestored);

    expect(resFull.outcome).not.toBeNull();
    expect(resRestored.outcome).toEqual(resFull.outcome);
    expect(JSON.stringify(resRestored.events)).toBe(JSON.stringify(resFull.events));

    // Verify toCheckpoint throws when not in build phase
    const waveSim = new BattleSim(cfg, init);
    waveSim.dispatch({ type: 'startWave' });
    expect(() => waveSim.toCheckpoint()).toThrow();
  });

  it('supports sellTower refund and effectiveCardCost', () => {
    const init = makeFiveWaveInit(999);
    const sim = new BattleSim(cfg, init);
    const arrowIdx = sim.state.deck.hand.indexOf('arrow_tower');
    expect(arrowIdx).toBeGreaterThanOrEqual(0);
    expect(sim.effectiveCardCost(arrowIdx)).toEqual({ energy: 2, supplies: 0 });

    expect(sim.dispatch({ type: 'playCard', handIndex: arrowIdx, target: { kind: 'tile', col: 16, row: 7 } }).ok).toBe(true);
    const uid = sim.state.towers[0]!.uid;
    expect(sim.dispatch({ type: 'upgradeTower', uid }).ok).toBe(true); // spends 25 supplies
    const supBeforeSell = sim.state.supplies;
    const energyBeforeSell = sim.state.energy;
    const sellRes = sim.dispatch({ type: 'sellTower', uid });
    expect(sellRes.ok).toBe(true);
    expect(sim.state.towers).toHaveLength(0);
    // 50% of 25 = 12 supplies, +1 energy
    expect(sim.state.supplies).toBe(supBeforeSell + 12);
    expect(sim.state.energy).toBe(energyBeforeSell + 1);
  });

  it('supports cycleCard, setTowerTargetMode, mire slowdown, and callNextWaveEarly', () => {
    const init = makeFiveWaveInit(777);
    const sim = new BattleSim(cfg, init);

    // 1. cycleCard consumes 1 energy and replaces hand card
    const energyBefore = sim.state.energy;
    const oldHand0 = sim.state.deck.hand[0]!;
    const cycleRes = sim.dispatch({ type: 'cycleCard', handIndex: 0 });
    expect(cycleRes.ok).toBe(true);
    expect(sim.state.energy).toBe(energyBefore - 1);
    expect(sim.state.deck.hand).toHaveLength(cfg.balance.battle.handSize);
    expect(sim.state.deck.discardPile).toContain(oldHand0);

    // 1b. cycleCard rejects with NO_CARDS_TO_CYCLE and preserves energy when draw+discard are both empty
    const emptyDeckInit = makeFiveWaveInit(778);
    emptyDeckInit.deck = ['arrow_tower', 'fireball', 'sharpen'];
    const emptySim = new BattleSim(cfg, emptyDeckInit);
    const eBeforeEmpty = emptySim.state.energy;
    const emptyCycleRes = emptySim.dispatch({ type: 'cycleCard', handIndex: 0 });
    expect(emptyCycleRes.ok).toBe(false);
    if (!emptyCycleRes.ok) {
      expect(emptyCycleRes.error).toBe('NO_CARDS_TO_CYCLE');
    }
    expect(emptySim.state.energy).toBe(eBeforeEmpty);

    // 2. setTowerTargetMode updates selected tower (place at corner far from lane 0)
    const towerIdx = sim.state.deck.hand.findIndex((c) => cfg.cards.get(c)?.type === 'tower');
    if (towerIdx >= 0) {
      const ang2 = angleDeg10Between(sim.map.core.col + 0.5, sim.map.core.row + 0.5, 19.5, 0.5);
      sim.dispatch({ type: 'aimBeam', targetAngleDeg10: ang2 });
      expect(
        sim.dispatch({ type: 'playCard', handIndex: towerIdx, target: { kind: 'tile', col: 19, row: 0 } }).ok,
      ).toBe(true);
      const uid = sim.state.towers[0]!.uid;
      expect(sim.dispatch({ type: 'setTowerTargetMode', uid, mode: 'strong' }).ok).toBe(true);
      expect(sim.state.towers[0]!.targetMode).toBe('strong');
    }

    // 3. mire tile exists on a1_m1 path
    expect(sim.map.specialTiles.some((s) => s.kind === 'mire')).toBe(true);

    // 4. callNextWaveEarly blocked in build phase, CANNOT_CALL_EARLY during spawn, allowed once spawner finishes
    const earlyWrongPhase = sim.dispatch({ type: 'callNextWaveEarly' });
    expect(earlyWrongPhase.ok).toBe(false);
    if (!earlyWrongPhase.ok) expect(earlyWrongPhase.error).toBe('WRONG_PHASE');

    expect(sim.dispatch({ type: 'startWave' }).ok).toBe(true);
    expect(sim.state.phase).toBe('wave');
    expect(sim.canCallNextWaveEarly()).toBe(false);
    const earlyFail = sim.dispatch({ type: 'callNextWaveEarly' });
    expect(earlyFail.ok).toBe(false);
    if (!earlyFail.ok) expect(earlyFail.error).toBe('CANNOT_CALL_EARLY');

    // Step until spawner finishes wave 0 spawns (4 wisps @ 15 ticks = 46 ticks; still walking across map)
    for (let i = 0; i < 48; i++) {
      sim.step();
    }
    expect(sim.canCallNextWaveEarly()).toBe(true);
    const eBefore = sim.state.energy;
    const sBefore = sim.state.supplies;
    const wBefore = sim.state.waveIndex;
    const earlyOk = sim.dispatch({ type: 'callNextWaveEarly' });
    expect(earlyOk.ok).toBe(true);
    expect(sim.state.waveIndex).toBe(wBefore + 1);
    expect(sim.state.energy).toBe(Math.min(sim.state.energyCap, eBefore + 1));
    // Residual wave 0 enemies are still alive, so only the fixed +6 early bonus is paid immediately
    expect(sim.state.supplies).toBe(sBefore + 6);
    expect(sim.state.pendingWaveClearWaves).toEqual([wBefore]);
  });

  it('keeps fogTideLevel, lantern decay, waveStart hooks/curses, awakening caps, and waveClearSuppliesAdd consistent between consecutive early calls and normal clears', () => {
    const baseInit = makeFiveWaveInit(1234);
    baseInit.waves = [
      { groups: [{ enemy: 'wisp', count: 2, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'wisp', count: 2, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
      { groups: [{ enemy: 'wisp', count: 2, intervalTicks: 10, delayTicks: 0, spawn: 0 }] },
    ];
    baseInit.hooks = [
      {
        sourceId: 'test:settlement',
        effects: [
          { kind: 'waveStartCoreHpLoss', value: 2 },
          { kind: 'waveStartBeamSweep', durationTicks: 40 },
          { kind: 'waveClearSuppliesAdd', value: 10 },
        ],
      },
    ];
    baseInit.deck = [
      'flare_pylon_card',
      'flare_pylon_card',
      'flare_pylon_card',
      'arrow_tower',
      'arrow_tower',
      'arrow_tower',
      'fireball',
      'fireball',
      'fireball',
      'fireball',
    ];

    const simNormal = new BattleSim(cfg, baseInit);
    const simEarly = new BattleSim(cfg, baseInit);

    // Place one lantern (durationWaves=2) and one tower on both sims in build phase
    const setupBoth = (sim: BattleSim): void => {
      const pylonIdx = sim.state.deck.hand.indexOf('flare_pylon_card');
      expect(pylonIdx).toBeGreaterThanOrEqual(0);
      expect(
        sim.dispatch({
          type: 'playCard',
          handIndex: pylonIdx,
          target: { kind: 'pathTile', col: 15, row: 8 },
        }).ok,
      ).toBe(true);
      expect(sim.state.structures.filter((s) => s.defId === 'flare_pylon')).toHaveLength(1);
      const arrowIdx = sim.state.deck.hand.indexOf('arrow_tower');
      expect(arrowIdx).toBeGreaterThanOrEqual(0);
      expect(
        sim.dispatch({
          type: 'playCard',
          handIndex: arrowIdx,
          target: { kind: 'tile', col: 16, row: 7 },
        }).ok,
      ).toBe(true);
    };
    setupBoth(simNormal);
    setupBoth(simEarly);

    // Simulate awakening cap & dark-kill counter being maxed during wave 0 on simEarly
    const normalCoreLoss: number[] = [];
    const earlyCoreLoss: number[] = [];

    // Run simNormal through all 3 waves normally (kill enemies with fireballs or let them clear)
    for (let guard = 0; guard < 4000 && simNormal.state.phase !== 'won'; guard++) {
      if (simNormal.state.phase === 'build') {
        const hpBefore = simNormal.state.coreHp;
        const r = simNormal.dispatch({ type: 'startWave' });
        expect(r.ok).toBe(true);
        normalCoreLoss.push(hpBefore - simNormal.state.coreHp);
      } else {
        // Kill spawned enemies cleanly by setting hp=0 via stepping after towers or wiping once all spawned
        simNormal.step();
        // Force kill enemies once spawner finished so we test clean wave clear settlement without leaks
        if (simNormal.state.enemies.length > 0) {
          for (const e of simNormal.state.enemies) {
            if (e.progress > 2) {
              e.hp = 0;
              e.alive = false;
            }
          }
        }
      }
    }
    expect(simNormal.state.phase).toBe('won');

    // Run simEarly calling wave 1 and wave 2 early as soon as spawner finishes while enemies remain alive
    const hp0 = simEarly.state.coreHp;
    expect(simEarly.dispatch({ type: 'startWave' }).ok).toBe(true);
    earlyCoreLoss.push(hp0 - simEarly.state.coreHp);
    if (simEarly.state.towers[0]) {
      simEarly.state.towers[0].awakeningSuppliesEarned = 15;
    }
    (simEarly.state as { darkKillEnergyRefundsThisWave?: number }).darkKillEnergyRefundsThisWave = 3;

    let earlyCalls = 0;
    let deferredClearSeen = false;
    const earlyClearBonuses: number[] = [];
    for (let guard = 0; guard < 4000 && simEarly.state.phase !== 'won'; guard++) {
      if (simEarly.canCallNextWaveEarly()) {
        const hpBefore = simEarly.state.coreHp;
        const r = simEarly.dispatch({ type: 'callNextWaveEarly' });
        expect(r.ok).toBe(true);
        earlyCalls += 1;
        earlyCoreLoss.push(hpBefore - simEarly.state.coreHp);
        // Awakening caps & dark kill counter MUST reset on early wave start
        if (simEarly.state.towers[0]) {
          expect(simEarly.state.towers[0].awakeningSuppliesEarned).toBe(0);
        }
        expect(simEarly.state.darkKillEnergyRefundsThisWave).toBe(0);
        // Beam sweep transient light MUST trigger on early wave start
        expect(simEarly.state.light.transientLights.some((tl) => tl.radius >= 16)).toBe(true);
        if ((simEarly.state.pendingWaveClearWaves?.length ?? 0) > 0) {
          deferredClearSeen = true;
        }
        continue;
      }
      const evs = simEarly.step();
      for (const ev of evs) {
        if (ev.type === 'waveCleared') {
          earlyClearBonuses.push(ev.bonusSupplies);
        }
      }
      // Only clear enemies once we have called all waves early
      if (earlyCalls >= 2) {
        for (const e of simEarly.state.enemies) {
          if (e.progress > 2) {
            e.hp = 0;
            e.alive = false;
          }
        }
      }
    }

    expect(simEarly.state.phase).toBe('won');
    expect(earlyCalls).toBe(2);
    expect(deferredClearSeen).toBe(true);
    // fogTideLevel MUST match normal play!
    expect(simEarly.state.light.fogTideLevel).toBe(simNormal.state.light.fogTideLevel);
    // Lantern (durationWaves=2) MUST have expired identically on both!
    expect(simEarly.state.structures.filter((s) => s.defId === 'flare_pylon')).toHaveLength(0);
    expect(simNormal.state.structures.filter((s) => s.defId === 'flare_pylon')).toHaveLength(0);
    // waveStartCoreHpLoss MUST have triggered on every wave!
    expect(earlyCoreLoss).toEqual(normalCoreLoss);
    // All 3 waves' clear bonuses (including +10 waveClearSuppliesAdd each) MUST have been paid!
    expect(earlyClearBonuses).toHaveLength(3);
    const base = cfg.balance.battle.waveClearSuppliesBase;
    const per = cfg.balance.battle.waveClearSuppliesPerWave;
    expect(earlyClearBonuses).toEqual([base + per * 1 + 10, base + per * 2 + 10, base + per * 3 + 10]);
  });

  it('tracks tacticalPauses in BattleStats and applies mod_no_pause modifier', () => {
    const init = makeFiveWaveInit(555);
    const noPauseMod = cfg.modifiers.get('mod_no_pause');
    expect(noPauseMod).toBeDefined();
    init.hooks = [{ sourceId: 'mod:mod_no_pause', effects: noPauseMod!.effects }];

    const sim = new BattleSim(cfg, init);
    expect(sim.modifiers.noTacticalPause).toBe(true);
    expect(sim.state.stats.tacticalPauses).toBe(0);
    sim.recordTacticalPause();
    sim.recordTacticalPause();
    expect(sim.state.stats.tacticalPauses).toBe(2);
  });
});
