import { describe, expect, it } from 'vitest';
import { pickAwakeningBranch, playBattle } from '../../src/core/bot/battleBot';
import {
  createFullUnlockProfile,
  getAllKeepersUnlockLevel,
  getKeeperUnlockLevel,
  xpForAccountLevel,
} from '../../src/core/bot/pacing';
import { pickBestTreasureChoice } from '../../src/core/bot/runBot';
import { loadGameConfig, resolveCard } from '../../src/core/config/loadConfig';
import { createDefaultProfile } from '../../src/core/meta/profile';
import { accountLevelFromXp } from '../../src/core/meta/progression';
import { Rng } from '../../src/core/rng';
import {
  inferCardArchetypes,
  inferRelicArchetypes,
  pickAnchorCards,
  pickCoreEngineRelicChoices,
} from '../../src/core/run/archetypes';
import { computeRunModifiers } from '../../src/core/run/runHooks';
import { RunManager } from '../../src/core/run/runManager';
import {
  getUnlockedAvailableRelics,
  getUnlockedRewardCardPool,
} from '../../src/core/run/runState';
import { generateTreasure } from '../../src/core/run/treasure';
import { sanitizeProfile } from '../../src/core/save/sanitize';
import { SaveManager } from '../../src/core/save/saveManager';
import { MemoryStorageAdapter } from '../../src/core/save/storage';
import { BattleSim } from '../../src/core/sim/battleSim';
import { createEnemy } from '../../src/core/sim/enemies';
import type {
  BattleInit,
  BattleState,
  CardDef,
  CardInstance,
  KeeperId,
  RelicDef,
  TowerState,
} from '../../src/core/types';

function makeBattleSim(hand: CardInstance[], opts?: Partial<BattleInit>): BattleSim {
  const cfg = loadGameConfig();
  const init: BattleInit = {
    seed: opts?.seed ?? 77,
    map: opts?.map ?? cfg.maps.get('a1_m1')!,
    mirrored: false,
    waves: opts?.waves ?? [
      { groups: [{ enemy: 'crawler', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
    ],
    nodeType: opts?.nodeType ?? 'battle',
    act: 1,
    floor: 0,
    coreHp: 50,
    maxCoreHp: 50,
    deck: [...hand],
    consumables: [null, null, null],
    hooks: opts?.hooks ?? [],
    phoenixAvailable: false,
  };
  const sim = new BattleSim(cfg, init);
  const state = sim.state as BattleState;
  state.deck.hand = [...hand];
  state.deck.drawPile = [];
  state.deck.discardPile = [];
  state.deck.exhausted = [];
  state.energy = 10;
  state.supplies = 100;
  return sim;
}

describe('Run Economy, Data & Telemetry Audit Fixes', () => {
  const cfg = loadGameConfig();
  const fullProfile = createFullUnlockProfile(cfg);
  const freshProfile = createDefaultProfile(cfg, 1_700_000_000_000);

  describe('[P0-5] Act 1 Engine Relic Pool Purification & Relic Descriptions', () => {
    it('moves plague_lantern to mistweaver, resonance_coil to stormcaller, keeps recoil_winch neutral, and syncs relic descriptions', () => {
      const plague = cfg.relics.get('plague_lantern')!;
      const resonance = cfg.relics.get('resonance_coil')!;
      const recoil = cfg.relics.get('recoil_winch')!;
      const quench = cfg.relics.get('quench_prism')!;
      const ash = cfg.relics.get('ash_fuse')!;
      const staticRing = cfg.relics.get('static_ring')!;
      const pyre = cfg.relics.get('eternal_pyre')!;

      expect(plague.pool).toBe('mistweaver');
      expect(resonance.pool).toBe('stormcaller');
      expect(resonance.description).toContain('每波限3次');
      expect(recoil.pool).toBe('neutral');
      expect(recoil.description).toContain('路障受击时');
      expect(recoil.description).toContain('至多2个陷阱');
      expect(recoil.description).toContain('75%伤害');
      expect(quench.description).toContain('单塔每1秒限1次');
      expect(ash.description).toContain('单次连锁至多+3');
      expect(staticRing.description).toContain('+25%伤且攻速加快');
      expect(pyre.description).toContain('每叠满5层触发爆燃');
    });

    it('never leaks plague_lantern to non-Mistweaver or resonance_coil to non-Stormcaller across 50 Act 1 Treasure seeds', () => {
      const keepers: KeeperId[] = ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'];
      for (const keeper of keepers) {
        for (let seed = 1; seed <= 50; seed++) {
          const run = RunManager.newRun(cfg, fullProfile, {
            keeper,
            ascension: 0,
            mode: 'standard',
            modifiers: [],
            seed,
            useAltRelic: false,
            now: 1_700_000_000_000,
          });
          const runMods = computeRunModifiers(cfg, run);
          const treasure = generateTreasure(cfg, fullProfile, run, runMods, 'a1f2c0');
          const offered = treasure.relicChoices ?? [treasure.relic];
          expect(offered.length).toBe(3);
          if (keeper !== 'mistweaver') {
            expect(offered).not.toContain('plague_lantern');
          }
          if (keeper !== 'stormcaller') {
            expect(offered).not.toContain('resonance_coil');
          }
        }
      }
    });

    it('pickCoreEngineRelicChoices filters out archetype-tagged relics with zero matching cards in keeper + neutral pool', () => {
      const syntheticHexRelic: RelicDef = {
        id: 'synthetic_neutral_hex_engine',
        name: '测试咒印遗物',
        description: '测试用',
        rarity: 'uncommon',
        tag: 'rule',
        pool: 'neutral',
        effects: [{ kind: 'plagueLantern', radiusMul: 2, waveDamage: 14 }],
        iconFrame: 0,
        unlock: { type: 'default' },
      };
      const syntheticChargeRelic: RelicDef = {
        id: 'synthetic_neutral_charge_engine',
        name: '测试充能遗物',
        description: '测试用',
        rarity: 'rare',
        tag: 'rule',
        pool: 'neutral',
        effects: [
          { kind: 'resonanceCoil', chargeThreshold: 4, energyGain: 1, grantCard: 'charge_cell' },
        ],
        iconFrame: 1,
        unlock: { type: 'default' },
      };

      const lampRun = RunManager.newRun(cfg, fullProfile, {
        keeper: 'lamplighter',
        ascension: 0,
        mode: 'standard',
        modifiers: [],
        seed: 10,
        useAltRelic: false,
        now: 1_700_000_000_000,
      });
      const lampPool = [
        syntheticHexRelic,
        syntheticChargeRelic,
        ...getUnlockedAvailableRelics(
          fullProfile,
          cfg,
          'lamplighter',
          'standard',
          new Set(lampRun.relics.map((r) => r.id)),
        ),
      ];
      const lampCards = getUnlockedRewardCardPool(fullProfile, cfg, 'lamplighter', 'standard');

      for (let seed = 1; seed <= 25; seed++) {
        const picked = pickCoreEngineRelicChoices(
          lampPool,
          lampRun.deck,
          lampRun.relics,
          3,
          new Rng(seed),
          cfg,
          'lamplighter',
          lampCards,
        );
        const ids = picked.map((r) => r.id);
        expect(ids).not.toContain('synthetic_neutral_hex_engine');
        expect(ids).not.toContain('synthetic_neutral_charge_engine');
      }

      // Meanwhile Mistweaver DOES have hex cards, so syntheticHexRelic is valid for Mistweaver
      const mistRun = RunManager.newRun(cfg, fullProfile, {
        keeper: 'mistweaver',
        ascension: 0,
        mode: 'standard',
        modifiers: [],
        seed: 10,
        useAltRelic: false,
        now: 1_700_000_000_000,
      });
      const mistCards = getUnlockedRewardCardPool(fullProfile, cfg, 'mistweaver', 'standard');
      const mistPicked = pickCoreEngineRelicChoices(
        [syntheticHexRelic, syntheticChargeRelic],
        mistRun.deck,
        mistRun.relics,
        2,
        new Rng(1),
        cfg,
        'mistweaver',
        mistCards,
      );
      expect(mistPicked.map((r) => r.id)).toEqual(['synthetic_neutral_hex_engine']);
    });
  });

  describe('[P1-4] Archetype Inference, Floor 0 Anchor & Card Data Fixes', () => {
    it('infers archetypes for singleTarget, suppliesFromHex, timedStrike, battlePower, and excludes lantern from trap', () => {
      expect(inferCardArchetypes(cfg.cards.get('spark_bolt')!, cfg)).toContain('shock');
      expect(inferCardArchetypes(cfg.cards.get('hex_bolt')!, cfg)).toContain('hex');
      expect(inferCardArchetypes(cfg.cards.get('doom_mark')!, cfg)).toContain('hex');
      expect(inferCardArchetypes(cfg.cards.get('hex_harvest')!, cfg)).toContain('hex');

      // battlePower cards inspect config.powers
      expect(inferCardArchetypes(cfg.cards.get('blaze_furnace')!, cfg)).toContain('burn');
      expect(inferCardArchetypes(cfg.cards.get('storm_conduit')!, cfg)).toContain('charge');
      const hexRitualTags = inferCardArchetypes(cfg.cards.get('hex_ritual')!, cfg);
      expect(hexRitualTags).toContain('hex');
      expect(hexRitualTags).toContain('trap');
      expect(inferCardArchetypes(cfg.cards.get('bastion_oath')!, cfg)).toContain('trap');

      // Synthetic battlePower cards for static_field & mist_veil + timedStrike
      const staticFieldCard: CardDef = {
        ...cfg.cards.get('storm_conduit')!,
        id: 'test_static_field',
        effects: [{ kind: 'battlePower', powerId: 'static_field' }],
      };
      expect(inferCardArchetypes(staticFieldCard, cfg)).toContain('shock');

      const mistVeilCard: CardDef = {
        ...cfg.cards.get('hex_ritual')!,
        id: 'test_mist_veil',
        effects: [{ kind: 'battlePower', powerId: 'mist_veil' }],
      };
      expect(inferCardArchetypes(mistVeilCard, cfg)).toEqual(expect.arrayContaining(['chill', 'hex']));

      const timedStrikeCard: CardDef = {
        ...cfg.cards.get('fireball')!,
        id: 'test_timed_strike',
        effects: [
          { kind: 'timedStrike', everyTicks: 20, durationTicks: 100, damage: 10, element: 'lightning' },
        ],
      };
      expect(inferCardArchetypes(timedStrikeCard, cfg)).toContain('shock');

      // flare_pylon_card builds a lantern (NOT a trap!)
      expect(inferCardArchetypes(cfg.cards.get('flare_pylon_card')!, cfg)).not.toContain('trap');
    });

    it('infers relic archetypes for burnNoExpire, unlimitedBurn, and recurses into trigger.effects', () => {
      expect(inferRelicArchetypes(cfg.relics.get('everburning_coal')!, cfg)).toContain('burn');
      expect(inferRelicArchetypes(cfg.relics.get('eternal_pyre')!, cfg)).toContain('burn');
      expect(inferRelicArchetypes(cfg.relics.get('storm_crown')!, cfg)).toContain('charge');
      const curseIdolTags = inferRelicArchetypes(cfg.relics.get('curse_idol')!, cfg);
      expect(curseIdolTags).toContain('hex');
      expect(curseIdolTags).toContain('trap');
    });

    it('Floor 0 pickAnchorCards never offers dead payoff spells and avoids >=2 starter duplicates when alternatives exist', () => {
      const keepers: KeeperId[] = ['lamplighter', 'stormcaller', 'mistweaver', 'ironwarden'];
      for (const profile of [freshProfile, fullProfile]) {
        for (const keeper of keepers) {
          const cardPool = getUnlockedRewardCardPool(profile, cfg, keeper, 'standard');
          const keeperDef = cfg.keepers.get(keeper)!;
          const starterHasTrap = keeperDef.starterDeck.some((e) =>
            cfg.cards
              .get(e.card)
              ?.effects.some(
                (ef) =>
                  ef.kind === 'buildStructure' &&
                  cfg.structures.get(ef.structureId)?.kind === 'trap',
              ),
          );
          const starterHasBarricade = keeperDef.starterDeck.some((e) =>
            cfg.cards
              .get(e.card)
              ?.effects.some(
                (ef) =>
                  ef.kind === 'buildStructure' &&
                  cfg.structures.get(ef.structureId)?.kind === 'barricade',
              ),
          );

          for (let seed = 1; seed <= 40; seed++) {
            const picks = pickAnchorCards(cardPool, keeper, 3, new Rng(seed), cfg);
            expect(picks).toHaveLength(3);
            expect(new Set(picks.map((c) => c.id)).size).toBe(3);

            for (const c of picks) {
              if (!starterHasTrap) {
                expect(
                  c.effects.some(
                    (e) => e.kind === 'detonateAllTraps' || e.kind === 'trapRecharge',
                  ),
                ).toBe(false);
              }
              if (!starterHasBarricade) {
                expect(
                  c.effects.some(
                    (e) => e.kind === 'barricadeHeal' || e.kind === 'barricadeInvuln',
                  ),
                ).toBe(false);
              }
            }

            // In fullProfile every keeper has alternative anchor options so >=2 starter copies should be avoided
            if (profile === fullProfile) {
              const dupStarterIds = new Set(
                keeperDef.starterDeck.filter((e) => e.count >= 2).map((e) => e.card),
              );
              for (const c of picks) {
                expect(dupStarterIds.has(c.id)).toBe(false);
              }
            }
          }
        }
      }
    });

    it('verifies card data fixes: tactical_shift exhaust, lighthouse_beam buff, thermal_blast cost 1, push_gust common', () => {
      const tsBase = resolveCard(cfg, 'tactical_shift');
      const tsUpg = resolveCard(cfg, 'tactical_shift+');
      expect(tsBase.exhaust).toBe(true);
      expect(tsBase.description).toContain('消耗');
      expect(tsUpg.cost).toBe(0);
      expect(tsUpg.exhaust).toBe(true);
      expect(tsUpg.description).toContain('消耗');

      const lbBase = resolveCard(cfg, 'lighthouse_beam');
      const lbUpg = resolveCard(cfg, 'lighthouse_beam+');
      expect(lbBase.cost).toBe(2);
      expect(lbBase.effects).toEqual([
        { kind: 'focusBeam', durationTicks: 160, damageMul: 1.75 },
        { kind: 'sweepBeam', damage: 24, element: 'fire' },
      ]);
      expect(lbUpg.cost).toBe(1);
      expect(lbUpg.effects).toEqual([
        { kind: 'focusBeam', durationTicks: 200, damageMul: 1.9 },
        { kind: 'sweepBeam', damage: 34, element: 'fire' },
      ]);

      const tbBase = resolveCard(cfg, 'thermal_blast');
      const tbUpg = resolveCard(cfg, 'thermal_blast+');
      expect(tbBase.cost).toBe(1);
      expect(tbBase.effects[0]).toEqual({
        kind: 'damageStatused',
        damage: 24,
        element: 'fire',
        status: 'chill',
      });
      expect(tbUpg.effects[0]).toEqual({
        kind: 'damageStatused',
        damage: 32,
        element: 'fire',
        status: 'chill',
      });

      const pushGust = cfg.cards.get('push_gust')!;
      expect(pushGust.rarity).toBe('common');
      const mistPoolIds = getUnlockedRewardCardPool(freshProfile, cfg, 'mistweaver', 'standard').map(
        (c) => c.id,
      );
      expect(mistPoolIds).toContain('push_gust');
    });

    it('radiant_ram illuminates and damages BEFORE pushing enemies out of radius', () => {
      const rrBase = resolveCard(cfg, 'radiant_ram');
      const rrUpg = resolveCard(cfg, 'radiant_ram+');
      expect(rrBase.effects.map((e) => e.kind)).toEqual([
        'illuminateArea',
        'areaDamage',
        'pushBack',
      ]);
      expect(rrUpg.effects.map((e) => e.kind)).toEqual([
        'illuminateArea',
        'areaDamage',
        'pushBack',
      ]);

      // Enemy placed near the outer edge of radius 2.2 in total darkness:
      // With [illuminateArea, areaDamage, pushBack], enemy MUST take full bright-light damage AND get pushed back!
      const sim = makeBattleSim(['radiant_ram']);
      const state = sim.state as BattleState;
      state.light.grid.fill(0); // Complete darkness initially
      const enemy = createEnemy({
        uid: 500,
        def: cfg.enemies.get('crawler')!,
        config: cfg,
        map: sim.map,
        actIndex: 1,
        floor: 0,
        waveIndex: 0,
        pathIndex: 0,
        progress: 4.0,
      });
      enemy.hp = 200;
      enemy.maxHp = 200;
      state.enemies.push(enemy);

      // Cast 1.5 tiles ahead of enemy (within 2.2 radius before push, outside 2.2 radius after 1.8 pushBack!)
      const castX = enemy.pos.x + 1.5;
      const castY = enemy.pos.y;
      const progBefore = enemy.progress;
      const hpBefore = enemy.hp;
      const res = sim.dispatch({
        type: 'playCard',
        handIndex: 0,
        target: { kind: 'point', x: castX, y: castY },
      });
      expect(res.ok).toBe(true);
      expect(enemy.hp).toBeLessThan(hpBefore); // Damaged BEFORE push!
      // Bright light (litMul = 1.25) on 26 dmg vs crawler armor 2 -> (26 - 2) * 1.25 = 30
      expect(hpBefore - enemy.hp).toBeGreaterThanOrEqual(28);
      expect(enemy.progress).toBeLessThan(progBefore - 1.5);
    });

    it('shock_burst illuminates via sweepBeam BEFORE damageStatused lands', () => {
      const sbBase = resolveCard(cfg, 'shock_burst');
      const sbUpg = resolveCard(cfg, 'shock_burst+');
      expect(sbBase.effects.map((e) => e.kind)).toEqual(['sweepBeam', 'damageStatused']);
      expect(sbUpg.effects.map((e) => e.kind)).toEqual(['sweepBeam', 'damageStatused']);

      const sim = makeBattleSim(['shock_burst']);
      const state = sim.state as BattleState;
      state.light.grid.fill(0); // Complete darkness before cast
      const enemy = createEnemy({
        uid: 501,
        def: cfg.enemies.get('crawler')!,
        config: cfg,
        map: sim.map,
        actIndex: 1,
        floor: 0,
        waveIndex: 0,
        pathIndex: 0,
        progress: 2.0,
      });
      enemy.hp = 300;
      enemy.maxHp = 300;
      enemy.shockTicks = 60;
      state.enemies.push(enemy);

      const hpBefore = enemy.hp;
      const res = sim.dispatch({ type: 'playCard', handIndex: 0 });
      expect(res.ok).toBe(true);
      // Both sweepBeam (10) AND damageStatused (34) land in bright light (x1.25) with shock (x1.25):
      // sweepBeam ~ 10*1.25*1.25 = 16, damageStatused ~ 34*1.25*1.25 = 53 => total >= 65
      expect(hpBefore - enemy.hp).toBeGreaterThanOrEqual(65);
    });
  });

  describe('[P2-3] Save Sanitization Preserving 0.5x Default Speed', () => {
    it('preserves 0.5, 1, and 2 defaultSpeed and clamps invalid values to 1', () => {
      for (const speed of [0.5, 1, 2] as const) {
        const p = createDefaultProfile(cfg, 1000);
        p.settings.defaultSpeed = speed;
        const sanitized = sanitizeProfile(p, cfg, 2000);
        expect(sanitized.settings.defaultSpeed).toBe(speed);
      }

      const bad = createDefaultProfile(cfg, 1000);
      (bad.settings as { defaultSpeed: number }).defaultSpeed = 3;
      expect(sanitizeProfile(bad, cfg, 2000).settings.defaultSpeed).toBe(1);

      // SaveManager save + load roundtrip preserves 0.5x
      const storage = new MemoryStorageAdapter();
      const saveMgr = new SaveManager(storage, cfg, () => 5000);
      const p05 = createDefaultProfile(cfg, 5000);
      p05.settings.defaultSpeed = 0.5;
      saveMgr.save(p05);
      const loaded = saveMgr.load();
      expect(loaded.recovered).toBe('none');
      expect(loaded.data.settings.defaultSpeed).toBe(0.5);
    });
  });

  describe('[P2-1] Headless Bot & Pacing Script Accuracy', () => {
    it('battleBot does not waste combustAll/shatterFrozen/detonateAllTraps/sweepBeam in build phase or without valid targets', () => {
      const sim2 = makeBattleSim(['arrow_tower', 'combust_surge', 'shatter_wave', 'chain_detonate', 'beam_sweep'], {
        waves: [
          { groups: [{ enemy: 'crawler', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
        ],
      });
      const st2 = sim2.state as BattleState;
      st2.light.grid.fill(2);
      st2.deck.hand = ['arrow_tower', 'combust_surge', 'shatter_wave', 'chain_detonate'];
      const outcome = playBattle(sim2, 'greedy', 'lamplighter');
      expect(outcome.result).toBe('won');
      // Because there was never any burn, chill, or trap placed, none of the 3 conditional combo spells should have been wasted!
      expect(sim2.state.deck.hand).toContain('combust_surge');
      expect(sim2.state.deck.hand).toContain('shatter_wave');
      expect(sim2.state.deck.hand).toContain('chain_detonate');

      // Also verify sweepBeam is NOT cast in build phase (when delayTicks > 0 and no enemies exist yet, spell stays in hand until enemies spawn)
      const sim3 = makeBattleSim(['beam_sweep', 'lighthouse_beam'], {
        waves: [
          { groups: [{ enemy: 'crawler', count: 1, intervalTicks: 20, delayTicks: 0, spawn: 0 }] },
        ],
      });
      const st3 = sim3.state as BattleState;
      st3.light.grid.fill(2);
      st3.deck.hand = ['beam_sweep'];
      const out3 = playBattle(sim3, 'greedy', 'lamplighter');
      expect(out3.result).toBe('won');
      // beam_sweep was held through build phase and cast during wave phase when the enemy spawned, killing it!
      expect(out3.stats.damageBySpell).toBeGreaterThan(0);
    });

    it('battleBot pickAwakeningBranch chooses smart A/B branches based on board state', () => {
      const sim = makeBattleSim(['arrow_tower']);
      const state = sim.state as BattleState;
      const makeTower = (uid: number, defId: string, level: 1 | 2 | 3 = 2): TowerState => ({
        uid,
        defId,
        tile: { col: 1 + uid, row: 1 },
        level,
        cooldown: 0,
        boosts: [],
        suppliesInvested: 0,
        disabledTicks: 0,
        killGrowth: 0,
        stats: { damage: 0, kills: 0 },
      });

      const t1 = makeTower(1, 'arrow_tower');
      const t2 = makeTower(2, 'frost_totem');
      const t3 = makeTower(3, 'ballista_tower');
      state.towers.push(t1, t2, t3);

      // Early wave with <5 towers -> arrow_tower picks B (arrow_volley economy/multi)
      expect(pickAwakeningBranch(sim, cfg, 'lamplighter', t1)).toBe('B');
      // >=3 towers -> frost_totem picks B (frost_shatter team damage amp)
      expect(pickAwakeningBranch(sim, cfg, 'lamplighter', t2)).toBe('B');
      // No barricade -> ballista_tower picks A (ballista_sky)
      expect(pickAwakeningBranch(sim, cfg, 'ironwarden', t3)).toBe('A');
      // Add a barricade -> ballista_tower picks B (ballista_stake x2 blocked dmg)
      state.structures.push({
        uid: 10,
        defId: 'wood_barricade',
        tile: { col: 3, row: 5 },
        charges: 0,
        remainingTicks: 0,
        intervalIn: 20,
        hp: 56,
        maxHp: 56,
        invulnTicks: 0,
        triggeredUids: [],
      });
      expect(pickAwakeningBranch(sim, cfg, 'ironwarden', t3)).toBe('B');
    });

    it('runBot pickBestTreasureChoice picks archetype-matching core engine relic instead of blindly picking index 0', () => {
      const stormRun = RunManager.newRun(cfg, fullProfile, {
        keeper: 'stormcaller',
        ascension: 0,
        mode: 'standard',
        modifiers: [],
        seed: 42,
        useAltRelic: false,
        now: 1_700_000_000_000,
      });
      // Stormcaller starter deck has charge + shock; index 0 is generic stat spyglass, index 2 is resonance_coil
      const chosenIdx = pickBestTreasureChoice(cfg, stormRun, [
        'spyglass',
        'recoil_winch',
        'resonance_coil',
      ]);
      expect(chosenIdx).toBe(2);

      // Mistweaver starter deck has hex + trap; index 1 is plague_lantern
      const mistRun = RunManager.newRun(cfg, fullProfile, {
        keeper: 'mistweaver',
        ascension: 0,
        mode: 'standard',
        modifiers: [],
        seed: 42,
        useAltRelic: false,
        now: 1_700_000_000_000,
      });
      const mistIdx = pickBestTreasureChoice(cfg, mistRun, [
        'whetstone',
        'plague_lantern',
        'flint_stone',
      ]);
      expect(mistIdx).toBe(1);
    });

    it('pacing aligns keeper unlock levels with keepers.json and max-level XP with balance.json', () => {
      expect(getKeeperUnlockLevel('lamplighter', cfg)).toBe(1);
      expect(getKeeperUnlockLevel('stormcaller', cfg)).toBe(2);
      expect(getKeeperUnlockLevel('mistweaver', cfg)).toBe(3);
      expect(getKeeperUnlockLevel('ironwarden', cfg)).toBe(5);
      expect(getAllKeepersUnlockLevel(cfg)).toBe(5);

      const maxLevel = cfg.balance.progression.accountMaxLevel;
      expect(maxLevel).toBe(20);
      const maxXp = xpForAccountLevel(maxLevel, cfg);
      expect(accountLevelFromXp(maxXp, cfg.balance).level).toBe(maxLevel);
      expect(accountLevelFromXp(maxXp - 1, cfg.balance).level).toBe(maxLevel - 1);
    });
  });
});
