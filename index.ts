// Supabase Edge Function: notion-dressings
// Sends the cups filled per dressing to the Notion "Dressing Stock Log"
// ("Produced (actual)" on the row of the NEXT working day, and recalculates "Stock at end").
//
// Secrets needed (Supabase → Edge Functions → Secrets):
//   NOTION_TOKEN        = your Notion integration secret (starts with ntn_ or secret_)
//   NOTION_DATA_SOURCE  = 42ba770a-e71a-8129-9203-000b1aecf3c9   (Dressing Stock Log)
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const NOTION = "https://api.notion.com/v1";
const nextWork = (d: string) => {
  const x = new Date(d + "T12:00:00Z");
  do { x.setUTCDate(x.getUTCDate() + 1); } while (x.getUTCDay() === 0 || x.getUTCDay() === 6);
  return x.toISOString().slice(0, 10);
};
const plain = (p: any) => (p?.rich_text || p?.title || []).map((t: any) => t.plain_text).join("").trim();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const token = Deno.env.get("NOTION_TOKEN"), ds = Deno.env.get("NOTION_DATA_SOURCE");
  if (!token || !ds) return json({ error: "Notion sync is not set up yet (NOTION_TOKEN / NOTION_DATA_SOURCE secrets missing)." }, 500);

  // Only signed-in, active team members may trigger it.
  const auth = req.headers.get("Authorization") ?? "";
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json({ error: "Please sign in again." }, 401);
  const { data: prof } = await userClient.from("profiles").select("active").eq("id", u.user.id).maybeSingle();
  if (!prof?.active) return json({ error: "Account not active." }, 403);

  const body = await req.json().catch(() => ({}));
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: pend, error } = await db.from("tasks").select("id,date,item,sync_error")
    .eq("synced", false).eq("status", "done").eq("action", "dressing").is("deleted_at", null).limit(500);
  if (error) return json({ error: error.message }, 500);
  const todo = (pend ?? []).filter((t) => body?.force || !t.sync_error);
  if (!todo.length) return json({ message: "Nothing new to send to Notion." });

  const groups = new Map<string, { date: string; name: string; ids: string[] }>();
  for (const t of todo) {
    const k = t.date + "|" + t.item.trim().toLowerCase();
    if (!groups.has(k)) groups.set(k, { date: t.date, name: t.item.trim(), ids: [] });
    groups.get(k)!.ids.push(t.id);
  }
  const H = { Authorization: "Bearer " + token, "Notion-Version": "2025-09-03", "Content-Type": "application/json" };
  const rowsCache = new Map<string, any[]>();
  let sent = 0; const missing: string[] = [];

  for (const g of groups.values()) {
    // total cups of this dressing finished on that day (all operators together)
    const { data: all } = await db.from("tasks").select("item,done_qty").eq("date", g.date)
      .eq("status", "done").eq("action", "dressing").is("deleted_at", null);
    const total = (all ?? []).filter((t) => t.item.trim().toLowerCase() === g.name.toLowerCase())
      .reduce((a, t) => a + (Number(t.done_qty) || 0), 0);
    const target = nextWork(g.date);
    if (!rowsCache.has(target)) {
      const r = await fetch(`${NOTION}/data_sources/${ds}/query`, { method: "POST", headers: H,
        body: JSON.stringify({ filter: { property: "Date", date: { equals: target } }, page_size: 100 }) });
      const j = await r.json();
      if (!r.ok) return json({ error: "Notion: " + (j.message || r.status) }, 502);
      rowsCache.set(target, j.results || []);
    }
    const rows = rowsCache.get(target)!.filter((p: any) => plain(p.properties?.["Dressing"]).toLowerCase() === g.name.toLowerCase());
    if (rows.length !== 1) {
      const err = rows.length ? "2+ rows in Notion" : "Not in Notion for " + target;
      missing.push(`${g.name} (${target})`);
      await db.from("tasks").update({ sync_error: err }).in("id", g.ids);
      continue;
    }
    const p = rows[0].properties;
    const props: Record<string, unknown> = { "Produced (actual)": { number: total } };
    const start = p["Stock at start"]?.number, used = p["Consumed"]?.number;
    if (start != null && used != null) props["Stock at end"] = { number: start + total - used };
    const up = await fetch(`${NOTION}/pages/${rows[0].id}`, { method: "PATCH", headers: H, body: JSON.stringify({ properties: props }) });
    if (!up.ok) { const j = await up.json().catch(() => ({})); await db.from("tasks").update({ sync_error: "Notion: " + (j.message || up.status) }).in("id", g.ids); continue; }
    await db.from("tasks").update({ synced: true, sync_error: null, notion_date: target }).in("id", g.ids);
    sent++;
  }
  return json({ message: (sent ? `Sent ${sent} dressing${sent > 1 ? "s" : ""} to Notion.` : "") +
    (missing.length ? ` Not found in the Notion Dressing Stock Log: ${missing.join(", ")}. Check the dressing name matches.` : "") });
});
