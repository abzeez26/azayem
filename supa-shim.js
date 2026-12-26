/* عزايم — طبقة الربط مع Supabase
   توفّر للتطبيق نفس الواجهة اللي كان يستخدمها داخل Claude (db / user / downloads)
   وتعرض شاشة الدخول والتسجيل قبل تشغيل التطبيق. */
(function () {
  'use strict';
  const CFG = (window.AZAYEM_CONFIG || window.RAHABA_CONFIG) || {};
  const PHONE_DOMAIN = CFG.phoneDomain || 'phone.azayem.app';
  window.AZAYEM_SUPA = true;

  if (!window.supabase || !CFG.supabaseUrl || !CFG.supabaseAnonKey || /YOUR_/.test(CFG.supabaseUrl + CFG.supabaseAnonKey)) {
    document.addEventListener('DOMContentLoaded', () => fatal('إعدادات الربط ناقصة. افتح ملف config.js واكتب رابط مشروع Supabase والمفتاح العام (anon key).'));
    window.claude = { use: () => new Promise(() => {}) };
    return;
  }
  // نأخذ أصل الرابط فقط، حتى لو انلصق معه /rest/v1/ أو مسافات
  try { CFG.supabaseUrl = new URL(String(CFG.supabaseUrl).trim()).origin; } catch (e) { }
  CFG.supabaseAnonKey = String(CFG.supabaseAnonKey).trim();
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  window.AZAYEM_SB = sb;

  // ---------- أدوات ----------
  const arDigits = t => String(t || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  function intlPhone(p) {
    let d = arDigits(p).replace(/[^\d]/g, '');
    if (d.startsWith('00')) d = d.slice(2);
    if (d.startsWith('05') && d.length === 10) d = '966' + d.slice(1);
    else if (d.startsWith('5') && d.length === 9) d = '966' + d;
    return d;
  }
  const isPhone = u => /^\+?\d{9,}$/.test(arDigits(u).replace(/[\s\-()]/g, ''));
  const isEmail = u => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(u || '').trim());
  const synth = phone => 'p' + intlPhone(phone) + '@' + PHONE_DOMAIN;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  // ===== التحقق من أن المستخدم إنسان (Cloudflare Turnstile) — يشتغل فقط إذا حطيت turnstileSiteKey في config.js
  const CAP = String(CFG.turnstileSiteKey || '').trim();
  let capTok = '', capId = null, capLoad = null, capPrev = null;
  function loadCap() {
    if (!CAP || window.turnstile) return Promise.resolve();
    if (!capLoad) capLoad = new Promise(res => { const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true; s.onload = res; s.onerror = res; document.head.appendChild(s); });
    return capLoad;
  }
  const capHtml = () => CAP ? '<div id="sbCap" style="margin-top:14px;display:flex;justify-content:center;min-height:65px"></div>' : '';
  async function mountCap() {
    capTok = ''; capId = null; if (!CAP) return;
    await loadCap(); const el = document.getElementById('sbCap');
    if (!el || !window.turnstile) return;
    // إذا فيه تحقق قديم من شاشة سابقة نشيله، عشان ما يتعارض مع الجديد
    if (capPrev !== null) { try { window.turnstile.remove(capPrev); } catch (e) { } capPrev = null; }
    let fails = 0;
    try {
      capId = window.turnstile.render(el, {
        sitekey: CAP, language: 'ar', retry: 'auto', 'refresh-expired': 'auto',
        callback: t => { capTok = t; fails = 0; },
        'expired-callback': () => { capTok = ''; },
        'error-callback': () => { capTok = ''; if (++fails <= 3) setTimeout(() => { try { window.turnstile.reset(capId); } catch (e) { } }, 1500); return true; }
      });
      capPrev = capId;
    } catch (e) { }
  }
  const capOpt = () => CAP ? { captchaToken: capTok } : {};
  function capReset() { capTok = ''; try { if (capId !== null && window.turnstile) window.turnstile.reset(capId); } catch (e) { } }
  function capMissing(E) { if (CAP && !capTok) { E(window.turnstile ? 'أكمل التحقق «أنا إنسان» تحت، ثم اضغط مرة ثانية.' : 'تعذّر تحميل التحقق. تأكد من الإنترنت وحدّث الصفحة.'); return true; } return false; }

  function errText(e) {
    const m = String((e && (e.message || e.error_description)) || e || '');
    if (/captcha/i.test(m)) return 'فشل التحقق «أنا إنسان». أعد التحقق وحاول مرة ثانية.';
    if (/Invalid login credentials/i.test(m)) return 'رقم الجوال أو البريد أو كلمة المرور غير صحيحة.';
    if (/already registered|already exists/i.test(m)) return 'هذا الحساب مسجّل من قبل. ادخل من «تسجيل الدخول».';
    if (/Password should be/i.test(m)) return 'كلمة المرور قصيرة. اكتب 6 أحرف أو أرقام على الأقل.';
    if (/rate limit|too many/i.test(m)) return 'محاولات كثيرة. انتظر قليلاً ثم حاول من جديد.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'تعذّر الاتصال بالخادم. تأكد من الإنترنت.';
    if (/Email not confirmed/i.test(m)) return 'البريد غير مؤكد. افتح رسالة التأكيد في بريدك أو اطلب من المسؤول تعطيل التأكيد.';
    return m || 'صار خطأ غير متوقع.';
  }

  // ---------- شاشة الدخول ----------
  let authResolve; const authReady = new Promise(r => { authResolve = r; });
  let session = null, isAdm = false, recovering = false;

  const CSS = `
  #sbAuth{position:fixed;inset:0;z-index:9999;background:var(--bg,#F6F3EC);overflow:auto;display:flex;justify-content:center;align-items:flex-start;padding:28px 16px;direction:rtl;font-family:Tajawal,system-ui,sans-serif}
  #sbAuth .ets{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 16px}
  #sbAuth .et{display:flex;flex-direction:column;align-items:center;text-align:center;gap:4px;padding:14px 8px 12px;border:1.5px solid #E6E0D2;border-radius:16px;color:#555;text-decoration:none;background:#FBFAF6;transition:.15s}
  #sbAuth .et .ei{width:54px;height:54px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#EFEBDF;color:var(--green,#1F4D3A)}
  #sbAuth .et b{font-size:.98rem;color:#222}
  #sbAuth .et small{font-size:.78rem;color:#888;line-height:1.4}
  #sbAuth .et.on{border-color:var(--green,#1F4D3A);background:#fff;box-shadow:0 4px 14px rgba(31,77,58,.12)}
  #sbAuth .et.on .ei{background:var(--green,#1F4D3A);color:#fff}
  #sbAuth .card{width:100%;max-width:420px;background:#fff;border:1px solid #E6E0D2;border-radius:20px;padding:20px;box-shadow:0 8px 30px rgba(0,0,0,.06)}
  #sbAuth h1{margin:0 0 4px;font-size:1.6rem;color:var(--green,#1F4D3A);text-align:center}
  #sbAuth .sub{margin:0 0 16px;text-align:center;color:#6B6F68;font-size:.92rem}
  #sbAuth .tabs{display:flex;background:#F1EDE3;border-radius:14px;padding:4px;margin-bottom:14px}
  #sbAuth .tabs button{flex:1;border:0;background:none;padding:10px;border-radius:10px;font:inherit;font-weight:700;color:#5F665F;cursor:pointer}
  #sbAuth .tabs button.on{background:#fff;color:var(--green,#1F4D3A);box-shadow:0 1px 4px rgba(0,0,0,.08)}
  #sbAuth label{display:block;font-weight:700;margin:12px 0 6px;font-size:.92rem}
  #sbAuth label small{font-weight:400;color:#8A8F86}
  #sbAuth input{width:100%;box-sizing:border-box;padding:13px 14px;border:1.5px solid #E1DBCB;border-radius:12px;font:inherit;font-size:16px;background:#FFFDF8}
  #sbAuth input:focus{outline:none;border-color:var(--green,#1F4D3A)}
  #sbAuth .ltr{direction:ltr;text-align:right}
  #sbAuth .go{width:100%;margin-top:16px;padding:14px;border:0;border-radius:14px;background:var(--green,#1F4D3A);color:#fff;font:inherit;font-weight:800;font-size:1.05rem;cursor:pointer}
  #sbAuth .go[disabled]{opacity:.6}
  #sbAuth .lnk{background:none;border:0;color:var(--green,#1F4D3A);font:inherit;font-weight:700;cursor:pointer;padding:6px 0;text-decoration:underline}
  #sbAuth .err{color:#A33;font-size:.9rem;min-height:1.2em;margin-top:8px}
  #sbAuth .ok{color:#1F6B3F;font-size:.9rem;margin-top:8px}
  #sbAuth .meta{color:#6B6F68;font-size:.85rem;line-height:1.7}
  #sbAuth .two{display:grid;grid-template-columns:1fr 1fr;gap:10px}`;

  // نوع الدخول من الرابط: ?biz لملاك القاعات ومقدّمي الخدمات، ?admin للمسؤول، وبدونها للعملاء
  const ENTRY = (() => { try { const q = new URLSearchParams(location.search); return q.has('admin') ? 'admin' : q.has('biz') ? 'biz' : ''; } catch (e) { return ''; } })();
  const ENTRY_T = { biz: 'دخول ملاك القاعات والمقرات ومقدّمي الخدمات', admin: 'دخول مسؤول النظام' };
  // أيقونات اختيار نوع الحساب (العملاء / الأعمال). المسؤول ما له أيقونة، يدخل من رابطه الخاص
  const IC_USER = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
  const IC_BIZ = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h18"/><path d="M5 21V10l7-5 7 5v11"/><path d="M9 21v-6h6v6"/><path d="M9 11h.01M15 11h.01"/></svg>';
  function entryTiles() {
    const t = (on, href, ic, title, sub) => '<a class="et' + (on ? ' on' : '') + '" href="' + href + '"' + (on ? ' aria-current="page"' : '') + '><span class="ei">' + ic + '</span><b>' + title + '</b><small>' + sub + '</small></a>';
    return '<div class="ets">' +
      t(ENTRY === '', location.pathname, IC_USER, 'عميل', 'احجز مناسبتك وادفع مواجيبك') +
      t(ENTRY === 'biz', location.pathname + '?biz', IC_BIZ, 'قاعة أو مقدّم خدمة', 'سجّل مقرّك أو خدمتك') + '</div>';
  }
  function shell(inner) {
    let el = document.getElementById('sbAuth');
    if (!el) {
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      el = document.createElement('div'); el.id = 'sbAuth'; document.body.appendChild(el);
    }
    const name = CFG.appName || 'عزايم';
    el.innerHTML = '<div class="card"><h1>' + esc(name) + '</h1><p class="sub">' + esc(CFG.slogan || 'تنظيم المناسبات والحجوزات والمواجيب') + '</p>' + (ENTRY === 'admin' ? '<p class="ok" style="text-align:center;margin:0 0 12px">' + ENTRY_T.admin + '</p>' : entryTiles()) + inner + '</div>';
    return el;
  }
  function fatal(msg) { shell('<p class="err" style="text-align:center">' + esc(msg) + '</p>'); }
  const $ = id => document.getElementById(id);

  function showAuth(tab, note) {
    tab = tab || 'in';
    shell('<div class="tabs"><button data-t="in" class="' + (tab === 'in' ? 'on' : '') + '">تسجيل الدخول</button><button data-t="up" class="' + (tab === 'up' ? 'on' : '') + '">حساب جديد</button></div><div id="sbBody"></div>');
    document.querySelectorAll('#sbAuth [data-t]').forEach(b => b.onclick = () => showAuth(b.dataset.t));
    if (tab === 'in') loginView(note); else signupView();
  }

  function loginView(note) {
    $('sbBody').innerHTML =
      (note ? '<p class="ok">' + esc(note) + '</p>' : '') +
      '<label for="sbU">رقم الجوال أو البريد الإلكتروني</label><input id="sbU" class="ltr" autocomplete="username" inputmode="email">' +
      '<label for="sbP">كلمة المرور</label><input id="sbP" type="password" autocomplete="current-password">' +
      capHtml() + '<div class="err" id="sbE" role="alert"></div><button class="go" id="sbGo">دخول</button>' +
      '<div style="text-align:center;margin-top:8px"><button class="lnk" id="sbForgot">نسيت كلمة المرور؟</button></div>';
    const go = async () => {
      const u = $('sbU').value.trim(), p = $('sbP').value;
      if (!u || !p) { $('sbE').textContent = 'اكتب بيانات الدخول.'; return; }
      if (capMissing(t => { $('sbE').textContent = t; })) return;
      $('sbGo').disabled = true; $('sbE').textContent = '';
      try {
        let email = u.toLowerCase();
        if (isPhone(u)) {
          const r = await sb.rpc('login_email', { p: intlPhone(u) });
          email = (r && r.data) || synth(u);
        } else if (!isEmail(u)) throw new Error('اكتب رقم جوال أو بريداً صحيحاً.');
        const { error } = await sb.auth.signInWithPassword({ email, password: p, options: capOpt() });
        if (error) throw error;
      } catch (e) { $('sbE').textContent = errText(e); $('sbGo').disabled = false; capReset(); }
    };
    mountCap();
    $('sbGo').onclick = go; $('sbP').onkeydown = e => { if (e.key === 'Enter') go(); };
    $('sbForgot').onclick = forgotView;
  }

  function signupView() {
    $('sbBody').innerHTML =
      '<label for="sbN">الاسم الكامل</label><input id="sbN" autocomplete="name">' +
      '<label for="sbPh">رقم الجوال</label><input id="sbPh" class="ltr" type="tel" inputmode="tel" placeholder="05xxxxxxxx" autocomplete="tel">' +
      '<label for="sbEm">البريد الإلكتروني <small>(اختياري، يفيدك إذا نسيت كلمة المرور)</small></label><input id="sbEm" class="ltr" type="email" autocomplete="email">' +
      '<div class="two"><div><label for="sbP1">كلمة المرور</label><input id="sbP1" type="password" autocomplete="new-password" placeholder="6 على الأقل"></div>' +
      '<div><label for="sbP2">تأكيدها</label><input id="sbP2" type="password" autocomplete="new-password"></div></div>' +
      '<p class="meta">بتسجيلك توافق على شروط الاستخدام وسياسة الخصوصية، وتقدر تقرأها داخل التطبيق.</p>' +
      capHtml() + '<div class="err" id="sbE" role="alert"></div><button class="go" id="sbGo">إنشاء الحساب</button>';
    mountCap();
    $('sbGo').onclick = async () => {
      const name = $('sbN').value.trim(), phone = $('sbPh').value.trim(), em = $('sbEm').value.trim().toLowerCase();
      const p1 = $('sbP1').value, p2 = $('sbP2').value, E = t => { $('sbE').textContent = t; };
      if (!name) return E('اكتب اسمك.');
      if (intlPhone(phone).length < 11) return E('اكتب رقم جوال صحيح.');
      if (em && !isEmail(em)) return E('البريد الإلكتروني غير صحيح.');
      if (p1.length < 6) return E('كلمة المرور 6 أحرف أو أرقام على الأقل.');
      if (p1 !== p2) return E('كلمتا المرور غير متطابقتين.');
      if (capMissing(E)) return;
      $('sbGo').disabled = true; E('');
      try {
        const t = await sb.rpc('phone_taken', { p: intlPhone(phone) });
        if (t && t.data === true) { $('sbGo').disabled = false; return E('رقم الجوال مسجّل من قبل. ادخل من «تسجيل الدخول».'); }
        const { data, error } = await sb.auth.signUp({ email: em || synth(phone), password: p1, options: Object.assign({ data: { name, phone: intlPhone(phone), email: em } }, capOpt()) });
        if (error) throw error;
        if (!data.session) { showAuth('in', 'تم إنشاء الحساب. إذا وصلك بريد تأكيد افتحه، ثم ادخل برقم جوالك.'); return; }
      } catch (e) { E(errText(e)); $('sbGo').disabled = false; capReset(); }
    };
  }

  function forgotView() {
    $('sbBody').innerHTML =
      '<p class="meta">إذا سجّلت بريدك الإلكتروني نرسل لك رابطاً لتعيين كلمة مرور جديدة. وإذا سجّلت برقم الجوال فقط، تواصل مع مسؤول التطبيق ليعيد تعيينها لك.</p>' +
      '<label for="sbFE">البريد الإلكتروني المسجّل</label><input id="sbFE" class="ltr" type="email">' +
      capHtml() + '<div class="err" id="sbE"></div><button class="go" id="sbGo">أرسل الرابط</button>' +
      (CFG.supportWhatsapp ? '<a class="go" style="display:block;text-align:center;text-decoration:none;background:#1F8B4C;margin-top:10px" target="_blank" rel="noopener" href="https://wa.me/' + intlPhone(CFG.supportWhatsapp) + '?text=' + encodeURIComponent('السلام عليكم، نسيت كلمة المرور في تطبيق ' + (CFG.appName || 'عزايم') + '، ورقم جوالي المسجّل: ') + '">سجّلت برقم الجوال؟ تواصل مع الدعم واتساب</a>' : '') +
      '<div style="text-align:center"><button class="lnk" id="sbBack">رجوع</button></div>';
    $('sbBack').onclick = () => showAuth('in');
    mountCap();
    $('sbGo').onclick = async () => {
      const em = $('sbFE').value.trim().toLowerCase();
      if (!isEmail(em)) { $('sbE').textContent = 'اكتب بريداً صحيحاً.'; return; }
      if (capMissing(t => { $('sbE').textContent = t; })) return;
      $('sbGo').disabled = true;
      const { error } = await sb.auth.resetPasswordForEmail(em, Object.assign({ redirectTo: location.origin + location.pathname }, capOpt()));
      if (error) { $('sbE').textContent = errText(error); $('sbGo').disabled = false; capReset(); return; }
      showAuth('in', 'إذا كان البريد مسجّلاً بيوصلك رابط خلال دقائق. افتحه من نفس الجهاز.');
    };
  }

  function newPasswordView() {
    shell('<h3 style="margin-top:0">تعيين كلمة مرور جديدة</h3><div class="two"><div><label for="sbP1">كلمة المرور</label><input id="sbP1" type="password"></div><div><label for="sbP2">تأكيدها</label><input id="sbP2" type="password"></div></div><div class="err" id="sbE"></div><button class="go" id="sbGo">حفظ</button>');
    $('sbGo').onclick = async () => {
      const p1 = $('sbP1').value;
      if (p1.length < 6) { $('sbE').textContent = 'كلمة المرور 6 على الأقل.'; return; }
      if (p1 !== $('sbP2').value) { $('sbE').textContent = 'كلمتا المرور غير متطابقتين.'; return; }
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) { $('sbE').textContent = errText(error); return; }
      recovering = false; start(session);
    };
  }

  function hideAuth() { const el = document.getElementById('sbAuth'); if (el) el.remove(); }

  let started = false;
  async function start(s) {
    session = s;
    if (recovering) return newPasswordView();
    if (started) return;
    started = true;
    try { const r = await sb.rpc('is_admin'); isAdm = !!(r && r.data); } catch (e) { isAdm = false; }
    hideAuth();
    authResolve();
  }

  sb.auth.onAuthStateChange((ev, s) => {
    if (ev === 'PASSWORD_RECOVERY') { recovering = true; session = s; newPasswordView(); return; }
    if (s && !started) start(s);
    if (!s && started && ev === 'SIGNED_OUT') location.reload();
  });
  const boot = async () => {
    const { data } = await sb.auth.getSession();
    if (data && data.session) start(data.session);
    else if (!started) showAuth('in');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

  // ---------- قاعدة البيانات ----------
  const uid = () => session && session.user ? session.user.id : null;
  const colListeners = new Map();   // col -> Set(listener)
  const docListeners = new Map();   // path -> Set(listener)
  let channel = null;

  function wrapErr(e) {
    const err = new Error(errText(e));
    const m = String((e && e.message) || '');
    err.code = /row-level security|permission|42501/i.test(m + (e && e.code)) ? 'permission_denied' : 'unknown';
    return err;
  }
  const docSnap = (path, data) => ({ id: path.split('/').pop(), exists: data != null, data: () => clone(data == null ? undefined : data), ref: { path } });

  async function fetchCol(col) {
    const out = new Map(); let from = 0; const step = 1000;
    for (;;) {
      const { data, error } = await sb.from('docs').select('path,data').eq('col', col).eq('depth', 2).order('path').range(from, from + step - 1);
      if (error) throw error;
      for (const r of data) out.set(r.path, r.data);
      if (data.length < step) break;
      from += step;
    }
    return out;
  }
  async function fetchDoc(path) {
    const { data, error } = await sb.from('docs').select('data').eq('path', path).maybeSingle();
    if (error) throw error;
    return data ? data.data : null;
  }
  function emitCol(L) {
    if (L.t) return;
    L.t = setTimeout(() => {
      L.t = null;
      const docs = [...L.rows.entries()].map(([p, d]) => docSnap(p, d));
      try { L.cb({ docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) }); } catch (e) { console.error(e); }
    }, 30);
  }
  function applyChange(path, data) {
    const parts = path.split('/');
    if (parts.length === 2) {
      const set = colListeners.get(parts[0]);
      if (set) for (const L of set) { if (data == null) L.rows.delete(path); else L.rows.set(path, data); if (L.ready) emitCol(L); }
    }
    const ds = docListeners.get(path);
    if (ds) for (const L of ds) { try { L.cb(docSnap(path, data)); } catch (e) { console.error(e); } }
  }
  function ensureChannel() {
    if (channel) return;
    channel = sb.channel('docs-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, async payload => {
        const path = (payload.new && payload.new.path) || (payload.old && payload.old.path);
        if (!path) return;
        if (payload.eventType === 'DELETE') { applyChange(path, null); return; }
        const parts = path.split('/');
        if (!(colListeners.has(parts[0]) && parts.length === 2) && !docListeners.has(path)) return;
        try { applyChange(path, await fetchDoc(path)); } catch (e) { }
      })
      .subscribe();
  }
  async function resyncAll() {
    for (const [col, set] of colListeners) {
      try { const rows = await fetchCol(col); for (const L of set) { L.rows = new Map(rows); L.ready = true; emitCol(L); } } catch (e) { }
    }
    for (const [path, set] of docListeners) {
      try { const d = await fetchDoc(path); for (const L of set) L.cb(docSnap(path, d)); } catch (e) { }
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && started){ resyncAll(); if (vCache) refreshVirtual(0); } });
  window.addEventListener('online', () => { if (started) resyncAll(); });

  function docRef(path) {
    return {
      path, id: path.split('/').pop(),
      async get() { try { return docSnap(path, await fetchDoc(path)); } catch (e) { throw wrapErr(e); } },
      async set(data) {
        const v = clone(data);
        const { error } = await sb.from('docs').upsert({ path, data: v }, { onConflict: 'path' });
        if (error) throw wrapErr(error);
        applyChange(path, v);
      },
      async delete() {
        const { error } = await sb.from('docs').delete().eq('path', path);
        if (error) throw wrapErr(error);
        applyChange(path, null);
      },
      onSnapshot(cb, onErr) {
        ensureChannel();
        const L = { cb };
        if (!docListeners.has(path)) docListeners.set(path, new Set());
        docListeners.get(path).add(L);
        fetchDoc(path).then(d => cb(docSnap(path, d))).catch(e => onErr && onErr(wrapErr(e)));
        return () => docListeners.get(path).delete(L);
      }
    };
  }
  function colRef(col) {
    return {
      doc: id => docRef(col + '/' + id),
      onSnapshot(cb, onErr) {
        ensureChannel();
        const L = { cb, rows: new Map(), ready: false, t: null };
        if (!colListeners.has(col)) colListeners.set(col, new Set());
        colListeners.get(col).add(L);
        fetchCol(col).then(rows => { L.rows = rows; L.ready = true; emitCol(L); }).catch(e => onErr && onErr(wrapErr(e)));
        return () => colListeners.get(col).delete(L);
      },
      async get() { const rows = await fetchCol(col); const docs = [...rows.entries()].map(([p, d]) => docSnap(p, d)); return { docs, size: docs.length, empty: !docs.length }; }
    };
  }
  // ---------- المواجيب: جداول محمية بدل الجدول العام ----------
  // wajibBy/<uid>   ← جدول wajibs (الخادم يرجع فقط اللي يحق لك تشوفه)
  // wajibRecv/<uid> ← جدول wajib_meta + تسجيلات «مسؤول الكشف» في docs
  const VIRT = { wajibBy: 1, wajibRecv: 1 };
  const vListeners = { wajibBy: new Set(), wajibRecv: new Set() };
  let vCache = null, vTimer = null, vLoading = null;
  async function selectAll(table, cols) {
    const out = []; let from = 0; const step = 1000;
    for (;;) {
      const { data, error } = await sb.from(table).select(cols).range(from, from + step - 1);
      if (error) throw error;
      out.push(...data); if (data.length < step) break; from += step;
    }
    return out;
  }
  async function loadVirtual() {
    if (vLoading) return vLoading;
    vLoading = (async () => {
      const [rows, metas, claims] = await Promise.all([
        selectAll('wajibs', 'owner,id,event_key,side,data'),
        selectAll('wajib_meta', 'receiver,wkey,kind,event_key,side,value'),
        fetchCol('wajibRecv')
      ]);
      const by = new Map(), recv = new Map(), rowByKey = new Map();
      for (const r of rows) {
        const p = 'wajibBy/' + r.owner; if (!by.has(p)) by.set(p, { items: {} });
        by.get(p).items[r.id] = r.data; rowByKey.set(r.owner + '|' + r.id, r);
      }
      for (const [p, d] of claims) recv.set(p, { items: Object.assign({}, (d && d.items) || {}) });
      for (const m of metas) {
        const p = 'wajibRecv/' + m.receiver; if (!recv.has(p)) recv.set(p, { items: {} });
        recv.get(p).items[(m.kind === 'e' ? 'e~' : '') + m.wkey] = m.value;
      }
      vCache = { by, recv, rowByKey, metas };
      return vCache;
    })();
    try { return await vLoading; } finally { vLoading = null; }
  }
  function emitVirtual() {
    if (!vCache) return;
    for (const [col, set] of Object.entries(vListeners)) {
      const map = col === 'wajibBy' ? vCache.by : vCache.recv;
      const docs = [...map.entries()].map(([p, d]) => docSnap(p, d));
      for (const L of set) { try { L.cb({ docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) }); } catch (e) { console.error(e); } }
    }
  }
  function refreshVirtual(delay) {
    clearTimeout(vTimer);
    vTimer = setTimeout(async () => { try { await loadVirtual(); emitVirtual(); } catch (e) { console.warn(e); } }, delay == null ? 250 : delay);
  }
  let vChannel = null;
  function ensureVChannel() {
    if (vChannel) return;
    vChannel = sb.channel('wajib-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wajibs' }, () => refreshVirtual())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wajib_meta' }, () => refreshVirtual())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.wajibRecv' }, () => refreshVirtual())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.exportPay' }, () => refreshVirtual(800))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.bookings' }, () => refreshVirtual(800))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.settings' }, () => refreshVirtual(800))
      .subscribe();
  }
  function vColRef(col) {
    return {
      doc: id => vDocRef(col + '/' + id),
      onSnapshot(cb, onErr) {
        ensureVChannel();
        const L = { cb }; vListeners[col].add(L);
        loadVirtual().then(() => emitVirtual()).catch(e => onErr && onErr(wrapErr(e)));
        return () => vListeners[col].delete(L);
      },
      async get() { const c = await loadVirtual(); const map = col === 'wajibBy' ? c.by : c.recv; const docs = [...map.entries()].map(([p, d]) => docSnap(p, d)); return { docs, size: docs.length, empty: !docs.length }; }
    };
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function vDocRef(path) {
    const [col, who] = path.split('/');
    return {
      path, id: who,
      async get() { const c = await loadVirtual(); const m = col === 'wajibBy' ? c.by : c.recv; return docSnap(path, m.get(path) || null); },
      async delete() { return this.set({ items: {} }); },
      onSnapshot(cb) { ensureVChannel(); const L = { cb: snap => { const d = snap.docs.find(x => x.ref.path === path); cb(d || docSnap(path, null)); } }; vListeners[col].add(L); loadVirtual().then(emitVirtual); return () => vListeners[col].delete(L); },
      async set(doc) {
        if (who !== uid()) throw wrapErr({ message: 'permission denied' });
        const c = await loadVirtual();
        const next = (doc && doc.items) || {};
        if (col === 'wajibBy') {
          const cur = ((c.by.get(path) || {}).items) || {};
          const ups = [], dels = [];
          for (const id in next) { const v = next[id]; if (!v || !v.eventKey) continue; if (!same(cur[id], v)) ups.push({ owner: who, id, event_key: v.eventKey, side: v.side || null, data: v }); }
          for (const id in cur) if (!(id in next)) dels.push(id);
          if (ups.length) { const { error } = await sb.from('wajibs').upsert(ups, { onConflict: 'owner,id' }); if (error) throw wrapErr(error); }
          if (dels.length) { const { error } = await sb.from('wajibs').delete().eq('owner', who).in('id', dels); if (error) throw wrapErr(error); }
        } else {
          const cur = ((c.recv.get(path) || {}).items) || {};
          const claimsNext = {}; let claimsChanged = false;
          const ups = [], dels = [];
          for (const k in next) {
            if (k.startsWith('__mgr|')) { claimsNext[k] = next[k]; if (!same(cur[k], next[k])) claimsChanged = true; continue; }
            if (same(cur[k], next[k])) continue;
            const kind = k.startsWith('e~') ? 'e' : 'r', wkey = kind === 'e' ? k.slice(2) : k;
            const r = c.rowByKey.get(wkey);
            if (!r) continue;
            ups.push({ receiver: who, wkey, kind, event_key: r.event_key, side: r.side, value: next[k] });
          }
          for (const k in cur) if (!(k in next)) {
            if (k.startsWith('__mgr|')) { claimsChanged = true; continue; }
            const kind = k.startsWith('e~') ? 'e' : 'r'; dels.push({ wkey: kind === 'e' ? k.slice(2) : k, kind });
          }
          if (claimsChanged) await docRef(path).set({ items: claimsNext, updatedAt: new Date().toISOString() });
          if (ups.length) { const { error } = await sb.from('wajib_meta').upsert(ups, { onConflict: 'receiver,wkey,kind' }); if (error) throw wrapErr(error); }
          for (const d of dels) { const { error } = await sb.from('wajib_meta').delete().eq('receiver', who).eq('wkey', d.wkey).eq('kind', d.kind); if (error) throw wrapErr(error); }
        }
        await loadVirtual(); emitVirtual();
      }
    };
  }
  const db = {
    collection: c => VIRT[c] ? vColRef(c) : colRef(c),
    doc: p => { const parts = p.split('/'); return VIRT[parts[0]] && parts.length === 2 ? vDocRef(p) : docRef(p); }
  };

  // ---------- المستخدم ----------
  const user = {
    id: async () => uid(),
    isOwner: async () => isAdm,
    canEdit: async () => false,
    can: async () => true,
    me: async () => { const m = (session && session.user && session.user.user_metadata) || {}; return { name: m.name || '', phone: m.phone || '', email: m.email || '' }; },
    profiles: async ids => {
      const out = {}; if (!ids || !ids.length) return out;
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await sb.from('profiles').select('id,name').in('id', ids.slice(i, i + 200));
        for (const r of (data || [])) out[r.id] = { name: r.name };
      }
      return out;
    }
  };

  // ---------- التنزيلات ----------
  const downloads = {
    async save(o) {
      const blob = o.data instanceof Blob ? o.data : new Blob([o.data]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = o.filename || 'file'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
  };

  // ---------- واجهة للتطبيق ----------
  window.AZAYEM = {
    meta: () => { const m = Object.assign({}, (session && session.user && session.user.user_metadata) || {}); if (/@phone\.(rahaba|azayem)\.app$/i.test(m.email || '')) m.email = ''; return m; },
    entry: () => ENTRY,
    loginId: () => { const u = session && session.user; if (!u) return ''; return u.email && !u.email.endsWith('@' + PHONE_DOMAIN) && !/@phone\.(rahaba|azayem)\.app$/.test(u.email) ? u.email : ((u.user_metadata && u.user_metadata.phone) || ''); },
    signOut: async () => { try { await sb.auth.signOut(); } catch (e) { } location.reload(); },
    setPassword: async pw => { const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw wrapErr(error); },
    deleteMe: async () => { const { error } = await sb.rpc('delete_my_account'); if (error) throw wrapErr(error); try { await sb.auth.signOut(); } catch (e) { } },
    updateMeta: async m => { try { await sb.auth.updateUser({ data: m }); } catch (e) { } },
    // نسخة احتياطية كاملة (للمسؤول فقط؛ الخادم يرفض غيره)
    backup: async () => {
      const all = async (table, order) => {
        const out = []; const step = 1000;
        for (let from = 0; ; from += step) {
          const { data, error } = await sb.from(table).select('*').order(order).range(from, from + step - 1);
          if (error) throw wrapErr(error);
          out.push(...(data || [])); if (!data || data.length < step) break;
        }
        return out;
      };
      const res = { app: CFG.appName || 'عزايم', project: CFG.supabaseUrl, at: new Date().toISOString(), tables: {} };
      res.tables.docs = await all('docs', 'path');
      { const r = await sb.rpc('admin_profiles');
        if (!r.error && Array.isArray(r.data)) res.tables.profiles = r.data;
        else { const { data, error } = await sb.from('profiles').select('id,name').order('id'); res.tables.profiles = error ? { error: String(error.message || error) } : (data || []); } }
      for (const [t, o] of [['wajibs', 'id'], ['wajib_meta', 'wkey']]) { try { res.tables[t] = await all(t, o); } catch (e) { res.tables[t] = { error: String(e && e.message || e) }; } }
      return res;
    }
  };
  window.claude = {
    use: async name => {
      await authReady;
      if (name === 'db') return db;
      if (name === 'user') return user;
      if (name === 'downloads') return downloads;
      throw new Error('unknown capability ' + name);
    }
  };
})();
