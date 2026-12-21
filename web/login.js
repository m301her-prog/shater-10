// Shater — Google sign-in gate (runs before the app, patches fetch)
(function () {
  var CLIENT_ID = '373408708961-9im17vbiea0m257r34ern8623uibl1k4.apps.googleusercontent.com';
  var KEY = 'shater_cred';
  var NAME_KEY = 'shater_name';
  var API_HOST = 'https://shater-app-5ss.pages.dev';
  var NATIVE = typeof window !== 'undefined' && window.Capacitor &&
               typeof window.Capacitor.isNativePlatform === 'function' &&
               window.Capacitor.isNativePlatform();
  var API_BASE = NATIVE ? API_HOST : '';

  // 1) every same-origin /api request carries the Google ID token
  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var isApi = url.indexOf('/api/') === 0 || url.indexOf(location.origin + '/api/') === 0 ||
                  url.indexOf(API_HOST + '/api/') === 0;
      var token = localStorage.getItem(KEY);
      if (isApi && token) {
        init = init || {};
        var headers = new Headers(init.headers || (input && input.headers) || {});
        headers.set('x-shater-credential', token);
        init.headers = headers;
      }
    } catch (e) {}
    return nativeFetch(input, init);
  };

  function el(id) { return document.getElementById(id); }

  function showGate() {
    var g = el('shater-gate');
    if (g) { g.style.display = 'flex'; }
  }
  function hideGate() {
    var g = el('shater-gate');
    if (g) { g.style.display = 'none'; }
  }

  window.shaterSignOut = function () {
    localStorage.removeItem(KEY);
    localStorage.removeItem(NAME_KEY);
    location.reload();
  };

  function onCredential(resp) {
    var token = resp && resp.credential;
    if (!token) return;
    localStorage.setItem(KEY, token);
    nativeFetch(API_BASE + '/api/v2/auth/google', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential: token })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.name) localStorage.setItem(NAME_KEY, d.name);
      hideGate();
      location.reload();
    }).catch(function () {
      hideGate();
      location.reload();
    });
  }

  // native Android sign-in through the Capacitor GoogleAuth plugin (no WebView OAuth)
  function startNativeGoogle() {
    var status = el('shater-gate-status');
    var plugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.GoogleAuth;
    if (!plugin) {
      if (status) status.textContent = 'تسجيل الدخول بجوجل مش متاح على النسخة دي. جرّب «تجربة عامة».';
      return;
    }
    if (status) status.textContent = 'جاري فتح حساب جوجل...';
    plugin.initialize({ clientId: CLIENT_ID, serverClientId: CLIENT_ID, scopes: ['profile', 'email'] })
      .then(function () { return plugin.signIn(); })
      .then(function (user) {
        var auth = (user && user.authentication) || {};
        var token = auth.idToken || (user && user.idToken);
        if (!token) throw new Error('مفيش توكن من جوجل');
        onCredential({ credential: token });
      })
      .catch(function (e) {
        if (status) status.textContent = 'تعذّر تسجيل الدخول بجوجل: ' + ((e && e.message) || 'حاول تاني');
      });
  }

  function startGoogle() {
    if (NATIVE) { startNativeGoogle(); return; }
    var status = el('shater-gate-status');
    if (status) status.textContent = 'جاري فتح نافذة جوجل...';
    if (!window.google || !google.accounts || !google.accounts.id) {
      if (status) status.textContent = 'تعذّر تحميل جوجل. تأكد من الإنترنت وحاول تاني.';
      return;
    }
    google.accounts.id.initialize({ client_id: CLIENT_ID, callback: onCredential, ux_mode: 'popup' });
    google.accounts.id.prompt(function (notification) {
      if (notification && notification.isNotDisplayed && notification.isNotDisplayed()) {
        google.accounts.id.renderButton(el('shater-gate-btn'), { theme: 'filled_blue', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ar' });
      }
    });
  }

  window.addEventListener('DOMContentLoaded', function () {
    if (!localStorage.getItem(KEY)) showGate();
    var btn = el('shater-gate-google');
    if (btn) btn.addEventListener('click', startGoogle);
    var guest = el('shater-gate-guest');
    if (guest) guest.addEventListener('click', function () { hideGate(); });
    var signout = el('shater-signout');
    if (signout) signout.addEventListener('click', window.shaterSignOut);
  });
})();
