import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '../../src/core/config/loadConfig';
import { createDefaultProfile } from '../../src/core/meta/profile';
import {
  cardAffinityWeight,
  getTopDeckArchetypes,
  inferCardArchetypes,
} from '../../src/core/run/archetypes';
import { RunManager } from '../../src/core/run/runManager';
import { BattleMap } from '../../src/core/sim/battleMap';
import { BattleSim } from '../../src/core/sim/battleSim';
import { applyDamage, createDefaultBattleModifiers } from '../../src/core/sim/damage';
import { createEnemy, moveEnemy } from '../../src/core/sim/enemies';
import {
  tickEnemyAbilities,
  tryBreakChargeRam,
  tryInterruptChanneling,
} from '../../src/core/sim/enemyAbilities';
import { Rng } from '../../src/core/rng';
import { createStructure, stepTrapsAndBarricades } from '../../src/core/sim/structures';
import type { BattleInit, BattleState, SimEvent } from '../../src/core/types';
import { formatEnemyTooltip, collectWaveThreatLabels } from '../../src/render/battle/enemyLabels';

const cfg = loadGameConfig();
const mapDef = cfg.maps.get('a1_m1')!;
const map = new BattleMap(mapDef, false);

function makeBattleInit(enemyId: string, deck: string[], elite = false): BattleInit {
  return {
    seed: 99123,
    act: 1,
    floor: 2,
    nodeType: elite ? 'elite' : 'battle',
    map: mapDef,
    mirrored: false,
    waves: [
      {
        groups: [
          {
            enemy: enemyId,
            count: 2,
            intervalTicks: 10,
            delayTicks: 0,
            spawn: 0,
            ...(elite ? { elite: { affixes: ['prismatic'] } } : {}),
          },
        ],
      },
    ],
    deck,
    consumables: [null, null, null],
    hooks: [],
    coreHp: 50,
    maxCoreHp: 50,
    phoenixAvailable: false,
  };
}

describe('Phase 2B: 6 Enemy Counterplay Pillars, Interrupt Break, Archetype Anchor & Reroll', () => {
  it('Pillar 1 (hitShield): prism_jelly reduces hit dmg by 80% until 4 layers pop, then micro-stuns', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const jellyDef = cfg.enemies.get('prism_jelly')!;
    const jelly = createEnemy({
      uid: 1,
      def: jellyDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
    });
    expect(jelly.hitShield).toBe(4);
    expect(jelly.hitShieldMax).toBe(4);

    // Huge single-shot 50 damage gets cut to 20% (10) while hitShield is active
    const hit1 = applyDamage({
      base: 50,
      element: 'fire',
      source: 'tower',
      target: jelly,
      targetDef: jellyDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(hit1.total).toBe(10);
    expect(hit1.hitShieldBroken).toBeUndefined();
    expect(jelly.hitShield).toBe(3);

    // 3 more quick hits pop the final layer and trigger brief stagger
    jelly.hp = 200;
    for (let i = 0; i < 2; i++) {
      applyDamage({
        base: 10,
        element: 'physical',
        source: 'tower',
        target: jelly,
        targetDef: jellyDef,
        balance: cfg.balance,
        modifiers: mods,
        coreHp: 50,
        maxCoreHp: 50,
      });
    }
    const popHit = applyDamage({
      base: 10,
      element: 'physical',
      source: 'tower',
      target: jelly,
      targetDef: jellyDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(popHit.hitShieldBroken).toBe(true);
    expect(jelly.hitShield).toBe(0);
    expect(jelly.staggerTicks).toBeGreaterThanOrEqual(10);
  });

  it('Pillar 2 (fogStalker): runner speeds up & gains shield in dark, slows & takes +30% dmg in bright light', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const runnerDef = cfg.enemies.get('runner')!;
    const wolf = createEnemy({
      uid: 2,
      def: runnerDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 2,
    });
    const rng = new Rng(7);

    // In darkness (posLight=0): moves faster and regens shield after 40 ticks
    const darkMove = moveEnemy(wolf, runnerDef, map, 0, 1, [], 1, 0);
    for (let t = 0; t < 40; t++) {
      tickEnemyAbilities(wolf, { enemies: [wolf], towers: [], map, rng, posLight: 0 });
    }
    expect(wolf.shield).toBeGreaterThan(0);

    // Exposed in bright light (posLight=2): emits fogExpose, slows down, and takes +30% damage
    const exposeRes = tickEnemyAbilities(wolf, { enemies: [wolf], towers: [], map, rng, posLight: 2 });
    expect(wolf.litExposed).toBe(true);
    expect(exposeRes.events.some((e) => e.type === 'comboReaction' && e.kind === 'fogExpose')).toBe(true);
    const litMove = moveEnemy(wolf, runnerDef, map, 0, 1, [], 1, 2);
    expect(litMove.moved).toBeLessThan(darkMove.moved * 0.7);

    wolf.shield = 0;
    wolf.hp = 100;
    const dmg = applyDamage({
      base: 20,
      element: 'fire',
      source: 'tower',
      target: wolf,
      targetDef: runnerDef,
      balance: cfg.balance,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(dmg.total).toBe(26); // 20 * 1.3
  });

  it('Pillar 3 & 4 (baseShieldPct + chargeRam): tide_shieldcrab spawns armored+shielded, rams barricades 2.5x, and crashes when trapped', () => {
    const mods = createDefaultBattleModifiers(cfg.balance);
    const crabDef = cfg.enemies.get('tide_shieldcrab')!;
    const crab = createEnemy({
      uid: 3,
      def: crabDef,
      config: cfg,
      map,
      actIndex: 1,
      floor: 1,
      waveIndex: 0,
      pathIndex: 0,
      progress: 3,
    });
    expect(crab.shield).toBe(Math.round(crab.maxHp * 0.45));
    expect(crab.armor).toBe(6);

    // Barricade takes 2.5x ram damage when crab is unbroken
    const bar = createStructure(10, cfg.structures.get('wood_barricade')!, { col: 3, row: 5 }, mods, 1);
    bar.intervalIn = 1;
    crab.blockedBy = bar.uid;
    const hpBefore = bar.hp;
    stepTrapsAndBarricades({
      config: cfg,
      structures: [bar],
      enemies: [crab],
      map,
      modifiers: mods,
      coreHp: 50,
      maxCoreHp: 50,
    });
    expect(hpBefore - bar.hp).toBe(Math.round(crabDef.attack * 2.5));

    // Crashing chargeRam stuns for 30 ticks and applies +35% vulnerability
    const evs: SimEvent[] = [];
    expect(tryBreakChargeRam(crab, evs)).toBe(true);
    expect(crab.ramBroken).toBe(true);
    expect(crab.staggerTicks).toBe(30);
    expect(crab.staggerVulnMul).toBeCloseTo(1.35, 3);
    expect(evs.some((e) => e.type === 'comboReaction' && e.kind === 'ramCrash')).toBe(true);
  });

  it('Pillar 5 & 6 (backlineAnchor + 2.5s interruptible channeling -> Stagger Break +40% vuln)', () => {
    const priestDef = cfg.enemies.get('eclipse_priest')!;
    const priest = createEnemy({
      uid: 4,
      def: priestDef,
      config: cfg,
      map,
      actIndex: 4,
      floor: 0,
      waveIndex: 0,
      pathIndex: 0,
      progress: 4,
    });
    const rng = new Rng(12);

    // Advance 70 ticks into its 110-tick backlineAnchor cooldown -> enters 50-tick (2.5s) channeling window!
    for (let t = 0; t < 70; t++) {
      tickEnemyAbilities(priest, { enemies: [priest], towers: [], map, rng });
    }
    expect(priest.channeling).toBeDefined();
    expect(priest.channeling!.abilityKind).toBe('backlineAnchor');
    expect(priest.channeling!.ticksLeft).toBe(40);

    // Tooltip & wave threat labels reflect the new counterplay abilities
    const tip = formatEnemyTooltip(priest, cfg);
    expect(tip.body).toContain('蓄力可打断');
    const waveThreats = collectWaveThreatLabels(
      {
        groups: [
          { enemy: 'prism_jelly', count: 2, intervalTicks: 20, delayTicks: 0, spawn: 0 },
          { enemy: 'tide_shieldcrab', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 },
          { enemy: 'runner', count: 2, intervalTicks: 20, delayTicks: 0, spawn: 0 },
          { enemy: 'eclipse_priest', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 },
        ],
      },
      cfg,
    );
    expect(waveThreats).toContain('棱镜次盾·速射破');
    expect(waveThreats).toContain('冲锋·陷阱/冰控破');
    expect(waveThreats).toContain('潜行·照光破');
    expect(waveThreats).toContain('后排护阵·可打断');

    // Interrupting cancels the channel, resets timer, stuns 40 ticks (2.0s), and applies +40% vuln!
    const evs: SimEvent[] = [];
    expect(tryInterruptChanneling(priest, evs)).toBe(true);
    expect(priest.channeling).toBeUndefined();
    expect(priest.staggerTicks).toBe(40);
    expect(priest.staggerVulnMul).toBeCloseTo(1.4, 3);
    expect(priest.abilityTimers[0]).toBe(0);
    expect(evs.some((e) => e.type === 'comboReaction' && e.kind === 'staggerBreak')).toBe(true);

    // Real BattleSim spell cast interrupts a channeling enemy
    const sim = new BattleSim(cfg, makeBattleInit('eclipse_priest', ['spark_bolt', 'fireball', 'arrow_tower', 'frost_nova', 'sharpen']));
    const st = sim.state as unknown as BattleState;
    st.energy = 10;
    st.deck.hand = ['spark_bolt'];
    sim.dispatch({ type: 'startWave' });
    for (let i = 0; i < 85; i++) {
      for (const e of st.enemies) {
        if (e.alive) {
          e.progress = 2;
          e.pos = { x: 10, y: 5 };
          e.hp = 500;
        }
      }
      sim.step();
    }
    const chEnemy = st.enemies.find((e) => e.alive && e.channeling !== undefined);
    expect(chEnemy).toBeDefined();
    const cast = sim.dispatch({
      type: 'playCard',
      handIndex: 0,
      target: { kind: 'point', x: chEnemy!.pos.x, y: chEnemy!.pos.y },
    });
    expect(cast.ok).toBe(true);
    if (cast.ok) {
      expect(cast.events.some((e) => e.type === 'comboReaction' && e.kind === 'staggerBreak')).toBe(true);
    }
    expect(chEnemy!.channeling).toBeUndefined();
    expect(chEnemy!.staggerTicks).toBeGreaterThanOrEqual(40);
  });

  it('Archetype Anchor (Floor 0), 1.6x Deck Affinity, Deterministic Anti-SL Reroll & Act 1 3-Pick-1 Core Relic Treasure', () => {
    const profile = createDefaultProfile(cfg, 1_700_000_000_000);
    profile.account.level = 20;
    profile.unlocks = cfg.unlocks.flatMap((u) => u.tokens);

    // 1. Affinity scoring & 1.6x weighting
    const burnDeck = ['flame_brazier', 'fireball', 'thermal_core', 'combust_surge'];
    const topArch = getTopDeckArchetypes(burnDeck, [{ id: 'ash_fuse' }], cfg);
    expect(topArch[0]).toBe('burn');
    expect(cardAffinityWeight(cfg.cards.get('combust_surge')!, topArch, cfg)).toBe(1.6);
    expect(cardAffinityWeight(cfg.cards.get('spike_trap')!, topArch, cfg)).toBe(1.0);

    // 2. Floor 0 soft archetype anchor + deterministic reward reroll (1st free, 2nd 15 embers, max 2)
    const makeRun = () =>
      RunManager.newRun(cfg, profile, {
        keeper: 'lamplighter',
        ascension: 0,
        mode: 'standard',
        modifiers: [],
        seed: 7777,
        useAltRelic: false,
        now: 1_700_000_000_000,
      });

    const rm1 = new RunManager(cfg, profile, makeRun());
    const firstNode = rm1.availableNodes()[0]!;
    rm1.enterNode(firstNode.id);
    rm1.applyBattleOutcome({
      result: 'won',
      coreHp: 45,
      consumables: [null, null, null],
      phoenixUsed: false,
      embersPenalty: 0,
      killedBy: null,
      enemiesSeen: ['wisp'],
      stats: {
        ticks: 100,
        kills: 5,
        leaks: 0,
        cardsPlayed: 3,
        spellsPlayed: 1,
        towerCardsPlayed: 2,
        suppliesEarned: 20,
        maxSupplies: 40,
        energySpent: 5,
        wavesCleared: 3,
        maxHit: 30,
        maxChargeReached: 0,
        maxHexOnEnemy: 0,
        barricadeDamageTaken: 0,
        damageByTower: {},
        damageBySpell: 30,
        damageByStructure: 0,
        coreDamageTaken: 0,
      },
    });
    expect(rm1.run.pending?.kind).toBe('reward');
    const rew = rm1.run.pending!;
    if (rew.kind !== 'reward') throw new Error('expected reward');
    expect(rew.isAnchorReward).toBe(true);
    expect(rew.cards.length).toBe(3);
    // Floor 0 anchor cards span distinct archetypes
    const primaryArchs = new Set(
      rew.cards.map((c) => {
        const def = cfg.cards.get(c.endsWith('+') ? c.slice(0, -1) : c)!;
        return inferCardArchetypes(def, cfg)[0];
      }),
    );
    expect(primaryArchs.size).toBeGreaterThanOrEqual(2);

    // Reroll #1 is FREE (0 embers) and deterministic
    const cardsBefore = [...rew.cards];
    const embersBefore = rm1.run.embers;
    expect(rm1.getRewardRerollCost()).toBe(0);
    const rr1 = rm1.rerollRewardCards();
    expect(rr1.ok).toBe(true);
    expect(rm1.run.embers).toBe(embersBefore);
    const cardsAfter1 = [...(rm1.run.pending as Extract<typeof rew, { kind: 'reward' }>).cards];
    expect(cardsAfter1).not.toEqual(cardsBefore);

    // Reroll #2 costs 15 embers; Reroll #3 blocked by MAX_REROLLS
    expect(rm1.getRewardRerollCost()).toBe(15);
    const rr2 = rm1.rerollRewardCards();
    expect(rr2.ok).toBe(true);
    expect(rm1.run.embers).toBe(embersBefore - 15);
    expect(rm1.getRewardRerollCost()).toBeNull();
    expect(rm1.rerollRewardCards().ok).toBe(false);

    // Identical seed produces bit-for-bit identical reroll #1 (anti-S/L determinism!)
    const rm2 = new RunManager(cfg, profile, makeRun());
    rm2.enterNode(rm2.availableNodes()[0]!.id);
    rm2.applyBattleOutcome({
      result: 'won',
      coreHp: 45,
      consumables: [null, null, null],
      phoenixUsed: false,
      embersPenalty: 0,
      killedBy: null,
      enemiesSeen: ['wisp'],
      stats: {
        ticks: 100,
        kills: 5,
        leaks: 0,
        cardsPlayed: 3,
        spellsPlayed: 1,
        towerCardsPlayed: 2,
        suppliesEarned: 20,
        maxSupplies: 40,
        energySpent: 5,
        wavesCleared: 3,
        maxHit: 30,
        maxChargeReached: 0,
        maxHexOnEnemy: 0,
        barricadeDamageTaken: 0,
        damageByTower: {},
        damageBySpell: 30,
        damageByStructure: 0,
        coreDamageTaken: 0,
      },
    });
    rm2.rerollRewardCards();
    expect((rm2.run.pending as Extract<typeof rew, { kind: 'reward' }>).cards).toEqual(cardsAfter1);

    // 3. Act 1 Treasure offers 3-pick-1 rule-bending engine relic choice!
    const trRun = makeRun();
    const trNode = trRun.map.nodes.find((n) => n.type === 'treasure')!;
    expect(trNode).toBeDefined();
    // Jump directly to treasure via entering floor-by-floor or direct RunManager helper
    trRun.position = trRun.map.nodes.find((n) => n.next.includes(trNode.id))!.id;
    const rmTr = new RunManager(cfg, profile, trRun);
    const ent = rmTr.enterNode(trNode.id);
    expect(ent.ok).toBe(true);
    if (ent.ok && ent.pending.kind === 'treasure') {
      expect(ent.pending.relicChoices?.length).toBe(3);
      const chosenSecond = ent.pending.relicChoices![1]!;
      rmTr.claimTreasure(1);
      expect(rmTr.run.relics.some((r) => r.id === chosenSecond)).toBe(true);
    }
  });
});
