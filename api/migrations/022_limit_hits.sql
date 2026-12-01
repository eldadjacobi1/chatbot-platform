-- Counts how many times a bot hit its daily message budget and had to turn
-- a visitor away, so owners can see it happened instead of silently losing chats.
CREATE TABLE IF NOT EXISTS limit_hits (
  bot_id text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bot_id, day)
);
