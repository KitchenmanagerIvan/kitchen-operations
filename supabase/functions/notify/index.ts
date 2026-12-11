// Supabase Edge Function: notify
// Phone notifications (Web Push) that arrive even when the app is closed.
//   kind "help"    → every active admin:            "🆘 Ana needs help: Red onion julienne"
//   kind "helper"  → the person the admin sent:      "Please help Ana with Red onion julienne"
//   kind "tasks"   → the operators of those tasks:   "New prep for Thu 10 Dec: 6 tasks" / "Prep updated: …"
//                    (tasks open to anyone → all active operators)
//   kind "message" → everyone active:               "📣 New team message"
//   kind "cook_temp"    → admins: a tray under 75 °C   "🌡 F – tray 2: 71 °C (Lili)"
//   kind "cook_missing" → admins: slot over, items not ticked / mixes not finished by 08:30
//
// Secrets (Supabase → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  (made with tools/make-push-keys.html)
//   VAPID_SUBJECT = mailto:your-email@example.com
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fmt = (n: unknown) => String(Math.round(Number(n || 0) * 10) / 10);
const dayLabel = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const kitchenToday = () => new Date(Date.now() - 4 * 3600e3).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
// new Supabase projects: keys come as JSON dictionaries; older ones as single values
const key = (dict: string, legacy: string) => { try { const j = JSON.parse(Deno.env.get(dict) || "{}"); const v = j.default || Object.values(j)[0]; if (v) return String(v); } catch (_) { /* fall back */ } return Deno.env.get(legacy) || ""; };
const cut = (s: string, n = 140) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const pub = Deno.env.get("VAPID_PUBLIC_KEY"), priv = Deno.env.get("VAPID_PRIVATE_KEY");
  if (!pub || !priv) return json({ error: "Push is not set up yet (VAPID keys missing)." }, 500);
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || "mailto:kitchen@example.com", pub, priv);

  // who is calling?
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, key("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"),
    { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json({ error: "Please sign in again." }, 401);
  const db = createClient(Deno.env.get("SUPABASE_URL")!, key("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"));
  const { data: people } = await db.from("profiles").select("id,name,is_admin,active,can_cook");
  const me = people?.find((p) => p.id === u.user.id);
  if (!me?.active) return json({ error: "Account not active." }, 403);
  const name = (id: string | null) => people?.find((p) => p.id === id)?.name || "Someone";
  const operators = (people || []).filter((p) => p.active && !p.is_admin).map((p) => p.id);

  const body = await req.json().catch(() => ({}));
  const kind = body.kind;
  // one notification per person: { userId: {title, body, url, tag} }
  const out = new Map<string, { title: string; body: string; url: string; tag: string }>();

  if (kind === "help" || kind === "helper") {
    const { data: t } = await db.from("tasks").select("*").eq("id", body.task_id).maybeSingle();
    if (!t) return json({ error: "Task not found." }, 404);
    const owner = name(t.worker || t.assignee);
    const qty = t.action === "task" ? "" : ` (${fmt(t.qty)} ${t.action === "dressing" ? "cups" : t.unit})`;
    if (kind === "help") {
      if (t.help_status !== "open") return json({ message: "No open help request." });
      for (const p of people || []) if (p.is_admin && p.active && p.id !== me.id)
        out.set(p.id, { title: "🆘 Help needed", body: cut(`${owner} needs help: ${t.item}${qty}${t.help_note ? " – " + t.help_note : ""}`), url: "./#/admin", tag: "help-" + t.id });
    } else {
      if (!me.is_admin) return json({ error: "Only admins can send a helper." }, 403);
      if (t.helper) out.set(t.helper, t.help_status === "sent"
        ? { title: "Please help " + owner, body: `Help ${owner} with ${t.item}${qty}.`, url: "./#/", tag: "helper-" + t.id }
        : { title: "New task for you", body: `You got part of ${t.item} (help for ${owner}).`, url: "./#/", tag: "helper-" + t.id });
    }
  } else if (kind === "tasks") {
    if (!me.is_admin) return json({ error: "Only admins can send prep." }, 403);
    const ids: string[] = (body.task_ids || []).slice(0, 500);
    if (!ids.length) return json({ message: "No tasks." });
    const { data: ts } = await db.from("tasks").select("id,date,item,qty,unit,action,assignee,worker,team,status,deleted_at").in("id", ids);
    const today = kitchenToday();
    const per = new Map<string, any[]>();
    for (const t of ts || []) {
      if (t.deleted_at || t.status === "done" || t.date < today) continue;  // nothing for old or finished work
      // done by → that person; shared with a team → everyone in it; assigned → that person; open → all operators
      const who: string[] = t.worker ? [t.worker] : (t.team && t.team.length ? t.team : (t.assignee ? [t.assignee] : operators));
      for (const id of who) { if (id === me.id) continue; if (!per.has(id)) per.set(id, []); per.get(id)!.push(t); }
    }
    for (const [id, list] of per) {
      const days = [...new Set(list.map((t) => t.date))].sort();
      const when = days.length === 1 ? (days[0] === today ? "today" : dayLabel(days[0])) : days.map(dayLabel).join(", ");
      const names = list.slice(0, 4).map((t) => t.item).join(", ") + (list.length > 4 ? ` +${list.length - 4} more` : "");
      if (body.mode === "updated")
        out.set(id, { title: "✏️ Prep updated", body: cut(body.detail ? `${body.detail} (${when})` : `${names} changed (${when})`), url: "./#/", tag: "prep-upd-" + days[0] });
      else
        out.set(id, { title: `📋 New prep for ${when}`, body: cut(`${list.length} task${list.length > 1 ? "s" : ""}: ${names}`), url: "./#/", tag: "prep-new-" + days[0] });
    }
  } else if (kind === "message") {
    if (!me.is_admin) return json({ error: "Only admins can post messages." }, 403);
    for (const p of people || []) if (p.active && p.id !== me.id)
      out.set(p.id, { title: "📣 Team message", body: cut(String(body.text || "")), url: "./#/", tag: "msg" });
  } else if (kind === "cook_temp" || kind === "cook_missing") {
    if (!(me.is_admin || me.can_cook)) return json({ error: "No access to Cooking." }, 403);
    const admins = (people || []).filter((p) => p.is_admin && p.active && p.id !== me.id);
    if (kind === "cook_temp") {
      const { data: t } = await db.from("cook_temps").select("*").eq("id", body.temp_id).maybeSingle();
      if (!t || Number(t.temp) >= 75) return json({ message: "Nothing to report." });
      const { data: m } = await db.from("cook_mixes").select("letter,name").eq("id", t.mix_id).maybeSingle();
      for (const p of admins) out.set(p.id, { title: "🌡 Under 75 °C", body: cut(`${m?.letter || ""} – ${m?.name || ""}: tray ${t.tray} at ${fmt(t.temp)} °C (${name(t.by_id)})`), url: "./#/admin/cooking", tag: "cooktemp-" + t.mix_id + "-" + t.tray });
    } else {
      const date = String(body.date || "");
      const { data: ls } = await db.from("cook_lines").select("item,status,slot").eq("date", date).eq("slot", String(body.slot || "")).neq("status", "done");
      const { data: ms } = body.mixes ? await db.from("cook_mixes").select("letter,status").eq("date", date).neq("status", "done") : { data: [] };
      const items = body.mixes ? (ms || []).map((m) => m.letter) : (ls || []).map((l) => l.item);
      if (!items.length) return json({ message: "Nothing missing." });
      const what = body.mixes ? `Mixes not finished by 08:30: ${items.join(", ")}` : `${body.slot}: ${items.length} not done – ${items.slice(0, 5).join(", ")}${items.length > 5 ? " +" + (items.length - 5) : ""}`;
      for (const p of admins) out.set(p.id, { title: "🔥 Cooking – missing", body: cut(what), url: "./#/admin/cooking/" + date, tag: "cookmiss-" + date + "-" + (body.mixes ? "mix" : body.slot) });
    }
  } else return json({ error: "Unknown kind." }, 400);

  if (!out.size) return json({ message: "Nobody to notify." });
  const { data: subs } = await db.from("push_subscriptions").select("*").in("user_id", [...out.keys()]);
  let sent = 0;
  await Promise.all((subs || []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(out.get(s.user_id)), { TTL: 6 * 3600, urgency: ["help", "helper", "cook_temp", "cook_missing"].includes(kind) ? "high" : "normal" });
      sent++;
    } catch (e: any) {
      // phone unsubscribed or app removed → forget this phone
      if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    }
  }));
  const without = [...out.keys()].filter((id) => !(subs || []).some((s) => s.user_id === id)).map(name);
  return json({ message: `Notified ${sent} phone${sent === 1 ? "" : "s"}.`, sent, without_notifications: without });
});
