'use strict';
/* =========================================================
   Login staf Barber Spes — Google (Gmail) lewat Supabase Auth
   Role disimpan di tabel public.staff (lihat supabase/setup.sql):
     super_admin  semua menu + kelola user
     developer    semua menu + alat teknis, tanpa kelola user
     admin        kasir: Kasir, Booking, Customer
   Dipakai oleh index.html (halaman login) dan app.html (aplikasi kasir).
   ========================================================= */
window.SpesAuth = (() => {
  const cfg = window.SPES_CONFIG || {};
  const configured = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const isLocal = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);

  const ROLES = {
    super_admin: { label: 'Super Admin', views: ['dashboard', 'kasir', 'booking', 'arus', 'customer', 'settings'], manageUsers: true, tools: true },
    developer: { label: 'Developer', views: ['dashboard', 'kasir', 'booking', 'arus', 'customer', 'settings'], manageUsers: false, tools: true },
    admin: { label: 'Admin (Kasir)', views: ['kasir', 'booking', 'customer'], manageUsers: false, tools: false },
  };

  let client = null;
  function sb() {
    if (!configured) return null;
    if (!client) {
      if (!window.supabase || !window.supabase.createClient) throw new Error('Library Supabase gagal dimuat (js/vendor/supabase.min.js).');
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      });
    }
    return client;
  }

  // alamat folder aplikasi (http://localhost/barberspes/ atau https://barberspes.vercel.app/)
  const base = () => location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

  async function signIn() {
    if (!configured) throw new Error('Login Google belum diaktifkan. Isi js/config.js (lihat SETUP-LOGIN.md).');
    const { error } = await sb().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: base() + 'app.html', queryParams: { prompt: 'select_account' } },
    });
    if (error) throw error;
  }

  async function signOut(to = 'index.html') {
    try { if (configured) await sb().auth.signOut(); } catch (e) { /* tetap keluar */ }
    if (to) location.replace(base() + to);
  }

  /* Siapa yang sedang login?
     status: ok | anon | unregistered | locked | error */
  async function current() {
    if (!configured) {
      return isLocal
        ? { status: 'ok', local: true, role: 'super_admin', email: '', name: 'Mode lokal', avatar: '' }
        : { status: 'locked' };
    }
    try {
      const { data: { session }, error } = await sb().auth.getSession();
      if (error) throw error;
      if (!session) return { status: 'anon' };
      const u = session.user, email = String(u.email || '').toLowerCase();
      const meta = u.user_metadata || {};
      const { data: row, error: e2 } = await sb().from('staff').select('email, role, name').eq('email', email).maybeSingle();
      if (e2) throw e2;
      if (!row || !ROLES[row.role]) {
        await sb().auth.signOut();
        return { status: 'unregistered', email };
      }
      return { status: 'ok', role: row.role, email, name: row.name || meta.full_name || meta.name || email, avatar: meta.avatar_url || meta.picture || '' };
    } catch (e) {
      return { status: 'error', message: e.message || String(e) };
    }
  }

  /* ---------- kelola user (hanya super_admin; dijaga RLS di database) ---------- */
  const norm = (e) => String(e || '').trim().toLowerCase();
  async function listStaff() {
    const { data, error } = await sb().from('staff').select('email, role, name, created_at').order('created_at');
    if (error) throw error;
    return data || [];
  }
  async function saveStaff(email, role, name) {
    if (!ROLES[role]) throw new Error('Role tidak dikenal.');
    const { error } = await sb().from('staff').upsert({ email: norm(email), role, name: String(name || '').trim() || null });
    if (error) throw error;
  }
  async function removeStaff(email) {
    const { error } = await sb().from('staff').delete().eq('email', norm(email));
    if (error) throw error;
  }

  return { configured, isLocal, ROLES, client: sb, signIn, signOut, current, listStaff, saveStaff, removeStaff };
})();
