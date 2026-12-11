CREATE TABLE failed_joins (player_id TEXT NOT NULL, failed_at INTEGER NOT NULL);
CREATE INDEX failed_expiry ON failed_joins(failed_at);
CREATE INDEX failed_player ON failed_joins(player_id,failed_at);
