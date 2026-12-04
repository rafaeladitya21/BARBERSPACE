/* =========================================================
   Konfigurasi login Barber Spes (Supabase + Google)
   Isi 2 nilai di bawah dari Supabase: Project Settings → API.
   Panduan lengkap: SETUP-LOGIN.md

   Selama masih kosong:
   - di http://localhost/... aplikasi jalan tanpa login (mode lokal, akses penuh)
   - di internet (mis. Vercel) aplikasi kasir dikunci
   Anon key memang boleh terlihat publik; keamanan diatur oleh aturan RLS
   di database (supabase/setup.sql).
   ========================================================= */
window.SPES_CONFIG = {
  supabaseUrl: 'https://ftkvdpbvavbkjuqkzaxz.supabase.co',
  supabaseAnonKey: 'sb_publishable_hpktisPpg6gecvvwdCCexg_ghGqFwjU', // publishable key (aman untuk publik)
  // kunci publik push notification (pasangan VAPID_PRIVATE_KEY di Edge Function Secrets)
  vapidPublicKey: 'BFJJiZ-5NS8RtVAUrwYxMZlBS3Wub6unW91NXaID3lvhmwaIesSpI_zmr9Oxx07s6qBbuwwVA4vgFWmj3NegJ7E',
};
