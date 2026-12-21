CREATE TABLE IF NOT EXISTS rows (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  install TEXT NOT NULL,
  at INTEGER NOT NULL,
  policy TEXT NOT NULL,
  arm INTEGER NOT NULL,
  x TEXT NOT NULL,
  theta TEXT,
  reward REAL NOT NULL,
  kind TEXT NOT NULL,
  zero_edit INTEGER NOT NULL,
  UNIQUE (install, at, policy, arm, kind)
);
CREATE INDEX IF NOT EXISTS rows_at ON rows (at);
-- v9 usage rows (src/server/telemetry.ts in the app). Additive: the old bandit `rows` table is left as it is.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  install TEXT NOT NULL,
  sid TEXT NOT NULL,
  e TEXT NOT NULL,
  at INTEGER NOT NULL,
  policy TEXT NOT NULL,
  type TEXT NOT NULL,
  src TEXT NOT NULL,
  kind TEXT NOT NULL,
  arrival INTEGER NOT NULL,
  deadline INTEGER,
  start INTEGER,
  old_start INTEGER,
  dur INTEGER NOT NULL,
  plan TEXT,
  reason TEXT,
  UNIQUE (install, sid, e, at)
);
CREATE INDEX IF NOT EXISTS events_at ON events (at);
