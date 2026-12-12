CREATE TABLE room_results (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id),
  session_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  round_no INTEGER NOT NULL,
  summary_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(player_id, session_id, round_no)
);
CREATE INDEX room_history ON room_results(player_id, created_at DESC);
