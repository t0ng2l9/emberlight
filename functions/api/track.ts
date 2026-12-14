interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
}

interface CfRequest extends Request {
  cf?: { country?: string };
}

interface TrackPayload {
  playerId?: unknown;
  event?: unknown;
  keeper?: unknown;
  mode?: unknown;
  act?: unknown;
  floor?: unknown;
  result?: unknown;
  killedBy?: unknown;
  durationSec?: unknown;
  ascension?: unknown;
  buildTarget?: unknown;
}

const ALLOWED_EVENTS = new Set([
  'session_start',
  'heartbeat',
  'prologue_start',
  'prologue_end',
  'run_start',
  'battle_end',
  'run_end',
]);

function strOrNull(v: unknown, maxLen = 48): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length > 0 ? t.slice(0, maxLen) : null;
}

function intOrNull(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.round(v);
}

export async function onRequestPost(context: {
  request: CfRequest;
  env: Env;
}): Promise<Response> {
  try {
    const body = (await context.request.json()) as TrackPayload;
    const playerId = strOrNull(body.playerId, 64);
    const event = strOrNull(body.event, 32);
    if (!playerId || !event || !ALLOWED_EVENTS.has(event)) {
      return new Response(JSON.stringify({ ok: false, error: 'invalid_payload' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }

    const now = Date.now();
    const country = context.request.cf?.country ?? 'UNKNOWN';
    const buildTarget = strOrNull(body.buildTarget, 16) ?? 'full';

    await context.env.DB.prepare(
      `INSERT INTO sessions (player_id, first_seen, last_seen, country, build_target)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET
         last_seen = excluded.last_seen,
         country = COALESCE(excluded.country, sessions.country),
         build_target = COALESCE(excluded.build_target, sessions.build_target)`,
    )
      .bind(playerId, now, now, country, buildTarget)
      .run();

    if (event !== 'heartbeat') {
      await context.env.DB.prepare(
        `INSERT INTO events (ts, player_id, event, keeper, mode, act, floor, result, killed_by, duration_sec, ascension)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          now,
          playerId,
          event,
          strOrNull(body.keeper, 24),
          strOrNull(body.mode, 16),
          intOrNull(body.act),
          intOrNull(body.floor),
          strOrNull(body.result, 16),
          strOrNull(body.killedBy, 32),
          intOrNull(body.durationSec),
          intOrNull(body.ascension),
        )
        .run();
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
  } catch {
    return new Response(JSON.stringify({ ok: false }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}
