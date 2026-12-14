import type { BattleStats, EnemyState, TowerId } from '../types';

export function createEmptyBattleStats(): BattleStats {
  return {
    ticks: 0,
    kills: 0,
    leaks: 0,
    cardsPlayed: 0,
    spellsPlayed: 0,
    towerCardsPlayed: 0,
    suppliesEarned: 0,
    maxSupplies: 0,
    energySpent: 0,
    wavesCleared: 0,
    maxHit: 0,
    maxChargeReached: 0,
    maxHexOnEnemy: 0,
    barricadeDamageTaken: 0,
    damageByTower: {},
    damageBySpell: 0,
    damageByStructure: 0,
    coreDamageTaken: 0,
    tacticalPauses: 0,
  };
}

export function recordMaxHit(stats: BattleStats, amount: number): void {
  if (amount > stats.maxHit) {
    stats.maxHit = amount;
  }
}

export function recordTowerDamage(stats: BattleStats, towerId: TowerId, amount: number): void {
  if (amount <= 0) return;
  stats.damageByTower[towerId] = (stats.damageByTower[towerId] ?? 0) + amount;
}

export function recordSuppliesGain(
  stats: BattleStats,
  gained: number,
  currentSupplies: number,
): void {
  if (gained > 0) {
    stats.suppliesEarned += gained;
  }
  if (currentSupplies > stats.maxSupplies) {
    stats.maxSupplies = currentSupplies;
  }
}

export function recordMaxCharge(stats: BattleStats, charge: number): void {
  if (charge > stats.maxChargeReached) {
    stats.maxChargeReached = charge;
  }
}

export function recordMaxHex(stats: BattleStats, enemy: EnemyState): void {
  const stacks = enemy.hex?.stacks ?? 0;
  if (stacks > stats.maxHexOnEnemy) {
    stats.maxHexOnEnemy = stacks;
  }
}
