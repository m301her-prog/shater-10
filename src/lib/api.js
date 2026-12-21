const SITE = 'https://shater-app-5ss.pages.dev';

const isNative = () =>
  typeof window !== 'undefined' &&
  window.Capacitor &&
  typeof window.Capacitor.isNativePlatform === 'function' &&
  window.Capacitor.isNativePlatform();

export const API_BASE = isNative() ? SITE : '';

export const TOKEN_KEY = 'shater_cred';
export const NAME_KEY = 'shater_name';
export const GUEST_KEY = 'shater_guest';

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
};

export const setToken = (t) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {}
};

export const getName = () => {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
};

export const setName = (n) => {
  try {
    if (n) localStorage.setItem(NAME_KEY, n);
    else localStorage.removeItem(NAME_KEY);
  } catch {}
};

export const isGuest = () => {
  try {
    return localStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
};

export const setGuest = (on) => {
  try {
    if (on) localStorage.setItem(GUEST_KEY, '1');
    else localStorage.removeItem(GUEST_KEY);
  } catch {}
};

export const signOut = () => {
  setToken('');
  setName('');
  setGuest(false);
  try {
    window.location.reload();
  } catch {}
};

export async function api(path, { method = 'GET', body, query } = {}) {
  const url = new URL(API_BASE + '/api/v2' + path, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
    });
  }
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['x-shater-credential'] = token;

  const res = await fetch(url.toString(), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg = (data && (data.message || data.error)) || 'فشل الاتصال بالسيرفر';
    throw new Error(msg);
  }
  return data;
}

export async function signInWithGoogle(credential) {
  const data = await api('/auth/google', { method: 'POST', body: { credential } });
  setToken(credential);
  setName((data && data.name) || '');
  setGuest(false);
  return data;
}
