import type { GameConfig } from '../config/loadConfig';
import { dist } from '../math';
import type { StructureState, TileCoord, TowerDef, TowerId, TowerState, Vec2 } from '../types';

export type TowerLinkKind =
  | 'emberEnchant'
  | 'thermalResonance'
  | 'arcCircuit'
  | 'killboxCross'
  | 'soulMark'
  | 'chargeRelay';

export interface ActiveTowerLink {
  kind: TowerLinkKind;
  fromUid: number;
  toUid: number;
  toIsStructure?: boolean;
  fromPos: Vec2;
  toPos: Vec2;
  label: string;
  desc: string;
}

export interface TowerSynergyFlags {
  emberEnchant: boolean;
  thermalResonance: boolean;
  arcCircuit: boolean;
  killboxCross: boolean;
  soulMark: boolean;
  chargeRelay: boolean;
  links: ActiveTowerLink[];
}

const LINK_RADIUS = 2.8;

const LINK_META: Readonly<Record<TowerLinkKind, { label: string; desc: string }>> = {
  emberEnchant: {
    label: '余烬附魔',
    desc: '火塔协同速射物理塔：物理塔每第3击自动附1层燃烧',
  },
  thermalResonance: {
    label: '冷热共振',
    desc: '冰火双塔协同：双塔攻速+12%，热震溅射范围+0.6格',
  },
  arcCircuit: {
    label: '导雷回路',
    desc: '电塔协同友塔：每次施放法术时连线双塔额外齐射电弧',
  },
  killboxCross: {
    label: '火力交叉网',
    desc: '重火力协同路障/陷阱：对受阻、定身或冰冻目标伤害+30%',
  },
  soulMark: {
    label: '索魂标记',
    desc: '咒印塔协同单体塔：攻击≥3层咒印敌人无视40%护甲且必暴击',
  },
  chargeRelay: {
    label: '超载充能链',
    desc: '导雷/光源塔协同快射塔：快射塔每6次攻击回复+1充能',
  },
};

function centerOf(tile: TileCoord): Vec2 {
  return { x: tile.col + 0.5, y: tile.row + 0.5 };
}

function isFireTower(def: TowerDef): boolean {
  return def.element === 'fire' || def.onHit.some((s) => s.type === 'burn');
}

function isRapidPhysicalTower(def: TowerDef): boolean {
  return (
    def.element === 'physical' &&
    def.attack === 'single' &&
    def.cooldownTicks <= 12
  );
}

function isFrostTower(def: TowerDef): boolean {
  return def.element === 'frost' || def.onHit.some((s) => s.type === 'chill');
}

function isLightningTower(def: TowerDef): boolean {
  return def.element === 'lightning' && def.attack !== 'aura';
}

function isHexTower(def: TowerDef): boolean {
  return def.onHit.some((s) => s.type === 'hex');
}

function isSingleCarryTower(def: TowerDef): boolean {
  return (
    (def.attack === 'single' || def.attack === 'pierce') &&
    !isHexTower(def)
  );
}

function isKillboxTower(def: TowerDef): boolean {
  return def.attack === 'splash' || def.id === 'bastion_turret';
}

function isChargeRelayAnchor(def: TowerDef): boolean {
  return def.id === 'arc_pylon' || def.id === 'ember_beacon' || def.id === 'spirit_lantern';
}

function isFastShooterTower(def: TowerDef): boolean {
  return def.attack !== 'aura' && def.cooldownTicks <= 16;
}

function matchTowerPair(a: TowerDef, b: TowerDef): TowerLinkKind[] {
  const out: TowerLinkKind[] = [];
  if (
    (isFireTower(a) && isRapidPhysicalTower(b)) ||
    (isFireTower(b) && isRapidPhysicalTower(a))
  ) {
    out.push('emberEnchant');
  }
  if ((isFrostTower(a) && isFireTower(b)) || (isFrostTower(b) && isFireTower(a))) {
    out.push('thermalResonance');
  }
  if (
    (isLightningTower(a) && b.attack !== 'aura') ||
    (isLightningTower(b) && a.attack !== 'aura')
  ) {
    // Only link lightning + non-identical partner to avoid noisy spam across identical towers
    if (a.id !== b.id) {
      out.push('arcCircuit');
    }
  }
  if (
    (isHexTower(a) && isSingleCarryTower(b)) ||
    (isHexTower(b) && isSingleCarryTower(a))
  ) {
    out.push('soulMark');
  }
  if (
    (isChargeRelayAnchor(a) && isFastShooterTower(b) && a.id !== b.id) ||
    (isChargeRelayAnchor(b) && isFastShooterTower(a) && a.id !== b.id)
  ) {
    out.push('chargeRelay');
  }
  return out;
}

export function computeTowerLinks(
  towers: readonly TowerState[],
  structures: readonly StructureState[],
  config: GameConfig,
): ActiveTowerLink[] {
  const links: ActiveTowerLink[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < towers.length; i++) {
    const a = towers[i]!;
    const aDef = config.towers.get(a.defId);
    if (!aDef) continue;
    const aPos = centerOf(a.tile);

    for (let j = i + 1; j < towers.length; j++) {
      const b = towers[j]!;
      const bDef = config.towers.get(b.defId);
      if (!bDef) continue;
      const bPos = centerOf(b.tile);
      if (dist(aPos, bPos) > LINK_RADIUS) continue;

      const kinds = matchTowerPair(aDef, bDef);
      for (const kind of kinds) {
        const key = `${kind}:${Math.min(a.uid, b.uid)}:${Math.max(a.uid, b.uid)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const meta = LINK_META[kind];
        links.push({
          kind,
          fromUid: a.uid,
          toUid: b.uid,
          fromPos: aPos,
          toPos: bPos,
          label: meta.label,
          desc: meta.desc,
        });
      }
    }

    // Tower <-> Trap/Barricade Killbox Crossfire
    if (isKillboxTower(aDef)) {
      for (const st of structures) {
        const sDef = config.structures.get(st.defId);
        if (!sDef || (sDef.kind !== 'trap' && sDef.kind !== 'barricade')) continue;
        if (sDef.kind === 'barricade' && st.hp <= 0) continue;
        if (sDef.kind === 'trap' && !sDef.persistent && st.charges <= 0) continue;
        const sPos = centerOf(st.tile);
        if (dist(aPos, sPos) > LINK_RADIUS) continue;
        const key = `killboxCross:${a.uid}:s${st.uid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const meta = LINK_META.killboxCross;
        links.push({
          kind: 'killboxCross',
          fromUid: a.uid,
          toUid: st.uid,
          toIsStructure: true,
          fromPos: aPos,
          toPos: sPos,
          label: meta.label,
          desc: meta.desc,
        });
      }
    }
  }

  return links;
}

export function getTowerSynergyFlagsFromLinks(
  tower: TowerState,
  allLinks: readonly ActiveTowerLink[],
  config: GameConfig,
): TowerSynergyFlags {
  const mine = allLinks.filter(
    (l) => l.fromUid === tower.uid || (!l.toIsStructure && l.toUid === tower.uid),
  );
  const tDef = config.towers.get(tower.defId);
  return {
    emberEnchant: Boolean(
      tDef && isRapidPhysicalTower(tDef) && mine.some((l) => l.kind === 'emberEnchant'),
    ),
    thermalResonance: mine.some((l) => l.kind === 'thermalResonance'),
    arcCircuit: mine.some((l) => l.kind === 'arcCircuit'),
    killboxCross: mine.some((l) => l.kind === 'killboxCross'),
    soulMark: Boolean(tDef && isSingleCarryTower(tDef) && mine.some((l) => l.kind === 'soulMark')),
    chargeRelay: Boolean(
      tDef && isFastShooterTower(tDef) && mine.some((l) => l.kind === 'chargeRelay'),
    ),
    links: mine,
  };
}

export function getTowerSynergyFlags(
  tower: TowerState,
  towers: readonly TowerState[],
  structures: readonly StructureState[],
  config: GameConfig,
): TowerSynergyFlags {
  const allLinks = computeTowerLinks(towers, structures, config);
  return getTowerSynergyFlagsFromLinks(tower, allLinks, config);
}

/**
 * Preview spatial linkages for a candidate tower placement BEFORE building it.
 * Used by TargetingController to draw glowing live synergy lines & labels on the map.
 */
export function previewTowerLinksForPlacement(
  towerDefId: TowerId,
  tile: TileCoord,
  towers: readonly TowerState[],
  structures: readonly StructureState[],
  config: GameConfig,
): ActiveTowerLink[] {
  const ghost: TowerState = {
    uid: -1,
    defId: towerDefId,
    tile: { col: tile.col, row: tile.row },
    level: 1,
    cooldown: 0,
    boosts: [],
    suppliesInvested: 0,
    disabledTicks: 0,
    killGrowth: 0,
    stats: { damage: 0, kills: 0 },
  };
  return computeTowerLinks([...towers, ghost], structures, config).filter(
    (l) => l.fromUid === -1 || (!l.toIsStructure && l.toUid === -1),
  );
}
