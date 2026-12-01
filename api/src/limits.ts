// Simple in-memory cost controls. Counters reset when the server restarts.
// (Good enough for v1; move to Redis/Postgres when we run multiple servers.)

const IP_PER_MINUTE = Number(process.env.LIMIT_IP_PER_MINUTE ?? 8);
const SESSION_MAX_MESSAGES = Number(process.env.LIMIT_SESSION_MESSAGES ?? 20);
const BOT_PER_DAY = Number(process.env.LIMIT_BOT_PER_DAY ?? 300);
const MAX_STRIKES = Number(process.env.LIMIT_STRIKES ?? 10); // unhelpful exchanges in a row before we close
const BLOCK_MS = 10 * 60 * 1000; // block abusive IPs for 10 minutes

const sessionStrikes = new Map<string, number>();
const closedSessions = new Set<string>();
const ipHits = new Map<string, number[]>();
const ipBlockedUntil = new Map<string, number>();
const sessionCounts = new Map<string, number>();
const botDaily = new Map<string, { day: string; count: number }>();

export type LimitResult = { ok: true } | { ok: false; reason: string; kind?: "ip" | "closed" | "session" | "daily" };

export function checkLimits(ip: string, token: string, botId: string, botPerDay = BOT_PER_DAY): LimitResult {
  const now = Date.now();

  // 1. Blocked IP
  const blocked = ipBlockedUntil.get(ip);
  if (blocked && blocked > now) {
    return { ok: false, reason: "Too many requests. Please try again later.", kind: "ip" };
  }

  // 2. Per-IP rate limit (bombarding -> temporary block)
  const hits = (ipHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  hits.push(now);
  ipHits.set(ip, hits);
  if (hits.length > IP_PER_MINUTE) {
    ipBlockedUntil.set(ip, now + BLOCK_MS);
    return { ok: false, reason: "Too many requests. Please try again later.", kind: "ip" };
  }

  // 3a. Chat already closed
  if (closedSessions.has(token)) {
    return { ok: false, reason: "This chat is closed. Please contact the business directly.", kind: "closed" };
  }

  // 3. Per-session message cap (keeps conversations short)
  const used = sessionCounts.get(token) ?? 0;
  if (used >= SESSION_MAX_MESSAGES) {
    return {
      ok: false,
      reason: "This chat has reached its limit. Please contact the business directly.",
      kind: "session",
    };
  }

  // 4. Per-bot daily budget
  const day = new Date().toISOString().slice(0, 10);
  const bot = botDaily.get(botId);
  const count = bot && bot.day === day ? bot.count : 0;
  if (count >= botPerDay) {
    return {
      ok: false,
      reason: "The assistant is unavailable right now. Please contact the business directly.",
      kind: "daily",
    };
  }

  // All good: count it toward the chat's own cap. The bot's daily budget is counted
  // separately, only when the AI is really called (see countAiMessage).
  sessionCounts.set(token, used + 1);
  return { ok: true };
}

// Call right before an AI answer. Canned replies and cached answers are free, so they don't use the daily budget.
export function countAiMessage(botId: string) {
  const day = new Date().toISOString().slice(0, 10);
  const bot = botDaily.get(botId);
  botDaily.set(botId, { day, count: (bot && bot.day === day ? bot.count : 0) + 1 });
}

// Call after each answer. Returns a closing message when the chat should end:
// either the visitor got unhelpful answers several times in a row (aimless chat),
// or this was the last message allowed in the session.
export function afterAnswer(token: string, unhelpful: boolean, businessName: string): string | null {
  const strikes = unhelpful ? (sessionStrikes.get(token) ?? 0) + 1 : 0;
  sessionStrikes.set(token, strikes);

  if (strikes >= MAX_STRIKES) {
    closedSessions.add(token);
    return `It looks like I can't help with this here. Please contact ${businessName} directly, and thanks for stopping by!`;
  }
  if ((sessionCounts.get(token) ?? 0) >= SESSION_MAX_MESSAGES) {
    closedSessions.add(token);
    return `That's the maximum for this chat. For anything else, please contact ${businessName} directly. Thanks for stopping by!`;
  }
  return null;
}

// Clean old entries so memory doesn't grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [ip, until] of ipBlockedUntil) if (until < now) ipBlockedUntil.delete(ip);
  for (const [ip, hits] of ipHits) {
    if (!hits.some((t) => now - t < 60_000)) ipHits.delete(ip);
  }
  if (sessionCounts.size > 50_000) {
    sessionCounts.clear();
    sessionStrikes.clear();
    closedSessions.clear();
  }
}, 5 * 60 * 1000).unref();
