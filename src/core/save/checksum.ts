import { hashSeed } from '../hash';

export interface SaveEnvelope {
  payload: string;
  checksum: string;
}

export function computeChecksum(payload: string): string {
  return hashSeed(payload).toString(16).padStart(8, '0');
}

export function wrapEnvelope(data: unknown): string {
  const payload = JSON.stringify(data);
  const checksum = computeChecksum(payload);
  return JSON.stringify({ payload, checksum });
}

export function unwrapEnvelope(raw: string): { ok: true; data: unknown } | { ok: false } {
  try {
    const parsed = JSON.parse(raw) as Partial<SaveEnvelope>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.payload !== 'string' ||
      typeof parsed.checksum !== 'string'
    ) {
      return { ok: false };
    }
    if (computeChecksum(parsed.payload) !== parsed.checksum) {
      return { ok: false };
    }
    return { ok: true, data: JSON.parse(parsed.payload) as unknown };
  } catch {
    return { ok: false };
  }
}
