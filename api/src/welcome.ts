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


const step = (n: number, title: string, text: string) => `
<tr><td width="36" valign="top" style="padding-bottom:14px"><div style="width:26px;height:26px;border-radius:13px;background:#eef0ff;color:#4338ca;font-weight:800;text-align:center;line-height:26px">${n}</div></td>
<td style="padding-bottom:14px"><b>${title}</b><br><span style="color:#5b5b7a">${text}</span></td></tr>`;

const HTML = `<!doctype html><html><body style="margin:0;background:#f4f4f8;padding:28px 12px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#14142b">
<table width="560" align="center" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:16px">
<tr><td style="background:#4338ca;padding:28px 32px;border-radius:16px 16px 0 0">
<table cellpadding="0" cellspacing="0"><tr>
<td><img src="https://chatknock.com/email-logo.png" width="44" height="44" alt="" style="display:block;border:0"></td>
<td style="padding-left:12px;color:#ffffff;font-size:22px;font-weight:800">Chatknock</td></tr></table>
<div style="color:#ffffff;font-size:28px;font-weight:800;line-height:1.2;margin-top:22px">Welcome! Let's get your chatbot live.</div></td></tr>
<tr><td style="padding:28px 32px;font-size:16px;line-height:1.6">
<p style="margin:0 0 16px">Thanks for trying Chatknock. It puts a small chat bubble on your website that answers visitors' questions about hours, services and prices, any time of day, using only the information you give it.</p>
<p style="margin:0 0 12px;font-weight:700">Get started in about 5 minutes:</p>
<table cellpadding="0" cellspacing="0" width="100%">
${step(1, "Tell it about your business.", "Paste in your hours, services and prices, or import them from your website.")}
${step(2, "Make it yours.", "Pick colors and a look in Design.")}
${step(3, "Add it to your website.", 'Pick your website builder and follow the steps, then press "Check my website".')}
</table>
<p style="text-align:center;margin:24px 0"><a href="${DASHBOARD}" style="background:#4338ca;color:#ffffff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:999px;display:inline-block">Open my dashboard</a></p>
<p style="margin:0;background:#f7f7fb;border-radius:12px;padding:16px;font-size:15px">Stuck? Just <b>reply to this email</b>. A real person reads every message and will help you set it up.</p></td></tr>
<tr><td style="padding:16px 32px 28px;font-size:12px;color:#8a8aa3;text-align:center">Chatknock &middot; chatknock.com</td></tr></table></body></html>`;

async function sendWelcome(to: string): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject: SUBJECT, text: TEXT, html: HTML }),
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
