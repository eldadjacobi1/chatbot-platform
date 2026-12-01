import type { FastifyInstance } from "fastify";
import { createClerkClient } from "@clerk/backend";
import { pool } from "./db/index.js";
import { requireUser } from "./auth.js";

const clerk = process.env.CLERK_SECRET_KEY ? createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }) : null;
const RESEND_KEY = process.env.RESEND_API_KEY;
const FROM = process.env.EMAIL_FROM ?? "Chatknock <hello@chatknock.com>";
const REPLY_TO = process.env.EMAIL_REPLY_TO ?? "hello@chatknock.com";
const DASHBOARD = "https://chatknock.com/dashboard";

const SUBJECT = "Welcome to Chatknock, here's how to get your chatbot live";

const TEXT = `Hi,

Welcome to Chatknock, and thank you for trying us out!

Chatknock puts a small chat bubble on your website. It answers your visitors' questions about hours, services, prices and more, any time of day, using only the information you give it. If it doesn't know something, it says so and can collect the visitor's contact details for you.

Here's how to get started in about 5 minutes:

1. Tell it about your business. Open "Bot setup" and paste in your hours, services and prices. You can even import them from your website.
2. Make it yours. Pick colors and a look in "Design".
3. Add it to your website. Open "Add to website", pick where your site is built (Wix, Squarespace, Shopify, WordPress and more), and follow the steps. Then press "Check my website" to see that it works.

Your dashboard: ${DASHBOARD}

Stuck on anything? Just reply to this email. A real person reads every message, and we're happy to help you set it up.

Thanks again,
The Chatknock team`;

async function sendWelcome(to: string): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject: SUBJECT, text: TEXT }),
  });
  if (!res.ok) {
    const data: any = await res.json().catch(() => ({}));
    throw new Error(data?.message ?? `Resend error ${res.status}`);
  }
}

export async function welcomeRoutes(app: FastifyInstance) {
  // The dashboard calls this when an owner opens it. The first call for a user sends the welcome email.
  // Later calls do nothing. If sending fails, the record is removed so the next visit tries again.
  app.post("/api/welcome", { preHandler: requireUser }, async (req) => {
    if (!RESEND_KEY || !clerk) return { sent: false };
    const userId = req.userId!;
    const claim = await pool.query(
      "INSERT INTO welcome_emails (user_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING user_id",
      [userId],
    );
    if (!claim.rowCount) return { sent: false };
    try {
      const user = await clerk.users.getUser(userId);
      const primary = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId) ?? user.emailAddresses[0];
      if (!primary) throw new Error("No email address on this account.");
      await sendWelcome(primary.emailAddress);
      return { sent: true };
    } catch (err) {
      req.log.error({ err }, "welcome email failed");
      await pool.query("DELETE FROM welcome_emails WHERE user_id = $1", [userId]);
      return { sent: false };
    }
  });
}
