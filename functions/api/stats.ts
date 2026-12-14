interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1Database;
}

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  try {
    const db = context.env.DB;
    const now = Date.now();
    const min5Ago = now - 5 * 60 * 1000;
    const day1Ago = now - 24 * 60 * 60 * 1000;
    const day14Ago = now - 14 * 24 * 60 * 60 * 1000;

    const [
      onlineRow,
      dauRow,
      totalRow,
      dailyRes,
      funnelRes,
      keeperRes,
      deathsRes,
      countryRes,
      recentRes,
    ] = await Promise.all([
      db
        .prepare('SELECT COUNT(*) AS c FROM sessions WHERE last_seen >= ?')
        .bind(min5Ago)
        .first<{ c: number }>(),
      db
        .prepare('SELECT COUNT(*) AS c FROM sessions WHERE last_seen >= ?')
        .bind(day1Ago)
        .first<{ c: number }>(),
      db.prepare('SELECT COUNT(*) AS c FROM sessions').first<{ c: number }>(),
      db
        .prepare(
          `SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch', '+8 hours') AS day,
                  COUNT(DISTINCT player_id) AS players,
                  COUNT(*) AS events
           FROM events
           WHERE ts >= ?
           GROUP BY day
           ORDER BY day DESC
           LIMIT 14`,
        )
        .bind(day14Ago)
        .all<{ day: string; players: number; events: number }>(),
      db
        .prepare(
          `SELECT event, COUNT(*) AS total, COUNT(DISTINCT player_id) AS uniq
           FROM events
           WHERE event IN ('session_start', 'prologue_start', 'prologue_end', 'run_start', 'run_end')
           GROUP BY event`,
        )
        .all<{ event: string; total: number; uniq: number }>(),
      db
        .prepare(
          `SELECT keeper,
                  COUNT(CASE WHEN event = 'run_start' THEN 1 END) AS starts,
                  COUNT(CASE WHEN event = 'run_end' THEN 1 END) AS finishes,
                  COUNT(CASE WHEN event = 'run_end' AND result IN ('won', 'trueEnding') THEN 1 END) AS wins,
                  ROUND(AVG(CASE WHEN event = 'run_end' THEN duration_sec END)) AS avg_sec
           FROM events
           WHERE keeper IS NOT NULL
           GROUP BY keeper
           ORDER BY starts DESC`,
        )
        .all<{
          keeper: string;
          starts: number;
          finishes: number;
          wins: number;
          avg_sec: number | null;
        }>(),
      db
        .prepare(
          `SELECT act, floor, COALESCE(killed_by, 'unknown') AS killed_by, COUNT(*) AS deaths
           FROM events
           WHERE event = 'battle_end' AND result = 'lost'
           GROUP BY act, floor, killed_by
           ORDER BY deaths DESC
           LIMIT 10`,
        )
        .all<{ act: number; floor: number; killed_by: string; deaths: number }>(),
      db
        .prepare(
          `SELECT COALESCE(country, 'UNKNOWN') AS country, COUNT(*) AS players
           FROM sessions
           GROUP BY country
           ORDER BY players DESC
           LIMIT 10`,
        )
        .all<{ country: string; players: number }>(),
      db
        .prepare(
          `SELECT ts, substr(player_id, 1, 8) AS pid, keeper, mode, act, floor, result, duration_sec, ascension
           FROM events
           WHERE event = 'run_end'
           ORDER BY ts DESC
           LIMIT 15`,
        )
        .all<{
          ts: number;
          pid: string;
          keeper: string | null;
          mode: string | null;
          act: number | null;
          floor: number | null;
          result: string | null;
          duration_sec: number | null;
          ascension: number | null;
        }>(),
    ]);

    return new Response(
      JSON.stringify({
        ok: true,
        generatedAt: now,
        summary: {
          onlineNow: onlineRow?.c ?? 0,
          dau24h: dauRow?.c ?? 0,
          totalPlayers: totalRow?.c ?? 0,
        },
        dailyActive: dailyRes.results ?? [],
        funnel: funnelRes.results ?? [],
        keepers: keeperRes.results ?? [],
        topDeaths: deathsRes.results ?? [],
        countries: countryRes.results ?? [],
        recentRuns: recentRes.results ?? [],
      }),
      {
        headers: {
          'content-type': 'application/json',
          'cache-control': 'no-store',
        },
      },
    );
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'query_failed' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}
