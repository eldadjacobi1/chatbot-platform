-- The real, authoritative count of AI-answered messages a bot has used today.
-- Lives in the database (not memory) so a deploy or restart never resets a
-- customer's daily budget early.
CREATE TABLE IF NOT EXISTS bot_daily_counts (
  bot_id text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bot_id, day)
);
