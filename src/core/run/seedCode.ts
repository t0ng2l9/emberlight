import type { KeeperId, RunSummary } from '../types';

export interface SeedCodePayload {
  keeper: KeeperId;
  ascension: number;
  seed: number;
}

const KEEPER_TO_CODE: Record<string, string> = {
  lamplighter: 'L',
  stormcaller: 'S',
  mistweaver: 'M',
  ironwarden: 'I',
};

const CODE_TO_KEEPER: Record<string, KeeperId> = {
  L: 'lamplighter',
  S: 'stormcaller',
  M: 'mistweaver',
  I: 'ironwarden',
};

function checksumChar(body: string): string {
  let acc = 0;
  for (let i = 0; i < body.length; i++) {
    acc = (acc * 31 + body.charCodeAt(i)) % 36;
  }
  return acc.toString(36).toUpperCase();
}

export function encodeSeedCode(payload: SeedCodePayload): string {
  const kc = KEEPER_TO_CODE[payload.keeper] ?? 'L';
  const asc = Math.max(0, Math.min(20, Math.floor(payload.ascension)))
    .toString()
    .padStart(2, '0');
  const seedHex = (payload.seed >>> 0).toString(36).toUpperCase().padStart(6, '0');
  const body = `${kc}${asc}-${seedHex}`;
  return `EL-${body}-${checksumChar(body)}`;
}

export function decodeSeedCode(code: string): SeedCodePayload | null {
  const cleaned = code.trim().toUpperCase();
  const m = /^EL-([LSMI])(\d{2})-([0-9A-Z]{1,8})-([0-9A-Z])$/.exec(cleaned);
  if (!m) return null;
  const [, kc, ascStr, seedStr, chk] = m;
  const body = `${kc}${ascStr}-${seedStr}`;
  if (checksumChar(body) !== chk) return null;
  const keeper = CODE_TO_KEEPER[kc!];
  const ascension = Number.parseInt(ascStr!, 10);
  const seed = Number.parseInt(seedStr!, 36);
  if (!keeper || !Number.isFinite(ascension) || ascension < 0 || ascension > 20 || !Number.isFinite(seed)) {
    return null;
  }
  return { keeper, ascension, seed: seed >>> 0 };
}

export function formatRunBuildSummaryText(summary: RunSummary): string {
  const code = encodeSeedCode({
    keeper: summary.keeper,
    ascension: summary.ascension,
    seed: summary.seed,
  });
  return [
    `【余烬灯塔 EMBERLIGHT】战报`,
    `种子码: ${code} | 守夜人: ${summary.keeper} | 誓约: ${summary.ascension}`,
    `结果: ${summary.result} (第${summary.act}章 第${summary.floor + 1}层) | 得分: ${summary.score}`,
    `最高单击: ${summary.stats.maxHit} | 击杀: ${summary.stats.kills} | 牌组: ${summary.deck.length}张 | 遗物: ${summary.relics.length}件`,
  ].join('\n');
}
