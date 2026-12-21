// M A — Google sign-in gate (runs before the app, patches fetch)
// Keeps the session alive: the worker issues a long-lived session id (60 days) after Google
// sign-in, and that id is what the app sends from then on, so the 1-hour Google token is
// only used once, at sign-in.
(function () {
  var CLIENT_ID = '373408708961-9im17vbiea0m257r34ern8623uibl1k4.apps.googleusercontent.com';
  var KEY = 'shater_cred';        // Google id token (short lived, only for sign-in)
  var SESS_KEY = 'shater_sess';   // worker session id (long lived)
  var NAME_KEY = 'shater_name';
  var API_HOST = 'https://shater-app-5ss.pages.dev';
  var NATIVE = typeof window !== 'undefined' && window.Capacitor &&
               typeof window.Capacitor.isNativePlatform === 'function' &&
               window.Capacitor.isNativePlatform();
  var API_BASE = NATIVE ? API_HOST : '';
  var prefs = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Preferences) || null;

  var mem = { cred: null, sess: null };
  try { mem.cred = localStorage.getItem(KEY); mem.sess = localStorage.getItem(SESS_KEY); } catch (e) {}

  function store(k, v) {
    mem[k] = v;
    try { localStorage.setItem(k, v); } catch (e) {}
    try { if (prefs) prefs.set({ key: k, value: v }); } catch (e) {}
  }
  function drop(k) {
    mem[k] = null;
    try { localStorage.removeItem(k); } catch (e) {}
    try { if (prefs) prefs.remove({ key: k }); } catch (e) {}
  }
  // durable copy from native Preferences (survives WebView data being cleared)
  if (prefs && !mem.sess) {
    try {
      prefs.get({ key: SESS_KEY }).then(function (r) {
        if (r && r.value && !mem.sess) { mem.sess = r.value; try { localStorage.setItem(SESS_KEY, r.value); } catch (e) {} }
      }).catch(function () {});
    } catch (e) {}
  }

  function el(id) { return document.getElementById(id); }
  function showGate() { var g = el('shater-gate'); if (g) g.style.display = 'flex'; }
  function hideGate() { var g = el('shater-gate'); if (g) g.style.display = 'none'; }
  function setStatus(t) { var s = el('shater-gate-status'); if (s) s.textContent = t; }

  function dropSession(msg) {
    drop(SESS_KEY); drop(KEY); drop(NAME_KEY);
    showGate();
    if (msg) setStatus(msg);
  }
  window.shaterSignOut = function () { dropSession(''); location.reload(); };

  function isApi(url) {
    return url.indexOf('/api/') === 0 || url.indexOf(location.origin + '/api/') === 0 ||
           url.indexOf(API_HOST + '/api/') === 0;
  }

  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (isApi(url)) {
        init = init || {};
        var headers = new Headers(init.headers || (input && input.headers) || {});
        if (mem.sess) headers.set('x-shater-session', mem.sess);
        else if (mem.cred) headers.set('x-shater-credential', mem.cred);
        init.headers = headers;
      }
    } catch (e) {}
    return nativeFetch(input, init).then(function (r) {
      try {
        var u2 = typeof input === 'string' ? input : (input && input.url) || '';
        if (isApi(u2) && r && r.status === 401 && mem.sess) {
          dropSession('انتهت الجلسة — سجّل الدخول تاني عشان بياناتك تتحفظ في حسابك.');
        }
      } catch (e) {}
      return r;
    });
  };

  function onCredential(resp) {
    var token = resp && resp.credential;
    if (!token) return;
    store(KEY, token);
    nativeFetch(API_BASE + '/api/v2/auth/google', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential: token })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.session) store(SESS_KEY, d.session);
      if (d && d.name) store(NAME_KEY, d.name);
      hideGate();
      location.reload();
    }).catch(function () { hideGate(); location.reload(); });
  }

  function startNativeGoogle() {
    var plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.GoogleAuth;
    if (!plugin) { setStatus('تسجيل الدخول بجوجل مش متاح على النسخة دي. جرّب «تجربة عامة».'); return; }
    setStatus('جاري فتح حساب جوجل...');
    plugin.initialize({ clientId: CLIENT_ID, serverClientId: CLIENT_ID, scopes: ['profile', 'email'] })
      .then(function () { return plugin.signIn(); })
      .then(function (user) {
        var auth = (user && user.authentication) || {};
        var token = auth.idToken || (user && user.idToken);
        if (!token) throw new Error('مفيش توكن من جوجل');
        onCredential({ credential: token });
      })
      .catch(function (e) { setStatus('تعذّر تسجيل الدخول بجوجل: ' + ((e && e.message) || 'حاول تاني')); });
  }

  function startGoogle() {
    if (NATIVE) { startNativeGoogle(); return; }
    setStatus('جاري فتح نافذة جوجل...');
    if (!window.google || !google.accounts || !google.accounts.id) { setStatus('تعذّر تحميل جوجل. تأكد من الإنترنت وحاول تاني.'); return; }
    google.accounts.id.initialize({ client_id: CLIENT_ID, callback: onCredential, ux_mode: 'popup' });
    google.accounts.id.prompt(function (n) {
      if (n && n.isNotDisplayed && n.isNotDisplayed()) {
        google.accounts.id.renderButton(el('shater-gate-btn'), { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ar' });
      }
    });
  }

  window.addEventListener('DOMContentLoaded', function () {
    if (!mem.sess && !mem.cred) showGate();
    var btn = el('shater-gate-google'); if (btn) btn.addEventListener('click', startGoogle);
    var guest = el('shater-gate-guest'); if (guest) guest.addEventListener('click', function () { hideGate(); });
    var signout = el('shater-signout'); if (signout) signout.addEventListener('click', window.shaterSignOut);
  });
})();
