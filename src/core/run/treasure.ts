import type { GameConfig } from '../config/loadConfig';
import { hashSeed } from '../hash';
import { Rng } from '../rng';
import type { PendingNode, ProfileV2, RelicId, RelicRarity, RunSave } from '../types';
import { pickCoreEngineRelicChoices } from './archetypes';
import type { RunModifiers } from './runHooks';
import {
  addRelicToRun,
  getUnlockedAvailableRelics,
  getUnlockedRewardCardPool,
  pickRelicByRarityWithFallback,
} from './runState';

export type TreasurePending = Extract<PendingNode, { kind: 'treasure' }>;

export function generateTreasure(
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  run: Readonly<RunSave>,
  runMods: RunModifiers,
  nodeId: string,
): TreasurePending {
  const rng = new Rng(hashSeed(run.seed, 'treasure', nodeId));
  const owned = new Set<RelicId>(run.relics.map((r) => r.id));
  const pool = getUnlockedAvailableRelics(
    profile,
    config,
    run.keeper,
    run.mode,
    owned,
    runMods.allCardsUnlocked,
  );

  // Act 1 Treasure offers a 3-pick-1 rule-bending core engine relic choice!
  if (run.act === 1) {
    const unlockedCards = getUnlockedRewardCardPool(
      profile,
      config,
      run.keeper,
      run.mode,
      runMods.allCardsUnlocked,
    );
    const choices = pickCoreEngineRelicChoices(
      pool,
      run.deck,
      run.relics,
      3,
      rng,
      config,
      run.keeper,
      unlockedCards,
    );
    if (choices.length >= 2) {
      const ids = choices.map((c) => c.id);
      return {
        kind: 'treasure',
        nodeId,
        relic: ids[0]!,
        relicChoices: ids,
        claimed: false,
      };
    }
  }

  const tw = config.balance.run.treasureWeights;
  const targetRarity = rng.weighted(
    [
      { r: 'common' as RelicRarity, w: tw.common },
      { r: 'uncommon' as RelicRarity, w: tw.uncommon },
      { r: 'rare' as RelicRarity, w: tw.rare },
    ],
    (x) => x.w,
  ).r;
  const picked = pickRelicByRarityWithFallback(targetRarity, pool, owned, rng);
  return {
    kind: 'treasure',
    nodeId,
    relic: picked ? picked.id : '',
    claimed: false,
  };
}

export function claimTreasureRelic(
  run: RunSave,
  pending: TreasurePending,
  config: GameConfig,
  profile: Readonly<ProfileV2>,
  runMods: RunModifiers,
  choiceIndex = 0,
): void {
  if (pending.claimed) return;
  pending.claimed = true;
  const chosenId =
    pending.relicChoices && pending.relicChoices[choiceIndex]
      ? pending.relicChoices[choiceIndex]!
      : pending.relic;
  pending.relic = chosenId;
  if (chosenId) {
    const rng = new Rng(hashSeed(run.seed, 'treasurePickup', pending.nodeId, choiceIndex));
    addRelicToRun(run, chosenId, config, profile, rng, runMods.allCardsUnlocked);
  } else {
    run.embers += 50;
  }
}
