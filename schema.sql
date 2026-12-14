CREATE TABLE IF NOT EXISTS sessions (
  player_id TEXT PRIMARY KEY,
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  country TEXT,
  build_target TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_last_seen ON sessions(last_seen);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  event TEXT NOT NULL,
  keeper TEXT,
  mode TEXT,
  act INTEGER,
  floor INTEGER,
  result TEXT,
  killed_by TEXT,
  duration_sec INTEGER,
  ascension INTEGER
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS idx_events_event ON events(event);
