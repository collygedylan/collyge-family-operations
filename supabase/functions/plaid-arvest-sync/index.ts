import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.121.0";
import { jwtVerify, errors } from "npm:jose@6.3.1";

const audience = "plaid-arvest-sync";
const owners = new Set(["collygedylan@gmail.com", "clarissacollyge96@gmail.com"]);
const origins = new Set(["https://collygedylan.github.io", "https://collyge.com", "capacitor://localhost"]);
const fields = "id,institution_name,status,error_code,last_synced_at";
const secrets = "id,item_id,linked_by,encrypted_access_token,token_iv,status";
const snapshotFields = "plaid_item_id,mask,account_name,official_name,subtype,available_cents,current_cents,iso_currency_code,synced_at";
const missing = "Set PLAID_CLIENT_ID and PLAID_SECRET in Supabase Edge secrets to enable live Arvest sync.";
const encoder = new TextEncoder();
const env = (name: string) => Deno.env.get(name)?.trim();
const b64 = (value: Uint8Array) => btoa(String.fromCharCode(...value));
const bytes = (value: string) => Uint8Array.from(atob(value), x => x.charCodeAt(0));
type Input = Record<string, unknown>;
type Item = {
  id: string; item_id: string; linked_by: string | null; encrypted_access_token: string; token_iv: string; status: string;
};
type Actor = { db: SupabaseClient; id: string; cron: boolean };
type Bank = { endpoint: string; client_id: string; secret: string; key: string };
class Fault extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

function settings(): Bank | undefined {
  const client_id = env("PLAID_CLIENT_ID");
  const secret = env("PLAID_SECRET");
  if (!client_id || !secret || [client_id, secret].includes("NOT_CONFIGURED")) return;
  const mode = env("PLAID_ENV") || "production";
  if (!["production", "sandbox", "development"].includes(mode)) throw new Fault("invalid_environment", 503);
  return { client_id, secret, key: env("PLAID_TOKEN_ENCRYPTION_KEY") || secret, endpoint: "https://" + mode + ".plaid.com" };
}

async function tokenKey(secret: string, item: string) {
  const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({
    name: "HKDF", hash: "SHA-256", salt: encoder.encode(item), info: encoder.encode(audience + "/token/v1"),
  }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function sealToken(secret: string, item: string, token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = { name: "AES-GCM", iv, additionalData: encoder.encode(item) };
  const data = await crypto.subtle.encrypt(cipher, await tokenKey(secret, item), encoder.encode(token));
  return { token_iv: b64(iv), encrypted_access_token: b64(new Uint8Array(data)) };
}

export async function openToken(secret: string, row: Pick<Item, "item_id" | "token_iv" | "encrypted_access_token">) {
  const cipher = { name: "AES-GCM", iv: bytes(row.token_iv), additionalData: encoder.encode(row.item_id) };
  const raw = await crypto.subtle.decrypt(cipher, await tokenKey(secret, row.item_id), bytes(row.encrypted_access_token));
  return new TextDecoder().decode(raw);
}

async function scheduled(token: string) {
  const signer = env("MCP_SHARED_SECRET");
  if (!signer || signer.length < 32) return false;
  try {
    await jwtVerify(token, encoder.encode(signer), {
      algorithms: ["HS256"], issuer: "cfo-cron", audience, requiredClaims: ["iat", "exp"], maxTokenAge: 60,
    });
    return true;
  } catch (error) {
    if (error instanceof errors.JOSEError) return false;
    throw error;
  }
}

async function authorize(req: Request, cron: boolean): Promise<Actor | undefined> {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token || token.length > 8192) return;
  const db = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  if (cron) return await scheduled(token) ? { db, id: "", cron } : undefined;
  const { data: { user }, error } = await db.auth.getUser(token);
  if (error || !user?.email || !owners.has(user.email.toLowerCase()) || user.is_anonymous) return;
  const { data } = await db.from("user_access").select("user_id,email,role,is_active,can_view_finance_vault")
    .eq("user_id", user.id).maybeSingle().throwOnError();
  if (!data?.is_active || data.user_id !== user.id || data.email !== user.email.toLowerCase()) return;
  if (data.role !== "admin" || data.can_view_finance_vault !== true) return;
  return { db, id: user.id, cron };
}

async function plaid(bank: Bank, path: string, params: Input) {
  const result = await fetch(bank.endpoint + path, {
    method: "POST", signal: AbortSignal.timeout(20000), redirect: "error",
    headers: { "Content-Type": "application/json", "Plaid-Version": "2020-09-14" },
    body: JSON.stringify({ ...params, client_id: bank.client_id, secret: bank.secret }),
  });
  const body = await result.json();
  if (!result.ok) {
    const code = body?.error_code;
    throw new Fault(typeof code === "string" && /^[A-Z_]{1,60}$/.test(code) ? code : "PLAID_ERROR", 502);
  }
  return body;
}

async function link(actor: Actor, bank: Bank, input: Input) {
  const request: Input = { client_name: "Collyge Family Ops", language: "en", country_codes: ["US"] };
  const redirect = input.redirect_uri ?? env("PLAID_REDIRECT_URI");
  if (redirect) {
    if (!["https://collygedylan.github.io/collyge-family-operations/", "https://collyge.com/"].includes(String(redirect))) {
      throw new Fault("invalid_redirect");
    }
    request.redirect_uri = String(redirect);
  }
  let user = actor.id;
  if (input.update_item_id) {
    const { data } = await actor.db.from("cfo_plaid_items").select(secrets)
      .eq("id", String(input.update_item_id)).maybeSingle().throwOnError();
    if (!data || data.status !== "login_required") throw new Fault("item_not_pending");
    request.access_token = await openToken(bank.key, data);
    user = data.linked_by || user;
  } else {
    request.products = ["transactions"];
  }
  const result = await plaid(bank, "/link/token/create", { ...request, user: { client_user_id: user } });
  return { link_token: result.link_token, expiration: result.expiration, redirect_uri: request.redirect_uri };
}

function cents(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const amount = Math.round(value * 100);
  if (!Number.isSafeInteger(amount)) throw new Fault("INVALID_BALANCE", 502);
  return amount;
}

function account(row: { type: string; subtype: string; mask: string; balances: Input;
  account_id: string; name: string; official_name: string | null }) {
  if (row.type !== "depository" || !["checking", "savings"].includes(row.subtype)) return [];
  if (!row.account_id || typeof row.mask !== "string" || !/^\d{4}$/.test(row.mask)) return [];
  const available_cents = cents(row.balances.available);
  const current_cents = cents(row.balances.current);
  if (available_cents === null && current_cents === null) return [];
  return [{
    plaid_account_id: row.account_id, mask: row.mask, account_name: row.name, official_name: row.official_name,
    subtype: row.subtype, available_cents, current_cents, iso_currency_code: row.balances.iso_currency_code ?? null,
  }];
}

async function refresh(db: SupabaseClient, bank: Bank, item: Item, force: boolean, paid: boolean) {
  const target = item.id;
  const lease = crypto.randomUUID();
  const { data } = await db.rpc("cfo_begin_plaid_sync", {
    target, lease, force_refresh: force, live_ping: paid,
  }).throwOnError();
  if (data !== "reserved") return data;
  try {
    const access_token = await openToken(bank.key, item);
    const result = await plaid(bank, paid ? "/accounts/balance/get" : "/accounts/get", { access_token });
    const institution = result.item?.institution_id;
    if (!institution || result.item.item_id !== item.item_id) throw new Fault("INVALID_INSTITUTION", 502);
    if (!bank.endpoint.includes("sandbox.") && !/^Arvest\b/i.test(result.item.institution_name ?? "")) {
      throw new Fault("ARVEST_REQUIRED", 422);
    }
    const accounts = result.accounts.flatMap(account);
    await db.rpc("cfo_finish_plaid_sync", { target, lease, institution, accounts }).throwOnError();
    return "synced";
  } catch (error) {
    const code = error instanceof Fault ? error.code : "SYNC_FAILED";
    const invalid = code === "ARVEST_REQUIRED" || code === "INVALID_INSTITUTION";
    const status = code === "ITEM_LOGIN_REQUIRED" ? "login_required" : invalid ? "error" : item.status;
    await db.from("cfo_plaid_items").update({
      status, error_code: code, sync_lease: null, sync_started_at: null,
    }).eq("id", target).eq("sync_lease", lease).throwOnError();
    return "failed";
  }
}

async function exchange(actor: Actor, bank: Bank, token: unknown) {
  if (typeof token !== "string" || !token.startsWith("public-") || token.length > 512) throw new Fault("invalid_token");
  const { access_token, item_id } = await plaid(bank, "/item/public_token/exchange", { public_token: token });
  if (!access_token || !item_id) throw new Fault("exchange_failed", 502);
  const cipher = await sealToken(bank.key, item_id, access_token);
  const { data } = await actor.db.from("cfo_plaid_items").upsert({
    item_id, linked_by: actor.id, ...cipher, status: "active", error_code: null,
    sync_started_at: null, sync_lease: null,
  }, { onConflict: "item_id" }).select(secrets).single().throwOnError();
  return [await refresh(actor.db, bank, data, true, false)];
}

async function sync(actor: Actor, bank: Bank, input: Input) {
  const paid = !actor.cron && input.realtime_ping === true;
  const force = !actor.cron && input.force === true;
  let query = actor.db.from("cfo_plaid_items").select(secrets);
  if (actor.cron || !input.update_item_id) query = query.eq("status", "active");
  else query = query.eq("id", String(input.update_item_id)).in("status", ["login_required", "active"]);
  if (paid) query = query.order("last_ping_at", { nullsFirst: true }).limit(1);
  const { data } = await query.throwOnError();
  const results = [];
  for (const row of data) results.push(await refresh(actor.db, bank, row, force, paid));
  return results;
}

function mapping() {
  const digits = (env("PLAID_ACCOUNT_MASKS") ?? "").split(",");
  if (digits.length !== 3 || new Set(digits).size !== 3 || digits.some(mask => !/^\d{4}$/.test(mask))) return {};
  return { checking: digits[0], weekly: digits[1], partner: digits[2] };
}

async function status(db: SupabaseClient, results: string[]) {
  const { data: items } = await db.from("cfo_plaid_items").select(fields).order("created_at").throwOnError();
  const { data: rows } = await db.from("bank_snapshots").select(snapshotFields)
    .not("plaid_account_id", "is", null).throwOnError();
  const stamps = new Map(items.map(row => [row.id, row.last_synced_at]));
  const snapshots = rows.filter(row => row.synced_at && stamps.get(row.plaid_item_id) === row.synced_at);
  return { configured: true, items, snapshots, results, masks: mapping() };
}

async function action(actor: Actor, input: Input) {
  const bank = settings();
  if (!bank) return { configured: false, message: missing };
  if (actor.cron) return { results: await sync(actor, bank, {}) };
  switch (input.action) {
    case "create_link_token": return link(actor, bank, input);
    case "exchange_public_token": return status(actor.db, await exchange(actor, bank, input.public_token));
    case "sync_balances": return status(actor.db, await sync(actor, bank, input));
    case "status": return status(actor.db, []);
    default: throw new Fault("unknown_action");
  }
}

function cors(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-api-version",
    "Access-Control-Max-Age": "600", "Vary": "Origin", "Cache-Control": "no-store",
  };
}

export async function handlePlaid(req: Request) {
  const origin = req.headers.get("origin") ?? "https://collygedylan.github.io";
  if (!origins.has(origin) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(origin)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const headers = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return Response.json({ error: "method" }, { headers, status: 405 });
  try {
    if (!req.headers.has("authorization")) throw new Fault("forbidden", 403);
    const input = await req.json();
    const actor = await authorize(req, input?.action === "cron_sync");
    if (!actor) throw new Fault("forbidden", 403);
    if (!input || typeof input.action !== "string") throw new Fault("invalid_request");
    return Response.json(await action(actor, input), { headers });
  } catch (error) {
    const fault = error instanceof Fault ? error : new Fault("request_failed", error instanceof SyntaxError ? 400 : 502);
    return Response.json({ error: fault.code }, { status: fault.status, headers });
  }
}

if (import.meta.main) Deno.serve(handlePlaid);
