import assert from "node:assert/strict";
import { SignJWT } from "npm:jose@6.3.1";
import { handlePlaid, openToken, sealToken } from "../supabase/functions/plaid-arvest-sync/index.ts";

const url = "https://example.invalid";
const user = crypto.randomUUID();
const signer = crypto.randomUUID();
const token = crypto.randomUUID();
const adult = "collygedylan@gmail.com";
const origin = "https://collygedylan.github.io";
const request = (action: string, params = {}, jwt = "test.user.invalid") => handlePlaid(new Request(url, {
  method: "POST", headers: { origin, authorization: "Bearer " + jwt }, body: JSON.stringify({ ...params, action }),
}));

Deno.test("Plaid token encryption authenticates the item and randomizes the IV", async () => {
  const key = crypto.randomUUID();
  const row = { item_id: user, ...await sealToken(key, user, token) };
  assert.equal(await openToken(key, row), token);
  assert.equal(JSON.stringify(row).includes(token), false);
  assert.notEqual(row.token_iv, (await sealToken(key, user, token)).token_iv);
  assert.equal(atob(row.token_iv).length, 12);
  await assert.rejects(openToken(key, { ...row, item_id: crypto.randomUUID() }));
  await assert.rejects(openToken(crypto.randomUUID(), row));
});

function environment() {
  const values = {
    SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: crypto.randomUUID(), MCP_SHARED_SECRET: signer,
    PLAID_ENV: "", PLAID_SECRET: "", PLAID_CLIENT_ID: "", PLAID_TOKEN_ENCRYPTION_KEY: "",
    PLAID_REDIRECT_URI: "", PLAID_ACCOUNT_MASKS: "",
  };
  const prior = Object.keys(values).map(name => [name, Deno.env.get(name)] as const);
  for (const [key, value] of Object.entries(values)) Deno.env.set(key, value);
  return () => {
    for (const [key, value] of prior) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  };
}

function fixture() {
  return {
    user: { id: user, email: adult },
    person: { user_id: user, email: adult, role: "admin", is_active: true, can_view_finance_vault: true },
    item: { id: crypto.randomUUID(), status: "active" }, linked: false, login: false, reserved: "reserved",
    endpoints: [] as string[], link: {} as Record<string, unknown>, accounts: [] as Record<string, unknown>[],
  };
}
type State = ReturnType<typeof fixture>;

function bank(state: State, endpoint: URL, body: Record<string, unknown>) {
  state.endpoints.push(endpoint.href);
  if (endpoint.pathname === "/link/token/create") {
    state.link = body;
    return Response.json({ link_token: crypto.randomUUID() });
  }
  if (endpoint.pathname === "/item/public_token/exchange") {
    return Response.json({ access_token: token, item_id: user });
  }
  if (body.access_token !== token) return Response.json({}, { status: 400 });
  if (state.login) return Response.json({ error_code: "ITEM_LOGIN_REQUIRED" }, { status: 400 });
  const record = {
    type: "depository", account_id: "sample", name: "test", subtype: "checking", mask: "1".repeat(4),
    balances: { current: 2.51, available: 0, iso_currency_code: "USD" },
  };
  return Response.json({
    item: { institution_name: "Arvest Bank", item_id: user, institution_id: "institution" },
    accounts: [record, { ...record, type: "credit" }],
  });
}

function backend(state: State, endpoint: URL, method: string, body: Record<string, unknown>) {
  const path = endpoint.pathname;
  if (path === "/auth/v1/user") return Response.json(state.user);
  if (path.endsWith("/user_access")) return Response.json([state.person]);
  if (path.endsWith("/cfo_begin_plaid_sync")) return Response.json(state.reserved);
  if (path.endsWith("/cfo_finish_plaid_sync")) {
    state.accounts = body.accounts as Record<string, unknown>[];
    return new Response(null, { status: 204 });
  }
  if (path.endsWith("/bank_snapshots")) return Response.json([]);
  if (!path.endsWith("/cfo_plaid_items")) throw Error("Unexpected endpoint");
  if (method === "POST") {
    Object.assign(state.item, body);
    state.linked = true;
    return Response.json(state.item);
  }
  if (method === "PATCH") {
    Object.assign(state.item, body);
    return new Response(null, { status: 204 });
  }
  const fields = endpoint.searchParams.get("select") ?? "";
  const row = fields.includes("token_iv") ? state.item : { id: state.item.id, status: state.item.status };
  return Response.json(state.linked ? [row] : []);
}

async function simulate(test: (state: State) => Promise<void>) {
  const restore = environment();
  const previous = globalThis.fetch;
  const state = fixture();
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init);
    const target = new URL(req.url);
    const body = req.body ? await req.json() : {};
    if (target.origin === url) return backend(state, target, req.method, body);
    if (target.hostname.endsWith(".plaid.com")) return bank(state, target, body);
    throw Error("Network disabled");
  };
  try {
    await test(state);
  } finally {
    globalThis.fetch = previous;
    restore();
  }
}

Deno.test("CORS and verified identity precede configuration, including denied kid and other admin", () => simulate(async s => {
  const pre = await handlePlaid(new Request(url, { method: "OPTIONS", headers: { origin } }));
  assert.equal(pre.status, 200);
  assert.equal(pre.headers.get("access-control-allow-origin"), origin);
  assert.match(pre.headers.get("access-control-allow-headers")!, /authorization/);
  const response = await request("status");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    configured: false, message: "Set PLAID_CLIENT_ID and PLAID_SECRET in Supabase Edge secrets to enable live Arvest sync.",
  });
  assert.equal((await request("status", {}, "invalid")).status, 403);
  s.person.can_view_finance_vault = false;
  assert.equal((await request("status")).status, 403);
  s.person.can_view_finance_vault = true;
  s.person.role = "kid";
  assert.equal((await request("sync_balances")).status, 403);
  s.user.email = s.person.email = "kid@example.invalid";
  assert.equal((await request("exchange_public_token")).status, 403);
  s.person.role = "admin";
  assert.equal((await request("create_link_token")).status, 403);
  assert.deepEqual(s.endpoints, []);
}));

Deno.test("cron accepts only short-lived scheduler credentials for its own audience", () => simulate(async () => {
  const sign = (audience: string) => new SignJWT({}).setProtectedHeader({ alg: "HS256" })
    .setIssuer("cfo-cron").setAudience(audience).setIssuedAt().setExpirationTime("60s")
    .sign(new TextEncoder().encode(signer));
  assert.equal((await request("cron_sync")).status, 403);
  assert.equal((await request("cron_sync", {}, await sign("daily-briefing"))).status, 403);
  assert.equal((await request("cron_sync", {}, await sign("plaid-arvest-sync"))).status, 200);
}));

Deno.test("link, exchange, cached refresh, paid opt-in, login recovery and safe projections", () => simulate(async s => {
  Deno.env.set("PLAID_CLIENT_ID", crypto.randomUUID());
  Deno.env.set("PLAID_SECRET", crypto.randomUUID());
  assert.equal((await request("create_link_token", { redirect_uri: "https://other.invalid" })).status, 400);
  assert.equal((await request("create_link_token")).status, 200);
  assert.equal(s.endpoints[0], "https://production.plaid.com/link/token/create");
  assert.deepEqual(s.link.products, ["transactions"]);
  assert.deepEqual(s.link.country_codes, ["US"]);
  Deno.env.set("PLAID_ENV", "sandbox");
  const result = await request("exchange_public_token", { public_token: "public-" + crypto.randomUUID() });
  assert.equal(result.status, 200);
  assert.equal(s.endpoints.at(-1), "https://sandbox.plaid.com/accounts/get");
  assert.equal(s.accounts.length, 1);
  assert.equal(s.accounts[0].available_cents, 0);
  assert.equal(s.accounts[0].current_cents, 251);
  assert.ok(!JSON.stringify(s.item).includes(token));
  const output = await result.text();
  assert.ok(!output.includes(token));
  assert.doesNotMatch(output, /token_iv|encrypted_access_token/);
  s.reserved = "cached";
  const count = s.endpoints.length;
  await request("sync_balances");
  assert.equal(s.endpoints.length, count);
  s.reserved = "reserved";
  await request("sync_balances", { realtime_ping: "true", force: true });
  assert.ok(s.endpoints.at(-1)?.endsWith("/accounts/get"));
  await request("sync_balances", { realtime_ping: true });
  assert.ok(s.endpoints.at(-1)?.endsWith("/accounts/balance/get"));
  s.login = true;
  await request("sync_balances");
  assert.equal(s.item.status, "login_required");
  assert.equal((await request("create_link_token", { update_item_id: s.item.id })).status, 200);
  assert.ok(s.link.access_token === token);
  assert.equal(s.link.products, undefined);
}));
