import assert from "node:assert/strict";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { Temporal } from "npm:@js-temporal/polyfill@0.5.1";
import { SignJWT } from "npm:jose@6.3.1";
import { handleOrder } from "./trigger-muse-order/index.ts";
import { handleMcp } from "./mcp/index.ts";
import { handleBriefing, dayWindow } from "./daily-briefing/index.ts";
import { connectOps } from "../../src/services/ops-sync.js";

const base = "https://family.invalid";
const shared = crypto.randomUUID();
const admin = crypto.randomUUID();
const child = crypto.randomUUID();
const id = crypto.randomUUID();
const jwt = (role: string) => "Bearer test." + role + ".invalid";
const headers = { "content-type": "application/json", accept: "application/json, text/event-stream" };

Deno.test("All three browser endpoints allow preflight and protect real requests", async () => {
  for (const handler of [handleMcp, handleBriefing, handleOrder]) {
    const origin = "https://collygedylan.github.io";
    const pre = await handler(new Request(base, { method: "OPTIONS", headers: { origin } }));
    assert.equal(pre.status, 200);
    assert.equal(pre.headers.get("access-control-allow-origin"), origin);
    const allowed = pre.headers.get("access-control-allow-headers") ?? "";
    assert.ok(allowed.includes("authorization, x-client-info, apikey, content-type, x-mcp-key"));
    const denied = await handler(new Request(base, { method: "POST", headers: { origin } }));
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("access-control-allow-origin"), origin);
    const external = await handler(new Request(base, { method: "OPTIONS", headers: { origin: "https://other.invalid" } }));
    assert.equal(external.status, 403);
    assert.equal(external.headers.has("access-control-allow-origin"), false);
  }
});

function request(auth: string, body: unknown = {}) {
  const identity = new Headers(headers);
  identity.set(auth.startsWith("Bearer ") ? "authorization" : "x-mcp-key", auth);
  return new Request(base, { method: "POST", headers: identity, body: JSON.stringify(body) });
}

function mockEnvironment() {
  const entries = {
    SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: crypto.randomUUID(), SUPABASE_ANON_KEY: crypto.randomUUID(),
    MCP_SHARED_SECRET: shared, ADMIN_DEFAULT_EMAIL: "admin@example.invalid",
    GEMINI_API_KEY: "NOT_CONFIGURED", RESEND_API_KEY: "NOT_CONFIGURED", MUSE_MAIL_ADDRESS: "NOT_CONFIGURED",
  };
  const prior = new Map(Object.keys(entries).map(key => [key, Deno.env.get(key)]));
  for (const [key, value] of Object.entries(entries)) Deno.env.set(key, value);
  return () => {
    for (const [key, value] of prior) {
      if (value == null) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  };
}

function fakeRead(req: Request, url: URL) {
  const kid = req.headers.get("authorization") === jwt("kid");
  const user = kid ? child : admin;
  if (url.pathname === "/auth/v1/user") {
    if (![jwt("admin"), jwt("kid")].includes(req.headers.get("authorization")!)) {
      return Response.json({ message: "bad token" }, { status: 401 });
    }
    return Response.json({ id: user, role: "authenticated" });
  }
  if (url.pathname.endsWith("/user_access")) {
    const actor = { user_id: user, role: kid ? "kid" : "admin", can_approve_shopping: !kid };
    return Response.json([url.searchParams.has("display_name") ? { user_id: child } : actor]);
  }
  if (req.method === "HEAD") return new Response(null, { headers: { "Content-Range": "0-0/1" } });
  if (url.pathname.endsWith("/shopping_items")) {
    return Response.json([{ id, item_name: "Rice", qty_notes: null, category: "staple" }]);
  }
  if (url.pathname.endsWith("/household_bills")) return Response.json([{ due_date: "2027-01-03" }]);
  return Response.json([]);
}

function fakeNetwork(log: Request[]) {
  return async (source: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(source, init);
    log.push(req.clone());
    const url = new URL(req.url);
    if (url.origin === "https://api.resend.com") return Response.json({ id: "mock" });
    assert.equal(url.origin, base);
    assert.notEqual(url.searchParams.get("select"), "*");
    if (req.method === "GET" || req.method === "HEAD") return fakeRead(req, url);
    if (req.method === "PATCH") return Response.json([{ id, status: "approved" }]);
    if (url.pathname.endsWith("/shopping_items")) return Response.json({ id, ...await req.json() });
    return new Response(null, { status: 201 });
  };
}

async function isolated(test: (log: Request[]) => Promise<void>) {
  const restore = mockEnvironment();
  const original = globalThis.fetch;
  const log: Request[] = [];
  globalThis.fetch = fakeNetwork(log);
  try {
    await test(log);
  } finally {
    globalThis.fetch = original;
    restore();
  }
}

async function rpc(method: string, params: unknown, auth = shared as string) {
  const response = await handleMcp(request(auth, { jsonrpc: "2.0", id: 1, method, params }));
  assert.equal(response.status, 200);
  return await response.json();
}

async function call(name: string, args = {}, auth = shared as string) {
  const message = await rpc("tools/call", { name, arguments: args }, auth);
  assert.equal(message.error, undefined);
  assert.ok(!message.result.isError, message.result.content[0]?.text);
  return JSON.parse(message.result.content[0].text);
}

Deno.test("Remote MCP validates auth and tool arguments, projects approved items and scopes writes", () =>
  isolated(async log => {
    assert.equal((await handleMcp(request(""))).status, 401);
    assert.equal((await handleMcp(request(jwt("wrong")))).status, 401);
    const init = await rpc("initialize", {
      protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" },
    }, "Bearer " + shared);
    assert.equal(init.result.serverInfo.name, "collyge-family-ops");
    const list = await rpc("tools/list", {});
    assert.equal(list.result.tools.length, 5);
    const invalid = await rpc("tools/call", { name: "add_shopping_item", arguments: { item_name: " " } });
    assert.ok(invalid.result?.isError || invalid.error);
    const kid = await call("add_shopping_item", { item_name: "Bread", category: "staple" }, jwt("kid"));
    assert.equal(kid.item.status, "pending_approval");
    assert.equal(kid.item.category, "one_off");
    assert.equal(kid.item.added_by, child);
    assert.equal((await call("add_shopping_item", { item_name: "Soap" })).item.status, "approved");
    await call("list_pending_kid_requests");
    assert.equal(new URL(log.at(-1)!.url).searchParams.get("status"), "eq.pending_approval");
    await call("get_approved_walmart_items");
    const approved = new URL(log.at(-1)!.url).searchParams;
    assert.equal(approved.get("status"), "eq.approved");
    assert.equal(approved.get("select"), "id,item_name,qty_notes,category");
    const args = { name: "mark_walmart_items_purchased", arguments: { item_ids: [id] } };
    assert.equal((await rpc("tools/call", args, jwt("kid"))).result.isError, true);
    assert.equal((await call(args.name, args.arguments)).skipped, 0);
    assert.equal(new URL(log.at(-1)!.url).searchParams.get("status"), "eq.approved");
    assert.equal((await call("get_today_briefing")).pending, 1);
  }));

Deno.test("Chicago days, scoped schedule token and balance-free fallback", () => isolated(async log => {
  const spring = dayWindow(Temporal.Instant.from("2027-03-14T12:30Z"));
  const fall = dayWindow(Temporal.Instant.from("2027-11-07T12:30Z"));
  assert.equal(Date.parse(spring.end) - Date.parse(spring.start), 23 * 3600000);
  assert.equal(Date.parse(fall.end) - Date.parse(fall.start), 25 * 3600000);
  assert.equal(spring.nextWeek, "2027-03-21");
  assert.equal((await handleBriefing(request(""))).status, 401);
  assert.equal((await handleBriefing(request(jwt("kid")))).status, 403);
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setIssuedAt()
    .setAudience("daily-briefing").setIssuer("cfo-cron").setExpirationTime("60s")
    .sign(new TextEncoder().encode(shared));
  const result = await handleBriefing(request("Bearer " + token));
  assert.equal((await result.json()).source, "local");
  const summary = await log.at(-1)!.json();
  assert.match(summary.body, /2027-01-03/);
  assert.ok(!log.some(r => r.url.includes("bank_snapshots")));
  const bills = log.find(r => r.url.includes("household_bills"))!;
  assert.equal(new URL(bills.url).searchParams.get("select"), "due_date");
}));

Deno.test("Muse requires an admin JWT, configured mail and explicit checkout approval", () => isolated(async log => {
  assert.equal((await handleOrder(request(shared))).status, 401);
  assert.equal((await handleOrder(request(jwt("kid")))).status, 403);
  assert.equal((await handleOrder(request(jwt("admin")))).status, 503);
  Deno.env.set("RESEND_API_KEY", crypto.randomUUID());
  Deno.env.set("MUSE_MAIL_ADDRESS", "muse@example.invalid");
  assert.equal((await handleOrder(request(jwt("admin")))).status, 200);
  const mail = await log.at(-1)!.json();
  assert.match(mail.text, /get_approved_walmart_items/);
  assert.match(mail.text, /explicit checkout approval/);
  assert.match(mail.text, /mark_walmart_items_purchased/);
}));

function testClient() {
  const sdk = createClient(base, crypto.randomUUID(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const stats = { opened: 0, closed: 0, tables: [] as string[] };
  const channel = {
    on(_type: string, filter: { table: string }) {
      stats.tables.push(filter.table);
      return channel;
    },
    subscribe(callback: (status: string) => void) {
      callback("SUBSCRIBED");
    },
  };
  const client = {
    from: sdk.from.bind(sdk),
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: admin } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() { stats.closed++; } } } }),
    },
    channel(name: string) {
      assert.equal(name, "cfo-ops-sync");
      stats.opened++;
      return channel;
    },
    removeChannel: () => Promise.resolve("ok"),
  };
  return { stats, client };
}

function offlineOptions(events: EventTarget) {
  let online = false;
  const saved = new Map<string, string>();
  const storage = {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  };
  const observations: number[] = [];
  const errors: unknown[] = [];
  return {
    reconnect() { online = true; events.dispatchEvent(new Event("online")); },
    options: {
      online: () => online, storage, events, onError: (error: unknown) => errors.push(error),
      onChange: (state: { pending: number }) => observations.push(state.pending),
    },
    observations, errors,
  };
}

Deno.test("Offline boot, durable replay, batch limit and one channel per session", () => isolated(async log => {
  const state = offlineOptions(new EventTarget());
  const { stats, client } = testClient();
  const connect = (owner: AbortController) => connectOps(client, { ...state.options, signal: owner.signal });
  const first = new AbortController();
  const sync = await connect(first);
  assert.throws(() => sync.change("bank_snapshots", [{ id }]), /Unsupported table/);
  assert.throws(() => sync.change("shopping_items", Array(501).fill({ id })), /500/);
  await sync.change("shopping_items", [{ id, item_name: "Rice" }]);
  first.abort();
  assert.throws(() => sync.refresh(), /Session ended/);
  const second = new AbortController();
  const last = new AbortController();
  const start = performance.now();
  const restored = await connect(second);
  assert.ok(performance.now() - start < 300);
  assert.equal(state.observations.at(-1), 1);
  assert.equal(log.length, 0);
  const other = await connect(last);
  state.reconnect();
  await Promise.all([restored.refresh(), other.refresh()]);
  assert.equal(stats.opened, 1);
  assert.equal(new Set(stats.tables).size, 8);
  assert.equal(log.filter(req => req.method === "POST").length, 1);
  assert.equal(state.observations.at(-1), 0);
  assert.deepEqual(state.errors, []);
  second.abort();
  assert.equal(stats.closed, 1);
  last.abort();
  assert.equal(stats.closed, 2);
}));
