"use client";

import Link from "next/link";
import { useAuth, useClerk, useUser, UserButton } from "@clerk/nextjs";
import { useCallback, useEffect, useRef, useState } from "react";
import Logo from "../Logo";
import "./app.css";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000";

type Bot = {
  id: string;
  paused?: boolean;
  name: string;
  greeting: string;
  context: string;
  domain: string;
  enabled: boolean;
  collectLeads: boolean;
  suggestions: string[];
  theme: string;
  color: string;
  title: string;
  avatar: string;
  position: "right" | "left";
  buttonLabel: string;
  textColor: "auto" | "white" | "dark";
  tone: string;
  audience: string;
  instructions: string;
  timezone: string;
};

type Form = Omit<Bot, "id">;

type Tab = "overview" | "reports" | "leads" | "appearance" | "settings" | "install" | "plan";

type Lead = { id: number; contact: string; name: string; question: string; status?: string; createdAt: string };
type Leads = { total: number; limited: boolean; leads: Lead[] };

type Billing = { plan: "free" | "pro" | "business"; status: string; hasCustomer: boolean };

const PLANS = [
  { id: "free", name: "Free", price: "$0" },
  { id: "pro", name: "Pro", price: "$9.99/month" },
  { id: "business", name: "Business", price: "$49.99/month" },
] as const;

type QuestionCount = { question: string; count: number };
type Report = {
  days: number;
  total: number;
  unansweredCount: number;
  savedByCache: number;
  topQuestions: QuestionCount[];
  unanswered: QuestionCount[];
  limited?: boolean;
  daily?: { day: string; count: number }[];
  limitHitsToday?: number;
};

const emptyForm: Form = {
  name: "",
  greeting: "Hi! How can I help you today?",
  context: "",
  domain: "",
  enabled: true,
  collectLeads: true,
  suggestions: [],
  theme: "clean",
  color: "#4338ca",
  title: "",
  avatar: "",
  position: "right",
  buttonLabel: "",
  textColor: "auto",
  tone: "friendly",
  audience: "general",
  instructions: "",
  timezone: "",
};

const THEMES = [
  { id: "clean", name: "Clean", text: "White window, rounded corners, round button.", label: "" },
  { id: "bold", name: "Bold", text: "Solid header, squarer corners, \"Chat with us\" button.", label: "Chat with us" },
  { id: "soft", name: "Soft", text: "Tinted background, extra-round bubbles, \"Ask us\" button.", label: "Ask us" },
];
function onColor(color: string, pref: string): string {
  if (pref === "white") return "#fff";
  if (pref === "dark") return "#14142b";
  const n = parseInt(color.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return /^#[0-9a-f]{6}$/i.test(color) && lum > 0.75 ? "#14142b" : "#fff";
}

const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { return ""; } };
const zoneList = (current: string): string[] => {
  let list: string[] = [];
  try { list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? []; } catch {}
  const set = new Set(list);
  for (const z of ["UTC", current, browserZone()]) if (z) set.add(z);
  return [...set].sort();
};

const PLATFORMS: { id: string; name: string; steps: [string, string][] }[] = [
  { id: "wix", name: "Wix", steps: [
    ["Open your Wix dashboard", "Go to Settings, then Custom Code."],
    ["Click Add Custom Code", "Paste the code you copied above."],
    ["Choose All pages and Body - end", "Name it Chatknock, then click Apply."],
    ["Publish your site", "Open your website. The chat button appears in the corner."],
  ] },
  { id: "squarespace", name: "Squarespace", steps: [
    ["Open Settings", "Go to Advanced, then Code Injection."],
    ["Paste the code in the Footer box", "Use the box labeled Footer."],
    ["Click Save", "Open your website. The chat button appears in the corner."],
  ] },
  { id: "shopify", name: "Shopify", steps: [
    ["Open your theme code", "Go to Online Store, then Themes, then Edit code."],
    ["Open theme.liquid", "It is in the Layout folder."],
    ["Paste the code above </body>", "Then click Save and open your store."],
  ] },
  { id: "wordpress", name: "WordPress", steps: [
    ["Install the free plugin WPCode", "Go to Plugins, then Add New, and search for WPCode."],
    ["Add a new snippet", "Go to Code Snippets, then Add Snippet, and choose Add Your Custom Code."],
    ["Paste the code and choose Site Wide Footer", "Set the type to HTML Snippet."],
    ["Turn it on and save", "Open your website. The chat button appears in the corner."],
  ] },
  { id: "webflow", name: "Webflow", steps: [
    ["Open Site settings", "Go to the Custom code tab."],
    ["Paste the code in Footer code", "The box is labeled Footer code."],
    ["Save and publish", "Open your website. The chat button appears in the corner."],
  ] },
  { id: "html", name: "GitHub / GitLab Pages / my own HTML", steps: [
    ["Open your index.html", "Open the HTML file of every page that should show the chat."],
    ["Paste the code above </body>", "Put it on its own line, just before the closing body tag."],
    ["Save and publish", "Commit and push if you use GitHub or GitLab Pages, then refresh your site."],
  ] },
];

const COLORS = ["#4338ca", "#0f766e", "#be123c", "#c2410c", "#1d4ed8", "#14142b"];
// Free plan: presets only. (Pro unlocks custom color, button position and extra instructions.)
const TONES = [
  ["friendly", "Friendly"],
  ["professional", "Professional"],
  ["playful", "Playful"],
  ["concise", "Short and to the point"],
];
const AUDIENCES = [
  ["general", "Everyone"],
  ["kids", "Kids"],
  ["seniors", "Seniors"],
  ["professionals", "Professionals"],
];

const NAV: [Tab, string, string][] = [
  ["overview", "Home", "home"],
  ["settings", "Bot setup", "setup"],
  ["appearance", "Design", "design"],
  ["install", "Add to website", "code"],
  ["reports", "Reports", "chat"],
  ["leads", "Leads", "leads"],
];

const PLAN_DETAILS = [
  { id: "free", name: "Free", price: "$0", tag: "Try it on your site.", popular: false,
    features: ["1 chatbot", "50 messages a day", "Latest 3 leads", "Report totals", "All designs and colors"] },
  { id: "pro", name: "Pro", price: "$9.99", tag: "For a business that gets real visitors.", popular: true,
    features: ["1 chatbot", "300 messages a day", "All leads", "Full reports", "Extra instructions for your bot"] },
  { id: "business", name: "Business", price: "$49.99", tag: "For several sites or brands.", popular: false,
    features: ["3 chatbots", "1,500 messages a day", "Everything in Pro"] },
] as const;

const BOT_COLORS = ["#4338ca", "#16a34a", "#d97706"];

const NAV_COLORS: Record<string, string> = {
  overview: "#4338ca", reports: "#0ea5e9", leads: "#16a34a", appearance: "#db2777", settings: "#d97706", install: "#7c3aed", plan: "#0f766e",
};

function timeAgo(iso: string): string {
  const t = new Date(iso);
  const mins = Math.round((Date.now() - t.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} ${hrs === 1 ? "hour" : "hours"} ago`;
  return t.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

const HEADS: Record<string, [string, string]> = {
  reports: ["Reports", "See what your visitors asked and how well your bot answered. Add answers to the questions it couldn't handle, and it gets better over time."],
  leads: ["Leads", "Visitors who asked to be contacted. Reach out, then mark each lead as Contacted or Done."],
  appearance: ["Design", "Choose how your chat looks and sounds. The preview updates as you change things."],
  settings: ["Bot setup", "What your bot knows about your business. It answers only from this."],
  install: ["Add to website", "Test your bot, then add it to your website."],
  plan: ["Plan", "Your current plan and what each one includes."],
};

const ICONS: Record<string, string> = {
  home: "M3 11l9-8 9 8M5 10v10h14V10",
  chat: "M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.6-.8L3 21l1.9-5.4A8.4 8.4 0 1 1 21 11.5z",
  leads: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21c0-4 4-6 8-6s8 2 8 6",
  design: "M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2-.6-1.2.2-2.5 1.6-2.5H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5z",
  setup: "M4 6h16M4 12h16M4 18h10",
  code: "M8 8l-5 4 5 4M16 8l5 4-5 4M14 5l-4 14",
  plan: "M3 7h18v12H3zM3 11h18",
};

function Icon({ name }: { name: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export default function DashboardPage() {
  const { getToken, isLoaded } = useAuth();
  const { signOut } = useClerk();
  const { user } = useUser();
  const [bot, setBot] = useState<Bot | null>(null);
  const [allBots, setAllBots] = useState<Bot[]>([]);
  const [delOpen, setDelOpen] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm);
  // What is saved on the server. Save is only active when the form differs from it.
  const [baseline, setBaseline] = useState<Form | null>(null);
  const stable = (f: Form) => JSON.stringify(Object.keys(f).sort().map((k) => [k, (f as Record<string, unknown>)[k]]));
  const dirty = !baseline || stable(form) !== stable(baseline);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [answerSaved, setAnswerSaved] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [fbOpen, setFbOpen] = useState(false);
  const [fbText, setFbText] = useState("");
  const [fbBusy, setFbBusy] = useState(false);
  const [fbMsg, setFbMsg] = useState("");
  const [ignoredQ, setIgnoredQ] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [repFilter, setRepFilter] = useState<"all" | "needs" | "answered">("all");
  const [repAll, setRepAll] = useState(false);
  const [repDays, setRepDays] = useState<7 | 30>(30);
  const [tab, setTab] = useState<Tab>("overview");
  const [billing, setBilling] = useState<Billing | null>(null);
  const [billingBusy, setBillingBusy] = useState(false);
  const [acctOpen, setAcctOpen] = useState(false);
  const [acctText, setAcctText] = useState("");
  const [acctBusy, setAcctBusy] = useState(false);
  const [acctErr, setAcctErr] = useState("");
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkRes, setCheckRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [leads, setLeads] = useState<Leads | null>(null);
  // Leads newer than this are "new". Remembered per bot in this browser.
  const [seenAt, setSeenAt] = useState<string>("");
  const isFree = (billing?.plan ?? "free") === "free";
  const weekDelta = (() => {
    const d = report?.daily;
    if (!d || d.length < 14) return null;
    const sum = (xs: { count: number }[]) => xs.reduce((n, x) => n + x.count, 0);
    return sum(d.slice(7)) - sum(d.slice(0, 7));
  })();
  const customized = !!bot && (bot.theme !== "clean" || bot.color !== "#4338ca" || !!bot.title || bot.tone !== "friendly" || bot.audience !== "general" || bot.suggestions.length > 0);
  const [hideSteps, setHideSteps] = useState(false);
  const [wizStep, setWizStep] = useState(1);
  const colorTouched = useRef(false);
  const [tzEdit, setTzEdit] = useState(false);
  const [flags, setFlags] = useState<{ tested: boolean; installed: boolean }>({ tested: false, installed: false });
  const [flagsReady, setFlagsReady] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const autoChecked = useRef(false);
  useEffect(() => {
    try {
      setFlagsReady(true);
      setHideSteps(localStorage.getItem("chattr-steps-done") === "1");
      setFlags({ tested: localStorage.getItem("chattr-tested") === "1", installed: localStorage.getItem("chattr-installed") === "1" });
    } catch {}
  }, []);
  function setFlag(k: "tested" | "installed") {
    setFlags((f) => ({ ...f, [k]: true }));
    try { localStorage.setItem(k === "tested" ? "chattr-tested" : "chattr-installed", "1"); } catch {}
  }
  // A "Saved." or error message belongs to the page it appeared on.
  useEffect(() => {
    setMessage("");
    setError("");
  }, [tab]);

  // Opening Install shows the test chat, which counts as testing the bot.
  useEffect(() => {
    if (tab === "install" && bot) setFlag("tested");
  }, [tab, bot]);
  function dismissSteps() {
    setHideSteps(true);
    try { localStorage.setItem("chattr-steps-done", "1"); } catch {}
  }

  // Calls the API with the logged-in user's token.
  const call = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const token = await getToken();
      const res = await fetch(`${API}${path}`, {
        ...init,
        headers: {
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      return data;
    },
    [getToken]
  );

  // Load the owner's bot (if they have one) when the page opens.
  useEffect(() => {
    if (!isLoaded) return;
    call("/api/bots")
      .then((data) => {
        const list: Bot[] = data.bots;
        setAllBots(list);
        let saved = "";
        try { saved = localStorage.getItem("chatknock-bot") ?? ""; } catch {}
        const first: Bot | undefined = list.find((b) => b.id === saved) ?? list[0];
        if (first) {
          setBot(first);
          const { id: _id, ...rest } = first;
          setForm(rest);
          setBaseline(rest);
        }
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [isLoaded, call]);

  // Load the report whenever the bot is known.
  const botId = bot?.id;
  const loadBilling = useCallback(() => {
    if (!isLoaded) return;
    call("/api/billing").then(setBilling).catch(() => {});
  }, [call, isLoaded]);
  useEffect(loadBilling, [loadBilling]);

  // After paying, Stripe sends us back here. Open the Plan tab and refresh
  // a few times, because the payment confirmation can take a moment to arrive.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (new URLSearchParams(window.location.search).get("billing") !== "success") return;
    setTab("plan");
    // Clean the URL so a refresh doesn't jump back to the Plan tab.
    window.history.replaceState(null, "", "/dashboard");
    const timers = [1500, 4000, 8000].map((ms) => setTimeout(loadBilling, ms));
    return () => timers.forEach(clearTimeout);
  }, [loadBilling]);

  // Coming back from Stripe with the Back button restores the page as it was,
  // including a "busy" button. Reset it whenever the page is shown again.
  useEffect(() => {
    const reset = () => setBillingBusy(false);
    window.addEventListener("pageshow", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("pageshow", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);

  // Quietly look for the chatbot on the owner's site once per visit until it is found.
  useEffect(() => {
    if (!bot || !flagsReady || flags.installed || autoChecked.current) return;
    autoChecked.current = true;
    call(`/api/bots/${bot.id}/check-install`, { method: "POST" })
      .then((d) => { if (d.found) setFlag("installed"); })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot?.id, flagsReady, flags.installed]);

  async function checkInstall() {
    if (!bot) return;
    setCheckBusy(true);
    setCheckRes(null);
    try {
      const d = await call(`/api/bots/${bot.id}/check-install`, { method: "POST" });
      if (d.found) {
        setFlag("installed");
        setCheckRes({ ok: true, text: `Your chatbot is on ${d.domain}.` });
      } else if (d.reached) {
        setCheckRes({ ok: false, text: `We opened ${d.domain} but can't see the code yet. Check the steps above. Some sites only show it after you publish, and a few builders hide it from this check, so open your site and look for the chat button.` });
      } else {
        setCheckRes({ ok: false, text: `We couldn't open ${d.domain}. Check the website address in Bot setup.` });
      }
    } catch (err) {
      setCheckRes({ ok: false, text: err instanceof Error ? err.message : "Something went wrong." });
    }
    setCheckBusy(false);
  }

  async function deleteAccount() {
    setAcctBusy(true);
    setAcctErr("");
    try {
      await call("/api/account", { method: "DELETE", body: JSON.stringify({ confirm: "DELETE" }) });
      await signOut({ redirectUrl: "/" });
    } catch (err) {
      setAcctErr(err instanceof Error ? err.message : "Something went wrong.");
      setAcctBusy(false);
    }
  }

  async function openBilling(kind: "checkout" | "portal", plan?: string) {
    setBillingBusy(true);
    setError("");
    try {
      const data = await call(`/api/billing/${kind}`, { method: "POST", body: JSON.stringify({ plan }) });
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBillingBusy(false);
    }
  }

  // First visit sends the welcome email (the server makes sure it only goes out once).
  useEffect(() => {
    if (!isLoaded) return;
    call("/api/welcome", { method: "POST" }).catch(() => {});
  }, [isLoaded, call]);

  useEffect(() => {
    if (!isLoaded) return;
    call("/api/admin/me").then((d) => setIsAdmin(!!d.admin)).catch(() => setIsAdmin(false));
  }, [isLoaded, call]);

  const loadReport = useCallback(() => {
    if (!botId) return;
    call(`/api/bots/${botId}/report?days=${repDays}`).then(setReport).catch(() => setReport(null));
  }, [botId, call, repDays]);
  useEffect(loadReport, [loadReport]);

  const loadLeads = useCallback(() => {
    if (!botId) return;
    call(`/api/bots/${botId}/leads`).then(setLeads).catch(() => setLeads(null));
  }, [botId, call]);
  useEffect(loadLeads, [loadLeads]);

  // Check for new leads every minute while the dashboard is open.
  useEffect(() => {
    if (!botId) return;
    const timer = setInterval(loadLeads, 60_000);
    return () => clearInterval(timer);
  }, [botId, loadLeads]);

  // Remember when the owner last looked at the Leads tab.
  useEffect(() => {
    if (!botId) return;
    try {
      setSeenAt(localStorage.getItem(`leadsSeen:${botId}`) ?? "");
    } catch {
      setSeenAt("");
    }
  }, [botId]);
  // New leads stay highlighted while the Leads tab is open; leaving the tab marks them as seen.
  useEffect(() => {
    if (tab !== "leads" || !botId) return;
    return () => {
      const now = new Date().toISOString();
      try { localStorage.setItem(`leadsSeen:${botId}`, now); } catch {}
      setSeenAt(now);
    };
  }, [tab, botId]);

  const isNewLead = (l: Lead) => !seenAt || new Date(l.createdAt).getTime() > new Date(seenAt).getTime();
  const newLeads = leads ? leads.leads.filter(isNewLead).length : 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const data = bot
        ? await call(`/api/bots/${bot.id}`, { method: "PUT", body: JSON.stringify(form) })
        : await call("/api/bots", { method: "POST", body: JSON.stringify(form) });
      const wasNew = !bot;
      setBot(data.bot);
      setAllBots((list) => (wasNew ? [...list, data.bot] : list.map((b) => (b.id === data.bot.id ? data.bot : b))));
      try { localStorage.setItem("chatknock-bot", data.bot.id); } catch {}
      const { id: _savedId, ...savedForm } = data.bot as Bot;
      setForm(savedForm);
      setBaseline(savedForm);
      setMessage(wasNew ? "" : "Saved.");
      if (wasNew) setTab("overview");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  // The address shows the open screen (chatknock.com/dashboard?tab=leads), so refresh and shared links return to it.
  const TABS: Tab[] = ["overview", "reports", "leads", "appearance", "settings", "install", "plan"];
  const skipUrlWrite = useRef(false);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab") as Tab | null;
    if (t && TABS.includes(t) && t !== "overview") { skipUrlWrite.current = true; setTab(t); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (skipUrlWrite.current) { skipUrlWrite.current = false; return; }
    const url = new URL(window.location.href);
    if (tab === "overview") url.searchParams.delete("tab"); else url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [tab]);

  const maxBots = ({ free: 1, pro: 1, business: 3 } as Record<string, number>)[billing?.plan ?? "free"] ?? 1;

  function selectBot(b: Bot) {
    setBot(b);
    const { id: _id, ...rest } = b;
    setForm(rest);
    setBaseline(rest);
    setTab("overview");
    setDelOpen(false);
    setMessage("");
    setError("");
    setReport(null);
    setLeads(null);
    try { localStorage.setItem("chatknock-bot", b.id); } catch {}
  }

  function startAdd() {
    setBot(null);
    colorTouched.current = false;
    setColorFromSite(false);
    setForm(emptyForm);
    setBaseline(null);
    setWizStep(1);
    setError("");
    setMessage("");
  }

  async function deleteBot() {
    if (!bot) return;
    setDelBusy(true);
    setError("");
    try {
      await call(`/api/bots/${bot.id}`, { method: "DELETE" });
      const rest = allBots.filter((b) => b.id !== bot.id);
      setAllBots(rest);
      setDelOpen(false);
      if (rest[0]) selectBot(rest[0]);
      else startAdd();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDelBusy(false);
    }
  }

  const [platform, setPlatform] = useState("wix");
  const snippet = bot ? `<script src="${API}/embed.js" data-bot="${bot.id}"></script>` : "";

  async function copySnippet() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const [answering, setAnswering] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [answerBusy, setAnswerBusy] = useState(false);
  const [answerErr, setAnswerErr] = useState("");

  async function submitAnswer(question: string) {
    if (!bot) return;
    setAnswerBusy(true);
    setAnswerErr("");
    try {
      const data = await call(`/api/bots/${bot.id}/answers`, {
        method: "POST",
        body: JSON.stringify({ question, answer: answerText }),
      });
      setBot(data.bot);
      setForm((f) => ({ ...f, context: data.bot.context }));
      setBaseline((b) => (b ? { ...b, context: data.bot.context } : b));
      setAnswering(null);
      setAnswerText("");
      setAnswerSaved(true);
      loadReport();
    } catch (err) {
      setAnswerErr((err as Error).message);
    } finally {
      setAnswerBusy(false);
    }
  }

  async function sendFeedback() {
    setFbBusy(true);
    setFbMsg("");
    try {
      await call("/api/feedback", {
        method: "POST",
        body: JSON.stringify({ message: fbText, page: tab, email: user?.primaryEmailAddress?.emailAddress ?? "" }),
      });
      setFbText("");
      setFbMsg("Thank you! We read every message.");
    } catch (err) {
      setFbMsg((err as Error).message);
    } finally {
      setFbBusy(false);
    }
  }

  async function ignoreQuestion(question: string, undo = false) {
    if (!bot) return;
    try {
      await call(`/api/bots/${bot.id}/questions/ignore`, { method: "POST", body: JSON.stringify({ question, undo }) });
      setIgnoredQ(undo ? null : question);
      loadReport();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const [importUrl, setImportUrl] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [colorFromSite, setColorFromSite] = useState(false);
  const [importMsg, setImportMsg] = useState("");
  const [importErr, setImportErr] = useState("");

  // A bot with no time zone yet gets the browser's, saved quietly, so the chat can tell if you're open now.
  useEffect(() => {
    if (!bot || bot.timezone) return;
    const tz = browserZone();
    if (!tz) return;
    (async () => {
      try {
        const { id: _id, ...rest } = bot;
        const data = await call(`/api/bots/${bot.id}`, { method: "PUT", body: JSON.stringify({ ...rest, timezone: tz }) });
        setBot(data.bot);
        setAllBots((list) => list.map((b) => (b.id === data.bot.id ? data.bot : b)));
        setForm((f) => ({ ...f, timezone: tz }));
        setBaseline((b) => (b ? { ...b, timezone: tz } : b));
      } catch { /* try again next visit */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot?.id]);

  // Setup guide: look up the website's color in the background and pre-select it.
  async function detectWizardColor() {
    try {
      const d = await call("/api/site-color", { method: "POST", body: JSON.stringify({ url: form.domain }) });
      if (d.color && !colorTouched.current) {
        setForm((f) => ({ ...f, color: d.color }));
        setColorFromSite(true);
      }
    } catch { /* the default color stays */ }
  }

  async function importFromWebsite() {
    setImportBusy(true);
    setImportErr("");
    setImportMsg("");
    try {
      const data = await call("/api/import-website", { method: "POST", body: JSON.stringify({ url: importUrl || form.domain, existing: form.context }) });
      setForm((f) => ({ ...f, context: data.text, ...(data.color ? { color: data.color } : {}) }));
      setColorFromSite(!!data.color);
      setImportMsg(`Done. We read ${data.pages} page${data.pages === 1 ? "" : "s"} and combined them with what you wrote.${data.color ? " We also matched your chat color to your website (see Design)." : ""} Review it below, then save.`);
    } catch (err) {
      setImportErr((err as Error).message);
    } finally {
      setImportBusy(false);
    }
  }

  async function setLeadStatus(l: Lead, status: string) {
    if (!bot) return;
    setLeads((cur) => cur && { ...cur, leads: cur.leads.map((x) => (x.id === l.id ? { ...x, status } : x)) });
    try {
      await call(`/api/bots/${bot.id}/leads/${l.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    } catch (err) {
      setError((err as Error).message);
      loadLeads();
    }
  }

  async function deleteLead(l: Lead) {
    if (!bot || !window.confirm(`Delete the lead from ${l.name || l.contact}?`)) return;
    try {
      await call(`/api/bots/${bot.id}/leads/${l.id}`, { method: "DELETE" });
      setLeads((cur) => cur && { ...cur, total: cur.total - 1, leads: cur.leads.filter((x) => x.id !== l.id) });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const newLeadCount = leads ? leads.leads.filter((l) => (l.status ?? "new") === "new").length : 0;
  const leadsHint = newLeadCount > 0
    ? `${newLeadCount} new ${newLeadCount === 1 ? "lead is" : "leads are"} waiting. Reach out, then mark each one Contacted or Done.`
    : "You're all caught up. New leads appear here when visitors leave their details.";
  const STATUS_LABEL: Record<string, string> = { new: "New", contacted: "Contacted", done: "Done" };
  const [leadFilter, setLeadFilter] = useState<"all" | "new" | "contacted" | "done">("all");
  const [copiedLead, setCopiedLead] = useState<number | null>(null);
  async function copyContact(l: Lead) {
    try { await navigator.clipboard.writeText(l.contact); setCopiedLead(l.id); setTimeout(() => setCopiedLead(null), 1500); } catch {}
  }

  const renderUnanswered = (q: QuestionCount) => (
    <li key={q.question}>
      <div className="un-row">
        <span className="un-q">{q.question} <em>{q.count}x</em></span>
        <button type="button" className="btn ghost small"
          onClick={() => { setAnswering(answering === q.question ? null : q.question); setAnswerText(""); setAnswerErr(""); }}>
          {answering === q.question ? "Cancel" : "Add answer"}
        </button>
        <button type="button" className="btn ghost small ignore" onClick={() => ignoreQuestion(q.question)}>Ignore</button>
      </div>
      {answering === q.question && (
        <div className="un-form">
          <textarea autoFocus maxLength={1000} value={answerText} placeholder="Type the answer your bot should give..."
            onChange={(e) => setAnswerText(e.target.value)} />
          <div className="row">
            <button type="button" className="btn small" disabled={answerBusy || !answerText.trim()} onClick={() => submitAnswer(q.question)}>
              {answerBusy ? "Saving..." : "Save answer"}
            </button>
            {answerErr && <span className="error" style={{ margin: 0 }}>{answerErr}</span>}
          </div>
        </div>
      )}
    </li>
  );

  useEffect(() => { window.scrollTo({ top: 0 }); }, [tab]);
  // Close an open "..." menu when you click anywhere else or press Escape.
  useEffect(() => {
    const closeOthers = (e: MouseEvent) => {
      document.querySelectorAll("details.more[open]").forEach((d) => {
        if (!d.contains(e.target as Node)) d.removeAttribute("open");
      });
    };
    const closeAll = (e: KeyboardEvent) => {
      if (e.key === "Escape") document.querySelectorAll("details.more[open]").forEach((d) => d.removeAttribute("open"));
    };
    document.addEventListener("click", closeOthers);
    document.addEventListener("keydown", closeAll);
    return () => {
      document.removeEventListener("click", closeOthers);
      document.removeEventListener("keydown", closeAll);
    };
  }, []);
  // The "Saved" note disappears by itself after 2 seconds.
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(""), 2000);
    return () => clearTimeout(t);
  }, [message]);
  // Warn before closing the tab or leaving with unsaved changes.
  useEffect(() => {
    if (!bot || !dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [bot, dirty]);

  const update = (field: keyof Form, value: string | boolean) =>
    setForm((f) => ({ ...f, [field]: value }));

  return (
    <div className="app">
      <aside className="app-side">
        <button type="button" className="app-brand" onClick={() => setTab("overview")} aria-label="Chatknock home"><Logo size={28} />Chatknock</button>
        {allBots.length > 0 && (maxBots > 1 || allBots.length > 1) && (
          <div className="bot-list" role="group" aria-label="Your chatbots">
            <p className="bot-list-title">Your chatbots</p>
            {allBots.map((b, i) => (
              <button key={b.id} type="button" className={`bot-item${bot?.id === b.id ? " on" : ""}`} aria-current={bot?.id === b.id ? "true" : undefined} onClick={() => selectBot(b)}>
                <i className="bot-av" style={{ background: BOT_COLORS[i % BOT_COLORS.length] }}>{(b.name.trim()[0] ?? "?").toUpperCase()}</i>
                <span>{b.name}</span>
                {b.paused && <em className="bot-paused">Paused</em>}
              </button>
            ))}
            {!bot && (
              <span className="bot-item on"><i className="bot-av" style={{ background: "#9ca3af" }}>+</i><span>New chatbot</span></span>
            )}
            {allBots.length < maxBots ? (
              !bot ? null : <button type="button" className="bot-item add" onClick={startAdd}>+ Add chatbot</button>
            ) : (
              <p className="bot-list-full">Your plan allows {maxBots} chatbot{maxBots === 1 ? "" : "s"}.</p>
            )}
          </div>
        )}
        {bot && (
          <nav className="app-nav" aria-label="Main">
            {NAV.map(([id, label, icon]) => (
              <button key={id} type="button" className={tab === id ? "nav-item on" : "nav-item"} style={{ "--ic": NAV_COLORS[id] } as React.CSSProperties} onClick={() => setTab(id)}>
                <Icon name={icon} />
                <span>{label}</span>
                {id === "leads" && newLeads > 0 && tab !== "leads" && <em className="nav-count">{newLeads}</em>}
                {id === "install" && flagsReady && !flags.installed && <i className="nav-dot" title="Not on your website yet" />}
              </button>
            ))}
          </nav>
        )}
        <div className="app-side-foot">
          {bot && (
            <button type="button" className={tab === "plan" ? "nav-item on" : "nav-item"} onClick={() => setTab("plan")}>
              <Icon name="plan" />
              <span>Plan</span>
              <em className="nav-plan">{PLANS.find((p) => p.id === (billing?.plan ?? "free"))?.name}</em>
            </button>
          )}
          <Link className="side-link" href="/contact" target="_blank">Help and support</Link>
          <button type="button" className="side-link" onClick={() => { setFbOpen(true); setFbMsg(""); }}>Send feedback</button>
          {isAdmin && <Link className="side-link" href="/dashboard/admin">Admin</Link>}
          <button type="button" className="side-link" onClick={() => signOut({ redirectUrl: "/" })}>Sign out</button>
          <span className="side-legal"><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link></span>
          <div className="app-user"><UserButton showName /></div>
        </div>
      </aside>

      {fbOpen && (
        <div className="fb-back" onClick={() => setFbOpen(false)}>
          <div className="fb-box" role="dialog" aria-label="Send feedback" onClick={(e) => e.stopPropagation()}>
            <h2>Send feedback</h2>
            <p className="hint">Tell us what is confusing, what is missing, or what you like. We read every message.</p>
            <textarea autoFocus maxLength={2000} value={fbText} placeholder="Type your message..." onChange={(e) => setFbText(e.target.value)} />
            <div className="row">
              <button type="button" className="btn small" disabled={fbBusy || !fbText.trim()} onClick={sendFeedback}>{fbBusy ? "Sending..." : "Send"}</button>
              <button type="button" className="btn ghost small" onClick={() => setFbOpen(false)}>Close</button>
              {fbMsg && <span className="hint" style={{ margin: 0 }}>{fbMsg}</span>}
            </div>
          </div>
        </div>
      )}
      <main className="app-main">
        <div className="app-inner">
      {bot?.paused && (
        <div className="paused-note" role="status">
          <div>
            <b>This chatbot is paused.</b>
            <p>Your plan allows {maxBots} chatbot{maxBots === 1 ? "" : "s"}, so only your oldest {maxBots === 1 ? "one is" : `${maxBots} are`} running. The chat is hidden on this website. Upgrade to turn it back on, or delete a chatbot you don&apos;t need.</p>
          </div>
          <button type="button" className="btn small" onClick={() => setTab("plan")}>See plans</button>
        </div>
      )}
      {loading ? (
        <p>Loading...</p>
      ) : (
        <>
          {bot && tab === "overview" && (
            <>
              <header className="banner">
                <div>
                  <p className="banner-kicker">Dashboard</p>
                  <h1>{user?.firstName ? `Welcome back, ${user.firstName}` : "Welcome back"}</h1>
                  <p className="banner-sub"><span className={bot.enabled && flags.installed ? "dot on" : "dot"} />{!bot.enabled ? `${bot.name} is off` : flags.installed ? `${bot.name} is online and answering visitors 24/7` : `${bot.name} is ready. It's not on your website yet.`}</p>
                </div>
                <div className="row">
                  <button type="button" className="btn light" onClick={copySnippet}>{copied ? "Copied!" : "Copy install code"}</button>
                  <button type="button" className="btn ghost-light" onClick={() => setTab("reports")}>View reports</button>
                </div>
              </header>

              {!!report?.limitHitsToday && (
                <div className="banner-warn">
                  <span className="ic">⚠️</span>
                  <div>
                    <b>{bot.name} hit today&apos;s message limit</b>
                    <span>{report.limitHitsToday} {report.limitHitsToday === 1 ? "visitor didn't" : "visitors didn't"} get an answer today. Upgrade for a higher daily limit.</span>
                  </div>
                  <button type="button" className="btn small" onClick={() => setTab("plan")}>See plans</button>
                </div>
              )}

              {(!hideSteps || (flagsReady && !flags.installed)) && (() => {
                const doneCount = [bot.context.trim().length > 20, customized, flags.tested, flags.installed].filter(Boolean).length;
                return (
                <div className="card steps">
                  <div className="steps-top">
                    <h2>Get your chatbot live</h2>
                    {!flags.installed && <div className="steps-prog"><small>{doneCount} of 4 done</small><div className="bar"><i style={{ width: `${doneCount * 25}%` }} /></div></div>}
                    {flags.installed && <button type="button" className="link" onClick={dismissSteps}>Hide</button>}
                  </div>
                  <ol>
                    <li className={bot.context.trim().length > 20 ? "done" : ""}>
                      <span className="tick" /><button type="button" className="link" onClick={() => setTab("settings")}>Tell it about your business</button>
                    </li>
                    <li className={customized ? "done" : ""}>
                      <span className="tick" /><button type="button" className="link" onClick={() => setTab("appearance")}>Make it look like your brand</button>
                    </li>
                    <li className={flags.tested ? "done" : ""}>
                      <span className="tick" /><button type="button" className="link" onClick={() => setTab("install")}>Test your chatbot</button>
                    </li>
                    <li className={flags.installed ? "done" : ""}>
                      <span className="tick" /><button type="button" className="link" onClick={() => setTab("install")}>Add it to your website</button>
                      {!flags.installed && <button type="button" className="btn small" onClick={() => setTab("install")}>Add it now</button>}
                    </li>
                  </ol>
                </div>
                );
              })()}

              <div className="home-grid">
                <div>
                  {report && (
                    <div className="stats">
                      <button type="button" className="stat-card c-indigo" onClick={() => setTab("reports")}>
                        <span className="stat-ico"><Icon name="chat" /></span>
                        <span className="num">{report.total}</span>
                        <span className="stat-label">Questions, {report.days} days</span>
                        {weekDelta !== null && <span className="stat-trend">{weekDelta >= 0 ? "+" : ""}{weekDelta} vs last week</span>}
                      </button>
                      <button type="button" className="stat-card c-green" onClick={() => setTab("leads")}>
                        <span className="stat-ico"><Icon name="leads" /></span>
                        <span className="num">{newLeads}</span>
                        <span className="stat-label">New {newLeads === 1 ? "lead" : "leads"}</span>
                        <span className="stat-trend">View leads &rarr;</span>
                      </button>
                      <button type="button" className="stat-card c-amber" onClick={() => setTab("reports")}>
                        <span className="stat-ico"><Icon name="setup" /></span>
                        <span className="num">{report.unansweredCount}</span>
                        <span className="stat-label">Couldn&apos;t answer</span>
                        <span className="stat-trend">Fix them &rarr;</span>
                      </button>
                    </div>
                  )}
                  {newLeads > 0 && (
                    <button type="button" className="note" onClick={() => setTab("leads")}>
                      <b>{newLeads} new {newLeads === 1 ? "lead" : "leads"}</b> waiting for you <span aria-hidden="true">&rarr;</span>
                    </button>
                  )}
                  {report?.daily && (
                    <div className="card">
                      <h2 style={{ marginBottom: 4 }}>Questions per day</h2>
                      <p className="hint" style={{ marginTop: 0 }}>Last 14 days</p>
                      <div className="bars" role="img" aria-label="Questions per day for the last 14 days">
                        {report.daily.map((d) => {
                          const max = Math.max(1, ...report.daily!.map((x) => x.count));
                          return <div key={d.day} className="bar" title={`${d.day}: ${d.count}`}><i style={{ height: `${Math.max(d.count ? 8 : 2, (d.count / max) * 100)}%` }} /></div>;
                        })}
                      </div>
                      <div className="bar-axis"><span>{report.daily[0].day.slice(5)}</span><span>Today</span></div>
                    </div>
                  )}
                  {report && report.unansweredCount > 0 && (
                    <div className="card">
                      <h2>Questions it couldn&apos;t answer</h2>
                      {report.limited ? (
                        <p className="hint">Your bot couldn&apos;t answer {report.unansweredCount} {report.unansweredCount === 1 ? "question" : "questions"}. <button type="button" className="link" onClick={() => setTab("plan")}>See which ones with Pro</button></p>
                      ) : (
                        <>
                          <ul className="unans">
                            {report.unanswered.slice(0, 5).map((q) => (
                              renderUnanswered(q)
                            ))}
                          </ul>
                          <p className="hint">Type the answer and your bot will use it from the next message.</p>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div>
                  <h2 className="side-title">Your chatbot</h2>
                  <div className="test-frame">
                    <iframe title="Your chatbot" src={`${API}/widget/${bot.id}`} sandbox="allow-scripts allow-same-origin" />
                  </div>
                  <p className="hint" style={{ textAlign: "center", marginTop: 12 }}>
                    This is your real chatbot. <button type="button" className="link" onClick={() => setTab("appearance")}>Change design</button>
                  </p>
                </div>
              </div>
            </>
          )}

          {bot && tab !== "overview" && HEADS[tab] && (
            <header className="app-head">
              <div>
                <h1>{HEADS[tab][0]}</h1>
                <p className="hint">{tab === "leads" && leads && leads.total > 0 ? leadsHint : HEADS[tab][1]}</p>
              </div>
              {(tab === "appearance" || tab === "settings") && (
                <div className="head-save">
                  {message && (
                    <span className="ok" key={message + saving}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      {message}
                    </span>
                  )}
                  {error && <span className="error">{error}</span>}
                  <button className="btn" type="submit" form={tab === "appearance" ? "design-form" : "setup-form"} disabled={saving || !dirty} title={dirty ? undefined : "No changes to save"}>
                    {saving ? "Saving..." : "Save"}
                  </button>
                </div>
              )}
            </header>
          )}

          {bot && baseline && dirty && (tab === "appearance" || tab === "settings") && (
            <div className="unsaved" role="status">
              <span><i />You have unsaved changes</span>
              <button type="button" className="unsaved-discard" onClick={() => { setForm(baseline); setColorFromSite(false); setMessage(""); setError(""); }}>Discard</button>
              <button type="submit" form={tab === "appearance" ? "design-form" : "setup-form"} className="unsaved-save" disabled={saving}>
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          )}

          {bot && tab === "reports" && report && report.total === 0 && (
            <div className="card empty">
              <h2>No questions yet</h2>
              <p>When visitors start asking your bot questions, you&apos;ll see them here, including the ones it couldn&apos;t answer.</p>
              <button type="button" className="btn" onClick={() => setTab("install")}>Add it to your website</button>
            </div>
          )}

          {bot && tab === "reports" && report && report.total > 0 && (
            <>
              <div className="rep-top">
                <div className="card rate">
                  <div className="rate-head">
                    <h2>Answer rate</h2>
                    <div className="rate-tools">
                      <div className="seg small" role="tablist" aria-label="Time range">
                        {([7, 30] as const).map((d) => (
                          <button key={d} type="button" role="tab" aria-selected={repDays === d} className={repDays === d ? "seg-btn on" : "seg-btn"} onClick={() => setRepDays(d)}>{d} days</button>
                        ))}
                      </div>
                      <button className="btn ghost small" type="button" onClick={loadReport}>
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" /></svg>
                        Refresh
                      </button>
                    </div>
                  </div>
                  <div className="rate-line">
                    <span className="rate-num">{Math.round(((report.total - report.unansweredCount) / report.total) * 100)}%</span>
                    <p className="hint">{report.total - report.unansweredCount} of {report.total} questions answered in the last {report.days} days.{report.unansweredCount > 0 && <> <b>{report.unansweredCount} {report.unansweredCount === 1 ? "needs" : "need"} an answer.</b></>}</p>
                  </div>
                  <div className="rate-bar"><i style={{ width: `${Math.round(((report.total - report.unansweredCount) / report.total) * 100)}%` }} /></div>
                </div>
              </div>

              {report.limited ? (
                <div className="card upsell">
                  <h2>See what visitors are asking</h2>
                  <p>Your bot couldn&apos;t answer {report.unansweredCount} {report.unansweredCount === 1 ? "question" : "questions"}. Upgrade to Pro to see which ones, and the questions asked most often.</p>
                  <button type="button" className="btn" onClick={() => setTab("plan")}>See Pro</button>
                </div>
              ) : (
                <div className="card qlist">
                  {ignoredQ && (
                    <div className="note static">
                      <span>
                        Ignored &ldquo;{ignoredQ}&rdquo;. It no longer counts in your answer rate.
                        <button type="button" className="link" onClick={() => ignoreQuestion(ignoredQ, true)}> Undo</button>
                      </span>
                      <button type="button" className="note-x" aria-label="Dismiss" onClick={() => setIgnoredQ(null)}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    </div>
                  )}
                  {answerSaved && (
                    <div className="note static">
                      <span>
                        Saved. The answer was added to your business info in <button type="button" className="link" onClick={() => setTab("settings")}>Bot setup</button>, and your bot will use it from the next message.
                      </span>
                      <button type="button" className="note-x" aria-label="Dismiss" onClick={() => setAnswerSaved(false)}>
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
                      </button>
                    </div>
                  )}
                  {(() => {
                    const need = new Set(report.unanswered.map((q) => q.question));
                    const all = [...report.topQuestions, ...report.unanswered.filter((q) => !report.topQuestions.some((t) => t.question === q.question))];
                    const max = Math.max(1, ...all.map((q) => q.count));
                    const shown = all.filter((q) => repFilter === "all" || (repFilter === "needs") === need.has(q.question));
                    const visible = repAll ? shown : shown.slice(0, 8);
                    return (
                      <>
                        <div className="seg" role="tablist" aria-label="Filter questions">
                          {([["all", "All", all.length], ["needs", "Needs answer", need.size], ["answered", "Answered", all.length - need.size]] as const).map(([f, label, n]) => (
                            <button key={f} type="button" role="tab" aria-selected={repFilter === f} className={`seg-btn${repFilter === f ? " on" : ""}${f === "needs" && n > 0 ? " hot warn" : ""}`} onClick={() => { setRepFilter(f); setRepAll(false); }}>
                              {f === "needs" && n > 0 && <span className="seg-dot" aria-hidden="true" />}
                              {label} <em>{n}</em>
                            </button>
                          ))}
                        </div>
                        {shown.length === 0 ? (
                          <p className="hint">{repFilter === "needs" ? "Nothing here. Your bot answered everything." : "No questions yet."}</p>
                        ) : (
                          <ul className="qrows">
                            {visible.map((q) => {
                              const needs = need.has(q.question);
                              return (
                                <li key={q.question}>
                                  <div className="un-row">
                                    <span className="un-q">{q.question}</span>
                                    <span className="q-meta">
                                      <span className={needs ? "chip st-contacted" : "chip st-new"}><i />{needs ? "Needs answer" : "Answered"}</span>
                                      <b>{q.count}</b>
                                      {needs && (
                                        <button type="button" className="btn ghost small"
                                          onClick={() => { setAnswering(answering === q.question ? null : q.question); setAnswerText(""); setAnswerErr(""); }}>
                                          {answering === q.question ? "Cancel" : "Add answer"}
                                        </button>
                                      )}
                                      {needs && (
                                        <button type="button" className="btn ghost small ignore" onClick={() => ignoreQuestion(q.question)}>Ignore</button>
                                      )}
                                    </span>
                                  </div>
                                  <span className="rk-bar"><i style={{ width: `${(q.count / max) * 100}%` }} /></span>
                                  {needs && answering === q.question && (
                                    <div className="un-form">
                                      <textarea autoFocus maxLength={1000} value={answerText} placeholder="Type the answer your bot should give..."
                                        onChange={(e) => setAnswerText(e.target.value)} />
                                      <div className="row">
                                        <button type="button" className="btn small" disabled={answerBusy || !answerText.trim()} onClick={() => submitAnswer(q.question)}>
                                          {answerBusy ? "Saving..." : "Save answer"}
                                        </button>
                                        {answerErr && <span className="error" style={{ margin: 0 }}>{answerErr}</span>}
                                      </div>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        {shown.length > 8 && (
                          <button type="button" className="link" onClick={() => setRepAll(!repAll)}>{repAll ? "Show fewer" : `Show all ${shown.length}`}</button>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </>
          )}

          {bot && tab === "leads" && (
            <>
              {!form.collectLeads && (
                <div className="note static">Collecting contact details is off. Turn it on in <button type="button" className="link" onClick={() => setTab("settings")}>Bot setup</button>.</div>
              )}
              {!leads || leads.total === 0 ? (
                <div className="card empty">
                  <h2>No leads yet</h2>
                  <p>When the bot can&apos;t answer a question, visitors can leave their email or phone. It will show up here.</p>
                  <button type="button" className="btn secondary" onClick={() => setTab("install")}>Add it to your website</button>
                </div>
              ) : (
                <div className="card leadlist">
                  <div className="rate-head">
                    <h2>{leads.total} {leads.total === 1 ? "lead" : "leads"}</h2>
                    <button className="btn ghost small" type="button" onClick={loadLeads}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5" /></svg>
                      Refresh
                    </button>
                  </div>
                  <div className="seg" role="tablist" aria-label="Filter leads">
                    {(["all", "new", "contacted", "done"] as const).map((f) => {
                      const n = f === "all" ? leads.leads.length : leads.leads.filter((l) => (l.status ?? "new") === f).length;
                      return (
                        <button key={f} type="button" role="tab" aria-selected={leadFilter === f} className={`seg-btn${leadFilter === f ? " on" : ""}${f === "new" && n > 0 ? " hot" : ""}`} onClick={() => setLeadFilter(f)}>
                          {f === "new" && n > 0 && <span className="seg-dot" aria-hidden="true" />}
                          {f === "all" ? "All" : f === "new" ? "New" : f === "contacted" ? "Contacted" : "Done"} <em>{n}</em>
                        </button>
                      );
                    })}
                  </div>
                  {leads.leads.filter((l) => leadFilter === "all" || (l.status ?? "new") === leadFilter).length === 0 && (
                    <p className="hint" style={{ margin: "16px 0 0" }}>No leads with this status.</p>
                  )}
                  <ul>
                    {leads.leads.filter((l) => leadFilter === "all" || (l.status ?? "new") === leadFilter).map((l) => (
                      <li key={l.id} className={l.status === "done" ? "lead-done" : ""}>
                        <span className="avatar">{(l.name || l.contact).trim().charAt(0).toUpperCase()}</span>
                        <div className="lead-main">
                          <b>{l.name || l.contact}</b>
                          <span className="lead-contact">
                            <a href={/@/.test(l.contact) ? `mailto:${l.contact}` : `tel:${l.contact.replace(/[^\d+]/g, "")}`}>{l.contact}</a>
                            <button type="button" className="icon-btn" onClick={() => copyContact(l)} aria-label="Copy contact" title="Copy">
                              {copiedLead === l.id ? (
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#15803d" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
                              ) : (
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></svg>
                              )}
                            </button>
                          </span>
                          {l.question && <span className="lead-q">Asked: {l.question}</span>}
                        </div>
                        <div className="lead-side">
                          <time className="lead-time" title={new Date(l.createdAt).toLocaleString()}>{timeAgo(l.createdAt)}</time>
                          <div className="st-toggle" role="group" aria-label="Lead status">
                            {(["new", "contacted", "done"] as const).map((st) => {
                              const on = (l.status ?? "new") === st;
                              return (
                                <button key={st} type="button" aria-pressed={on} className={on ? `on st-${st}` : ""}
                                  onClick={() => { if (!on) setLeadStatus(l, st); }}>
                                  {on && <i />}{STATUS_LABEL[st]}
                                </button>
                              );
                            })}
                          </div>
                          <details className="more">
                            <summary aria-label="More actions">&middot;&middot;&middot;</summary>
                            <div className="more-menu"><button type="button" onClick={() => deleteLead(l)}>Delete lead</button></div>
                          </details>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {leads.limited && (
                    <p className="hint">You have more leads than shown. <button type="button" className="link" onClick={() => setTab("plan")}>Upgrade to Pro</button> to see all of them.</p>
                  )}
                </div>
              )}
            </>
          )}

          {bot && tab === "appearance" && (
            <form id="design-form" className="design" onSubmit={save}>
              <div className="design-grid">
                <div className="design-forms">
                  <section className="card">
                    <h2>Look</h2>
                    <label>Design</label>
                    <div className="theme-cards" style={{ "--pv": form.color } as React.CSSProperties}>
                      {THEMES.map((t) => (
                        <button key={t.id} type="button" className={form.theme === t.id ? "theme-card on" : "theme-card"} onClick={() => update("theme", t.id)}>
                          <span className={`mini mini-${t.id}`}>
                            <i className="mini-head" />
                            <i className="mini-bot" />
                            <i className="mini-you" />
                          </span>
                          <b>{t.name}</b>
                          <span className="theme-text">{t.text}</span>
                        </button>
                      ))}
                    </div>

                    <label>Color</label>
                    <div className="swatches">
                      {COLORS.map((c) => (
                        <button key={c} type="button" aria-label={`Use color ${c}`}
                          className={form.color === c ? "swatch on" : "swatch"} style={{ background: c }}
                          onClick={() => update("color", c)} />
                      ))}
                      <label className="custom-color">
                        <input type="color" aria-label="Pick any color" value={/^#[0-9a-f]{6}$/i.test(form.color) ? form.color : "#4338ca"}
                          onChange={(e) => { setColorFromSite(false); update("color", e.target.value); }} />
                        <span>Pick your own</span>
                      </label>
                      <input type="text" aria-label="Color code" className="hex" value={form.color} maxLength={7} spellCheck={false}
                        onChange={(e) => {
                          let v = e.target.value.trim();
                          if (v && !v.startsWith("#")) v = "#" + v;
                          setColorFromSite(false);
                          update("color", v);
                        }} />
                    </div>
                    {colorFromSite && <p className="hint">We matched this color to your website. Change it anytime.</p>}

                    <label htmlFor="textColor">Text color on the color</label>
                    <select id="textColor" value={form.textColor} onChange={(e) => update("textColor", e.target.value)}>
                      <option value="auto">Auto (best for readability)</option>
                      <option value="white">White</option>
                      <option value="dark">Dark</option>
                    </select>

                    <div className="two">
                      <div>
                        <label htmlFor="title">Chat title</label>
                        <input id="title" type="text" value={form.title} maxLength={40}
                          placeholder={form.name || "Your business name"}
                          onChange={(e) => update("title", e.target.value)} />
                      </div>
                      <div>
                        <label htmlFor="position">Button position</label>
                        <select id="position" value={form.position} onChange={(e) => update("position", e.target.value)}>
                          <option value="right">Bottom right</option>
                          <option value="left">Bottom left</option>
                        </select>
                      </div>
                    </div>

                    <label htmlFor="buttonLabel">Button text</label>
                    <input id="buttonLabel" type="text" value={form.buttonLabel} maxLength={24}
                      placeholder={THEMES.find((t) => t.id === form.theme)?.label || "No text, icon only"}
                      onChange={(e) => update("buttonLabel", e.target.value)} />
                    <p className="hint">Leave blank to use the design&apos;s own wording. Works with any design.</p>
                  </section>

                  <section className="card">
                    <h2>Voice</h2>
                    <div className="two">
                      <div>
                        <label htmlFor="tone">How it talks</label>
                        <select id="tone" value={form.tone} onChange={(e) => update("tone", e.target.value)}>
                          {TONES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="audience">Who it talks to</label>
                        <select id="audience" value={form.audience} onChange={(e) => update("audience", e.target.value)}>
                          {AUDIENCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </div>
                    </div>

                    <label htmlFor="instructions">Extra instructions (optional){isFree && <span className="pro">Pro</span>}</label>
                    <textarea id="instructions" value={form.instructions} maxLength={500} style={{ minHeight: 90 }} disabled={isFree}
                      placeholder="For example: mention our weekend sale when it fits."
                      onChange={(e) => update("instructions", e.target.value)} />
                    <p className="hint">
                      {isFree ? (
                        <>Extra instructions are part of <a href="#" onClick={(e) => { e.preventDefault(); setTab("plan"); }}>Pro</a>.</>
                      ) : (
                        <>{form.instructions.length}/500. This changes how the bot speaks, not what it knows.</>
                      )}
                    </p>
                  </section>
                </div>

                <aside className="design-preview">
                  <p className="preview-label">Live preview</p>
                  <div className={`preview theme-${form.theme}`} aria-label="Preview" style={{ "--pv": form.color } as React.CSSProperties}>
                    <div className="pv-window">
                      <div className="pv-head">{form.title || form.name || "Your business"}</div>
                      <div className="pv-body">
                        <div className="pv-bot">{form.greeting}</div>
                        {form.suggestions.filter((q) => q.trim()).length > 0 && (
                          <div className="pv-chips">
                            {form.suggestions.filter((q) => q.trim()).map((q, i) => (
                              <span key={i} style={{ color: form.color, borderColor: form.color }}>{q}</span>
                            ))}
                          </div>
                        )}
                        <div className="pv-you" style={{ background: form.color, color: onColor(form.color, form.textColor) }}>What are your hours?</div>
                        <div className="pv-bot">We&apos;re open every day from 9 to 6.</div>
                      </div>
                      <div className="pv-input"><span>Type your question...</span><b style={{ background: form.color, color: onColor(form.color, form.textColor) }}>Send</b></div>
                    </div>
                    <div className={form.position === "left" ? "pv-launch left" : "pv-launch"} style={{ background: form.color, color: onColor(form.color, form.textColor) }}>
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.6-.8L3 21l1.9-5.4A8.4 8.4 0 1 1 21 11.5z" />
                      </svg>
                      {(() => {
                        const label = form.buttonLabel || THEMES.find((t) => t.id === form.theme)?.label || "";
                        return label ? <span>{label}</span> : null;
                      })()}
                    </div>
                  </div>
                </aside>
              </div>
            </form>
          )}

          {!bot && (
            <form className="wizard" onSubmit={(e) => { if (wizStep === 1) { e.preventDefault(); colorTouched.current = false; setForm((f) => ({ ...f, timezone: f.timezone || browserZone() })); detectWizardColor(); setWizStep(2); } else if (wizStep === 2) { e.preventDefault(); setWizStep(3); } else save(e); }}>
              <div className="wiz-dots" aria-label={`Step ${wizStep} of 3`}>
                {[1, 2, 3].map((n) => <i key={n} className={n <= wizStep ? "on" : ""} />)}
              </div>
              {wizStep === 1 ? (
                <>
                  <h1>Let&apos;s set up your chatbot</h1>
                  <p className="lead">Three quick steps. It takes about two minutes.</p>
                  <label htmlFor="name">What&apos;s your business called?</label>
                  <input id="name" type="text" value={form.name} maxLength={80} required autoFocus placeholder="Joe's Pizza"
                    onChange={(e) => update("name", e.target.value)} />
                  <label htmlFor="domain">What&apos;s your website?</label>
                  <input id="domain" type="text" value={form.domain} required placeholder="joespizza.com"
                    onChange={(e) => update("domain", e.target.value)} />
                  <p className="hint">The chat will only work on this website.</p>
                  <div className="row" style={{ marginTop: 24 }}>
                    <button className="btn">Continue</button>
                  </div>
                </>
              ) : wizStep === 2 ? (
                <>
                  <h1>What should your chatbot know?</h1>
                  <p className="lead">It answers visitors only from what you write here. Include opening hours, services, prices, your area and how to reach you.</p>
                  <textarea id="context" value={form.context} maxLength={8000} required autoFocus
                    placeholder="Hours, services, prices, service area, how to book, phone number..."
                    onChange={(e) => update("context", e.target.value)} />
                  <p className="hint">
                    Not sure what to write?{" "}
                    <button type="button" className="link" onClick={() => update("context", `${form.name || "We"} is open Monday to Friday, 9am to 6pm, and Saturday 10am to 4pm. Closed on Sunday.\n\nServices and prices:\n- Service one: $00\n- Service two: $00\n\nWe serve: your city and nearby areas.\nTo book or ask a question: call 000-000-0000 or email hello@${(form.domain || "").trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "") || "yourwebsite.com"}.\n\nCommon questions:\n- Do you offer refunds? Yes, within 30 days.`)}>Use a template</button>{" "}
                    and replace it with your details. You can change it any time.
                  </p>
                  <div className="row" style={{ marginTop: 24 }}>
                    <button type="button" className="btn secondary" onClick={() => setWizStep(1)}>Back</button>
                    <button className="btn">Continue</button>
                  </div>
                </>
              ) : (
                <>
                  <h1>Pick your look</h1>
                  <p className="lead">This is the chat button your visitors will see.{colorFromSite ? " We matched it to your website." : ""}</p>
                  <div className="wiz-preview" aria-hidden="true">
                    <span className="wiz-preview-bar"><i /><i /><i /></span>
                    <span className="wiz-preview-name">{form.name || "Your business"}</span>
                    <span className="wiz-preview-btn" style={{ background: form.color }}>
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.6-.8L3 21l1.9-5.4A8.4 8.4 0 1 1 21 11.5z" /></svg>
                    </span>
                  </div>
                  <label>Choose a color</label>
                  <div className="swatches">
                    {!COLORS.includes(form.color) && /^#[0-9a-f]{6}$/i.test(form.color) && (
                      <button type="button" aria-label={`Selected color ${form.color}`} className="swatch on" style={{ background: form.color }} />
                    )}
                    {COLORS.map((c) => (
                      <button key={c} type="button" aria-label={`Use color ${c}`}
                        className={form.color === c ? "swatch on" : "swatch"} style={{ background: c }}
                        onClick={() => { colorTouched.current = true; setColorFromSite(false); update("color", c); }} />
                    ))}
                    <label className="custom-color">
                      <input type="color" aria-label="Pick any color" value={/^#[0-9a-f]{6}$/i.test(form.color) ? form.color : "#4338ca"}
                        onChange={(e) => { colorTouched.current = true; setColorFromSite(false); update("color", e.target.value); }} />
                      <span>Pick your own</span>
                    </label>
                  </div>
                  <p className="hint">{colorFromSite ? "The first color is matched to your website. Click any color to try it." : "Click a color to try it, or choose your own. The button above updates right away."}</p>
                  <div className="row" style={{ marginTop: 24 }}>
                    <button type="button" className="btn secondary" onClick={() => setWizStep(2)}>Back</button>
                    <button className="btn" disabled={saving}>{saving ? "Creating..." : "Create my chatbot"}</button>
                  </div>
                  {error && <p className="error">{error}</p>}
                </>
              )}
            </form>
          )}

          {bot && tab === "settings" && (
            <form id="setup-form" className="setup" onSubmit={save}>
              <section className="card">
                <h2>Your business</h2>
                <div className="two">
                  <div>
                    <label htmlFor="name">Business name</label>
                    <input id="name" type="text" value={form.name} maxLength={80} required
                      onChange={(e) => update("name", e.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="domain">Your website</label>
                    <input id="domain" type="text" value={form.domain} placeholder="mybusiness.com" required
                      onChange={(e) => update("domain", e.target.value)} />
                  </div>
                </div>
                <p className="hint">The chat only works on this website (and its subdomains).</p>
                <label htmlFor="timezone">Time zone</label>
                {tzEdit ? (
                  <select id="timezone" value={form.timezone} onChange={(e) => update("timezone", e.target.value)}>
                    {zoneList(form.timezone).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
                  </select>
                ) : (
                  <p id="timezone" style={{ margin: "4px 0 0" }}>
                    <b>{form.timezone ? form.timezone.replace(/_/g, " ") : "Detecting..."}</b>{" "}
                    <button type="button" className="link" onClick={() => setTzEdit(true)}>Change</button>
                  </p>
                )}
                <p className="hint">Detected from your browser. Lets the chat answer &quot;Are you open right now?&quot; using your opening hours.</p>
              </section>

              <section className="card">
                <h2>What your bot knows</h2>
                <p className="hint" style={{ marginTop: 0 }}>The chatbot answers only from this. Include hours, services, prices, your area, how to book and how to reach you. The more specific, the better.</p>
                <button type="button" className="import-toggle" onClick={() => setImportOpen((o) => !o)} aria-expanded={importOpen}>
                  {importOpen ? "Hide import" : "Fill this in from your website"}{isFree && <span className="pro">Pro</span>}
                </button>
                {(importOpen || importBusy || !!importMsg || !!importErr) && <div className="import-box">
                  <div className="import-row">
                    <input type="text" aria-label="Website address" value={importUrl} placeholder={form.domain || "yourwebsite.com"} disabled={isFree}
                      onChange={(e) => setImportUrl(e.target.value)} />
                    {isFree ? (
                      <button type="button" className="btn secondary" onClick={() => setTab("plan")}>See Pro</button>
                    ) : (
                      <button type="button" className="btn secondary" disabled={importBusy} onClick={importFromWebsite}>
                        {importBusy ? "Reading your site..." : "Import"}
                      </button>
                    )}
                  </div>
                  <p className="hint" style={{ margin: "6px 0 0" }}>
                    {isFree ? "Pro reads your website and fills this in for you." : "Reads your public pages. Nothing is saved until you press Save."}
                  </p>
                  {importMsg && <p className="ok" style={{ margin: "8px 0 0" }}>{importMsg}</p>}
                  {importErr && <p className="error" style={{ margin: "8px 0 0" }}>{importErr}</p>}
                </div>}
                <textarea id="context" aria-label="Business information" value={form.context} maxLength={8000} required
                  placeholder="Hours, services, prices, service area, how to book, phone number..."
                  onChange={(e) => update("context", e.target.value)} />
                <p className="hint counter">{form.context.length} / 8000</p>
              </section>

              <section className="card">
                <h2>In the chat</h2>
                <label htmlFor="greeting">First message</label>
                <input id="greeting" type="text" value={form.greeting} maxLength={200} required
                  onChange={(e) => update("greeting", e.target.value)} />

                <label htmlFor="suggestions">Suggested questions (optional)</label>
                <textarea id="suggestions" style={{ minHeight: 110 }} value={form.suggestions.join("\n")}
                  placeholder={"What are your opening hours?\nHow much does it cost?"}
                  onChange={(e) => setForm((f) => ({ ...f, suggestions: e.target.value.split("\n").slice(0, 4) }))} />
                <p className="hint">One per line, up to 4. Visitors see them as buttons in the chat.</p>

                <label className="toggle">
                  <input type="checkbox" checked={form.enabled} onChange={(e) => update("enabled", e.target.checked)} />
                  <span><b>Chatbot is on</b><small>Turn off to hide the chat from your website.</small></span>
                </label>
                <label className="toggle">
                  <input type="checkbox" checked={form.collectLeads} onChange={(e) => update("collectLeads", e.target.checked)} />
                  <span><b>Collect contact details</b><small>When the bot can&apos;t help, it asks visitors for their email or phone.</small></span>
                </label>
              </section>
            </form>
          )}

          {bot && tab === "settings" && (
            <section className="card danger-zone">
              <h2>Delete this chatbot</h2>
              <p className="hint">Removes the chatbot, its questions and its leads. The chat on your website stops working right away. This can&apos;t be undone.</p>
              {!delOpen ? (
                <button type="button" className="btn danger" onClick={() => setDelOpen(true)}>Delete chatbot</button>
              ) : (
                <div className="row">
                  <button type="button" className="btn danger solid" disabled={delBusy} onClick={deleteBot}>{delBusy ? "Deleting..." : `Yes, delete "${bot.name}"`}</button>
                  <button type="button" className="btn secondary" disabled={delBusy} onClick={() => setDelOpen(false)}>Cancel</button>
                </div>
              )}
              {error && <p className="error">{error}</p>}
            </section>
          )}

          {bot && tab === "plan" && (
            <>
              {error && <p className="error">{error}</p>}
              <div className="plan-grid">
                {PLAN_DETAILS.map((p) => {
                  const cur = billing?.plan ?? "free";
                  const current = cur === p.id;
                  const onFree = cur === "free";
                  return (
                    <div key={p.id} className={`plan-card${current ? " current" : ""}${p.popular ? " popular" : ""}`}>
                      {p.popular && !current && <span className="plan-flag">Most popular</span>}
                      {current && <span className="plan-flag now">Your plan</span>}
                      <h2>{p.name}</h2>
                      <p className="plan-price"><b>{p.price}</b>{p.id !== "free" && <span>/month</span>}</p>
                      <p className="hint">{p.tag}</p>
                      <ul>
                        {p.features.map((f) => <li key={f}>{f}</li>)}
                      </ul>
                      {!current && p.id !== "free" && onFree && (
                        <button className="btn" type="button" disabled={billingBusy} onClick={() => openBilling("checkout", p.id)}>
                          Choose {p.name}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              {billing?.hasCustomer && (
                <section className="card bill-card">
                  <div>
                    <h2>Your subscription</h2>
                    <p className="bill-text">Switch plan, update your card, see invoices, or cancel and go back to Free.</p>
                    <p className="hint">Opens Stripe&apos;s secure page.{allBots.length > 1 ? " If your new plan allows fewer chatbots, the extra ones are paused, not deleted." : ""}</p>
                  </div>
                  <button className="btn" type="button" disabled={billingBusy} onClick={() => openBilling("portal")}>
                    {billingBusy ? "Opening..." : "Manage subscription"}
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginLeft: 8, verticalAlign: "-2px" }}><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
                  </button>
                </section>
              )}
              <div className="acct-delete">
                {!acctOpen ? (
                  <button type="button" className="link tiny" onClick={() => setAcctOpen(true)}>Delete my account</button>
                ) : (
                  <section className="card danger-zone">
                    <h2>Delete my account</h2>
                    <p className="hint">This permanently deletes your chatbots, leads and chat history, cancels your subscription, and removes your sign-in. It cannot be undone.</p>
                    {billing?.hasCustomer && <p className="hint"><b>Your subscription will be cancelled right away, so you won&apos;t be charged again.</b></p>}
                    <label htmlFor="del-confirm" className="hint" style={{ display: "block", margin: "0 0 6px" }}>Type <b>DELETE</b> to confirm.</label>
                    <input id="del-confirm" type="text" value={acctText} autoComplete="off" onChange={(e) => setAcctText(e.target.value)} style={{ marginBottom: 12, maxWidth: 240 }} />
                    <div className="row">
                      <button className="btn danger solid" type="button" disabled={acctBusy || acctText !== "DELETE"} onClick={deleteAccount}>{acctBusy ? "Deleting..." : "Delete everything"}</button>
                      <button className="btn ghost" type="button" disabled={acctBusy} onClick={() => { setAcctOpen(false); setAcctText(""); setAcctErr(""); }}>Cancel</button>
                    </div>
                    {acctErr && <p className="error" style={{ marginTop: 10 }}>{acctErr}</p>}
                  </section>
                )}
              </div>
            </>
          )}

          {bot && tab === "install" && (
            <div className="steps-col">
              <section className="card step">
                <span className="step-n">1</span>
                <div className="step-body">
                  <h2>Try it first</h2>
                  <p className="hint" style={{ marginTop: 0 }}>This is your chatbot, exactly as visitors will see it. Ask it something about your business.</p>
                  <div className="test-frame">
                    <iframe title="Test your chatbot" src={`${API}/widget/${bot.id}`} sandbox="allow-scripts allow-same-origin" />
                  </div>
                </div>
              </section>
              <section className="card step">
                <span className="step-n">2</span>
                <div className="step-body">
                  <h2>Copy your code</h2>
                  <p className="hint" style={{ marginTop: 0 }}>This one line adds the chat to your website.</p>
                  <pre>{snippet}</pre>
                  <button className="btn secondary" type="button" onClick={copySnippet}>{copied ? "Copied!" : "Copy code"}</button>
                </div>
              </section>
              <section className="card step">
                <span className="step-n">3</span>
                <div className="step-body">
                  <h2>Paste it into your site</h2>
                  <p className="hint" style={{ marginTop: 0 }}>Where is your website built? Pick it to see exactly where to paste the code.</p>
                  <div className="platforms" role="tablist" aria-label="Website builder">
                    {PLATFORMS.map((p) => (
                      <button key={p.id} type="button" role="tab" aria-selected={platform === p.id} className={platform === p.id ? "platform on" : "platform"} onClick={() => setPlatform(p.id)}>{p.name}</button>
                    ))}
                  </div>
                  <ol className="plat-steps">
                    {(PLATFORMS.find((p) => p.id === platform) ?? PLATFORMS[0]).steps.map(([t, d]) => (
                      <li key={t}><div><b>{t}</b><small>{d}</small></div></li>
                    ))}
                  </ol>
                  <p className="hint stuck"><b>Stuck?</b> Send the code to your web developer and say: &quot;Please add this before the closing body tag.&quot; Or write to hello@chatknock.com and we will help.</p>
                  <div className="row" style={{ marginTop: 18 }}>
                    <button type="button" className="btn" onClick={() => { setFlag("installed"); setTab("overview"); }}>
                      {flags.installed ? "Marked as added" : "I've added it"}
                    </button>
                  </div>
                </div>
              </section>
              <section className="card step">
                <span className="step-n">4</span>
                <div className="step-body">
                  <h2>Check that it works</h2>
                  <p className="hint" style={{ marginTop: 0 }}>Open your website in a private window and look for the chat button in the corner. Or let us look for you.</p>
                  <div className="row">
                    <button type="button" className="btn" disabled={checkBusy} onClick={checkInstall}>{checkBusy ? "Checking..." : "Check my website"}</button>
                  </div>
                  {checkRes && <p className={checkRes.ok ? "ok" : "check-warn"} role="status" style={{ marginTop: 12 }}>{checkRes.text}</p>}
                  <p className="tr-title">Not showing? Try these</p>
                  <details open={!!checkRes && !checkRes.ok}><summary>I pasted the code but see nothing</summary><p>Make sure you saved and published your site. Then open it in a private window (Ctrl+Shift+N, or Cmd+Shift+N on a Mac) so old saved pages don&apos;t hide it.</p></details>
                  <details><summary>The code is in the wrong place</summary><p>It must go in the footer or &quot;before &lt;/body&gt;&quot; box, not inside a page&apos;s text.</p></details>
                  <details><summary>It&apos;s on twice</summary><p>Use one install method only. If you also added a plugin, remove one.</p></details>
                  <details><summary>Wix or Squarespace</summary><p>Wix: custom code needs a paid plan and a connected domain. Squarespace: it may not show inside the editor, so open your live site.</p></details>
                  <details><summary>My website address is different</summary><p>Add your real address in Bot setup. Otherwise the chatbot is blocked on your site.</p></details>
                </div>
              </section>
            </div>
          )}
        </>
      )}
        </div>
      </main>
    </div>
  );
}
