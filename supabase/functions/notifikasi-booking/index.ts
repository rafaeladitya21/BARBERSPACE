// =========================================================
// Barber Spes — Edge Function "notifikasi-booking"
// Dipanggil oleh trigger database (supabase/notifikasi.sql) setiap ada
// booking baru, lalu mengirim push notification ke semua perangkat staf
// yang sudah menyalakan notifikasi (tabel push_subs).
//
// Secrets yang dibutuhkan (Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, SPES_HOOK_SECRET
// "Verify JWT" harus DIMATIKAN; pengamannya header x-spes-secret.
// =========================================================
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const env = (k: string) => Deno.env.get(k) ?? "";
webpush.setVapidDetails(env("VAPID_SUBJECT") || "https://barberspes.vercel.app", env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const BLN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const dot = (t: string) => String(t || "").replace(":", ".");
function tanggal(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${HARI[dt.getUTCDay()]} ${d} ${BLN[m - 1]}`;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = env("SPES_HOOK_SECRET");
  if (!secret || req.headers.get("x-spes-secret") !== secret) return new Response("Forbidden", { status: 403 });

  const b = await req.json().catch(() => ({}));
  const when = `${b.date ? tanggal(b.date) : ""}, ${dot(b.time)}–${dot(b.end)}`;
  const payload = JSON.stringify({
    name: b.name ?? "Customer", barber: b.barber ?? "", when, code: b.code ?? "",
    title: `Booking baru: ${b.name ?? "Customer"}`,
    body: `${b.barber ?? ""} · ${when}\nKode ${b.code ?? ""}`,
    tag: `booking-${b.code ?? Date.now()}`,
    url: "app.html#booking",
  });

  const { data: subs, error } = await db.from("push_subs").select("endpoint, p256dh, auth");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let sent = 0, removed = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: "high" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) { // perangkat sudah tidak berlangganan
        await db.from("push_subs").delete().eq("endpoint", s.endpoint);
        removed++;
      }
    }
  }));
  return Response.json({ sent, removed, total: subs?.length ?? 0 });
});
