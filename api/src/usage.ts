import { sql } from "drizzle-orm";
import { db } from "./db/index.js";

export type Usage = { promptTokens: number; completionTokens: number };


// Adds one AI call to today's totals for the bot. Never blocks or breaks the chat.
export function recordUsage(botId: string, u: Usage) {
  db.execute(sql`
    INSERT INTO usage_daily (bot_id, day, requests, prompt_tokens, completion_tokens)
    VALUES (${botId}, (now() at time zone 'UTC')::date, 1, ${u.promptTokens}, ${u.completionTokens})
    ON CONFLICT (bot_id, day) DO UPDATE SET
      requests = usage_daily.requests + 1,
      prompt_tokens = usage_daily.prompt_tokens + EXCLUDED.prompt_tokens,
      completion_tokens = usage_daily.completion_tokens + EXCLUDED.completion_tokens
  `).catch((err) => console.error("could not record usage", err));
}

// Counts a time a bot hit its daily message budget and turned a visitor away.
export function recordLimitHit(botId: string) {
  db.execute(sql`
    INSERT INTO limit_hits (bot_id, day, count)
    VALUES (${botId}, (now() at time zone 'UTC')::date, 1)
    ON CONFLICT (bot_id, day) DO UPDATE SET count = limit_hits.count + 1
  `).catch((err) => console.error("could not record limit hit", err));
}

export function clearLimitHitsToday(botId: string) {
  return db.execute(sql`DELETE FROM limit_hits WHERE bot_id = ${botId} AND day = (now() at time zone 'UTC')::date`);
}

export async function getLimitHitsToday(botId: string): Promise<number> {
  const rows = await db.execute(sql`
    SELECT count FROM limit_hits WHERE bot_id = ${botId} AND day = (now() at time zone 'UTC')::date
  `);
  const row = (rows as unknown as { rows: { count: number }[] }).rows?.[0];
  return row?.count ?? 0;
}

// The real daily budget for a bot, backed by the database so it survives a deploy or restart.
export async function getBotDailyCount(botId: string): Promise<number> {
  const rows = await db.execute(sql`
    SELECT count FROM bot_daily_counts WHERE bot_id = ${botId} AND day = (now() at time zone 'UTC')::date
  `);
  const row = (rows as unknown as { rows: { count: number }[] }).rows?.[0];
  return row?.count ?? 0;
}

export function incrementBotDaily(botId: string) {
  return db.execute(sql`
    INSERT INTO bot_daily_counts (bot_id, day, count)
    VALUES (${botId}, (now() at time zone 'UTC')::date, 1)
    ON CONFLICT (bot_id, day) DO UPDATE SET count = bot_daily_counts.count + 1
  `);
}
