CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat INTEGER NOT NULL,
  asset TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('up','down')),
  target INTEGER NOT NULL CHECK(target > 0),
  lease INTEGER NOT NULL DEFAULT 0,
  UNIQUE(chat, asset, direction, target)
);
CREATE INDEX IF NOT EXISTS alerts_chat ON alerts(chat);
