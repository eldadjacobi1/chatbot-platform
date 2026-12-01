import type { FastifyInstance } from "fastify";
import { createClerkClient } from "@clerk/backend";
import { pool } from "./db/index.js";
import { requireUser } from "./auth.js";
import { cancelSubscriptionFor } from "./billing.js";

const clerk = process.env.CLERK_SECRET_KEY ? createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }) : null;

export async function accountRoutes(app: FastifyInstance) {
  // Deletes the signed-in owner's account: cancels the Stripe subscription, removes their chatbots
  // and everything those collected, then removes the sign-in account. Usage totals stay (cost numbers).
  app.delete("/api/account", { preHandler: requireUser }, async (req, reply) => {
    const userId = req.userId!;
    if ((req.body as { confirm?: unknown } | undefined)?.confirm !== "DELETE") {
      return reply.code(400).send({ error: 'Type DELETE to confirm.' });
    }
    if (!clerk) return reply.code(500).send({ error: "Account deletion is not available right now." });

    // 1. Stop billing first. If this fails nothing else is deleted, so nobody is charged for a deleted account.
    try {
      await cancelSubscriptionFor(userId);
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: "Could not cancel your subscription. Nothing was deleted. Please try again or contact support." });
    }

    // 2. Remove their chatbots and what the chatbots collected.
    const { rows } = await pool.query("SELECT id FROM bots WHERE owner_id = $1", [userId]);
    const ids = rows.map((r: { id: string }) => r.id);
    if (ids.length) {
      await pool.query("DELETE FROM leads WHERE bot_id = ANY($1)", [ids]);
      await pool.query("DELETE FROM messages WHERE bot_id = ANY($1)", [ids]);
      await pool.query("DELETE FROM bots WHERE owner_id = $1", [userId]);
    }
    await pool.query("DELETE FROM feedback WHERE user_id = $1", [userId]);
    await pool.query("DELETE FROM subscriptions WHERE user_id = $1", [userId]);

    // 3. Remove the sign-in account.
    try {
      await clerk.users.deleteUser(userId);
    } catch (err) {
      req.log.error(err);
      return reply.code(502).send({ error: "Your data was deleted, but we could not remove your sign-in. Please contact support." });
    }
    return { ok: true };
  });
}
