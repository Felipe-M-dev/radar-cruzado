CREATE TABLE IF NOT EXISTS players (
 id TEXT PRIMARY KEY, status TEXT NOT NULL, updated_at TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))
);
CREATE INDEX IF NOT EXISTS players_status ON players(status);
CREATE TABLE IF NOT EXISTS player_events (
 id TEXT PRIMARY KEY, player_id TEXT NOT NULL REFERENCES players(id), occurred_at TEXT NOT NULL, payload TEXT NOT NULL CHECK(json_valid(payload))
);
CREATE INDEX IF NOT EXISTS events_player_date ON player_events(player_id,occurred_at DESC);
CREATE TABLE IF NOT EXISTS news (
 id TEXT PRIMARY KEY, published_at TEXT NOT NULL, origin TEXT NOT NULL CHECK(origin IN ('editorial','feed')), payload TEXT NOT NULL CHECK(json_valid(payload))
);
CREATE INDEX IF NOT EXISTS news_date ON news(published_at DESC);
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY,value TEXT NOT NULL CHECK(json_valid(value)));
