import type { GameConfig } from '../../core/config/loadConfig';
import type { Element, EnemyAbility, EnemyState, WaveDef } from '../../core/types';

export const ELEMENT_LABEL: Readonly<Record<Element, string>> = {
  physical: '物',
  fire: '火',
  frost: '冰',
  lightning: '雷',
  none: '无',
};

function fmtSec(ticks: number): string {
  const sec = ticks / 20;
  return Number.isInteger(sec) ? String(sec) : sec.toFixed(1).replace(/\.0$/, '');
}

type AbilityFormatterMap = {
  [K in EnemyAbility['kind']]: (
    ab: Extract<EnemyAbility, { kind: K }>,
    config?: GameConfig,
  ) => string;
};

export const ABILITY_LABEL: AbilityFormatterMap = {
  flying: () => '飞行（无视路障/地面陷阱）',
  onDeathSpawn: (ab, config) => {
    const name = config?.enemies.get(ab.enemy)?.name ?? '随从';
    return `亡语分裂 ${ab.count} 只${name}`;
  },
  summon: (ab, config) => {
    const name = config?.enemies.get(ab.enemy)?.name ?? '随从';
    return `每 ${fmtSec(ab.everyTicks)}s 召唤 ${ab.count} 只${name}`;
  },
  healAura: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 治疗周围 ${Math.round(ab.pct * 100)}%`,
  shieldAura: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 为周围 +${ab.amount} 盾`,
  burrow: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 钻地 ${fmtSec(ab.durationTicks)}s`,
  blink: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 闪现 ${ab.distance} 格`,
  disableTowers: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 封 ${ab.count} 塔 ${fmtSec(ab.durationTicks)}s`,
  splitAtHp: (ab) =>
    `<${Math.round(ab.thresholdPct * 100)}% 分裂 ${ab.count} 只`,
  phaseImmune: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 免疫·${ELEMENT_LABEL[ab.element]} ${fmtSec(ab.durationTicks)}s`,
  sporeCloud: (ab) =>
    `死亡孢子减速塔 ${fmtSec(ab.durationTicks)}s`,
  regen: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 再生 ${Math.round(ab.pct * 100)}%`,
  enrage: (ab) =>
    `<${Math.round(ab.thresholdPct * 100)}% 狂暴提速`,
  hitShield: (ab) =>
    `${ab.hits}层棱镜次盾（速射/多段快破）`,
  fogStalker: () =>
    `暗影潜行（主光束照进亮格即失衡易伤+30%）`,
  chargeRam: () =>
    `破障冲锋（踩陷阱或冰冻/定身立刻打断倒地）`,
  backlineAnchor: (ab) =>
    `每 ${fmtSec(ab.everyTicks)}s 护阵回盾奶队友（蓄力可打断）`,
  bossPhases: (ab) =>
    `多形态(${ab.phases.map((p) => `${Math.round(p.atHpPct * 100)}%`).join('/')})`,
};

export function formatAbilityLabel(ab: EnemyAbility, config?: GameConfig): string {
  const formatter = ABILITY_LABEL[ab.kind] as (
    a: EnemyAbility,
    c?: GameConfig,
  ) => string;
  return formatter(ab, config);
}

function pushThreatTag(ab: EnemyAbility, out: Set<string>): void {
  switch (ab.kind) {
    case 'flying':
      out.add('飞行');
      break;
    case 'disableTowers':
      out.add('封塔');
      break;
    case 'phaseImmune':
      out.add(`免疫·${ELEMENT_LABEL[ab.element]}`);
      break;
    case 'burrow':
      out.add('钻地');
      break;
    case 'blink':
      out.add('闪现');
      break;
    case 'sporeCloud':
      out.add('孢子减速');
      break;
    case 'splitAtHp':
      out.add('半血分裂');
      break;
    case 'onDeathSpawn':
      out.add('亡语分裂');
      break;
    case 'summon':
      out.add('召唤');
      break;
    case 'healAura':
      out.add('治疗光环');
      break;
    case 'shieldAura':
      out.add('护盾光环');
      break;
    case 'regen':
      out.add('再生');
      break;
    case 'enrage':
      out.add('狂暴');
      break;
    case 'hitShield':
      out.add('棱镜次盾·速射破');
      break;
    case 'fogStalker':
      out.add('潜行·照光破');
      break;
    case 'chargeRam':
      out.add('冲锋·陷阱/冰控破');
      break;
    case 'backlineAnchor':
      out.add('后排护阵·可打断');
      break;
    case 'bossPhases':
      for (const p of ab.phases) {
        for (const added of p.addAbilities) {
          pushThreatTag(added, out);
        }
      }
      break;
  }
}

export function collectWaveThreatLabels(waveDef: WaveDef, config: GameConfig): string[] {
  const tags = new Set<string>();
  for (const g of waveDef.groups) {
    const def = config.enemies.get(g.enemy);
    if (def) {
      for (const ab of def.abilities) {
        pushThreatTag(ab, tags);
      }
    }
    if (g.elite) {
      for (const aid of g.elite.affixes) {
        const affix = config.affixes.get(aid);
        if (affix) {
          for (const ab of affix.addAbilities) {
            pushThreatTag(ab, tags);
          }
        }
      }
    }
  }
  return Array.from(tags);
}

export function formatEnemyTooltip(
  e: EnemyState,
  config: GameConfig,
): { title: string; body: string } {
  const def = config.enemies.get(e.defId);
  const statuses: string[] = [];
  if ((e.hitShield ?? 0) > 0) {
    statuses.push(`棱镜膜×${e.hitShield}`);
  }
  if (e.channeling) {
    statuses.push(`⚡蓄力可打断(${(e.channeling.ticksLeft / 20).toFixed(1)}s)`);
  }
  if ((e.staggerTicks ?? 0) > 0) {
    const vPct = Math.round(((e.staggerVulnMul ?? 1) - 1) * 100);
    statuses.push(`破防眩晕${vPct > 0 ? `+${vPct}%易伤` : ''}`);
  }
  if (e.litExposed) {
    statuses.push('见光失衡+30%易伤');
  }
  if (e.phaseImmune && e.phaseImmune.ticks > 0) {
    statuses.push(
      `免疫·${ELEMENT_LABEL[e.phaseImmune.element]}(${(e.phaseImmune.ticks / 20).toFixed(1)}s)`,
    );
  }
  if (e.burrowedTicks > 0) statuses.push(`钻地(${(e.burrowedTicks / 20).toFixed(1)}s)`);
  if (e.chill && e.chill.ticks > 0) statuses.push(`冰冻${Math.round(e.chill.pct * 100)}%`);
  if (e.burn && e.burn.ticks > 0) statuses.push(`燃烧×${e.burn.stacks}`);
  if (e.shockTicks > 0) statuses.push('感电');
  if (e.hex && e.hex.stacks > 0) statuses.push(`咒印×${e.hex.stacks}`);
  if (e.rootTicks > 0) statuses.push('定身');

  const affixNames = e.affixes.map((aid) => config.affixes.get(aid)?.name ?? aid);
  const affixStr = affixNames.length > 0 ? `\n词缀:${affixNames.join('·')}` : '';
  const stStr = statuses.length > 0 ? `\n状态:${statuses.join(' ')}` : '';

  const weaks: string[] = [];
  const resists: string[] = [];
  if (def?.elementResist) {
    for (const [el, mul] of Object.entries(def.elementResist)) {
      if (typeof mul !== 'number') continue;
      const lbl = ELEMENT_LABEL[el as Element];
      if (!lbl || el === 'none') continue;
      if (mul > 1.01) weaks.push(`${lbl}×${mul.toFixed(1)}`);
      else if (mul < 0.99) resists.push(`${lbl}×${mul.toFixed(1)}`);
    }
  }
  const resParts: string[] = [];
  if (weaks.length > 0) resParts.push(`弱:${weaks.join('/')}`);
  if (resists.length > 0) resParts.push(`抗:${resists.join('/')}`);
  const resStr = resParts.length > 0 ? `\n${resParts.join(' · ')}` : '';

  const abilityLines: string[] = [];
  const seenAbilities = new Set<string>();
  for (const ab of e.abilities) {
    const label = formatAbilityLabel(ab, config);
    if (!seenAbilities.has(label)) {
      seenAbilities.add(label);
      abilityLines.push(label);
    }
  }
  const abStr = abilityLines.length > 0 ? `\n技能:${abilityLines.join('；')}` : '';

  const roleTag = def?.role === 'boss' ? ' [Boss]' : e.elite ? ' [精英]' : '';
  return {
    title: `${def?.name ?? e.defId}${roleTag}`,
    body: `HP ${Math.ceil(e.hp)}/${e.maxHp}${e.shield > 0 ? ` 盾${Math.ceil(e.shield)}` : ''} 甲${e.armor}${resStr}${affixStr}${abStr}${stStr}`,
  };
}
