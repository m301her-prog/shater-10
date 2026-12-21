import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getToken, getName, isGuest, setGuest, setToken, setName, signInWithGoogle } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState(() => ({
    token: getToken(),
    name: getName(),
    guest: isGuest(),
    ready: false,
  }));

  useEffect(() => {
    setState((s) => ({ ...s, ready: true }));
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      signedIn: Boolean(state.token),
      loginWithGoogle: async (credential) => {
        const data = await signInWithGoogle(credential);
        setState({ token: credential, name: (data && data.name) || '', guest: false, ready: true });
        return data;
      },
      enterGuest: () => {
        setGuest(true);
        setToken('');
        setName('');
        setState({ token: '', name: '', guest: true, ready: true });
      },
      logout: () => {
        setToken('');
        setName('');
        setGuest(false);
        setState({ token: '', name: '', guest: false, ready: true });
        try {
          if (window.google?.accounts?.id) window.google.accounts.id.disableAutoSelect();
        } catch {}
      },
    }),
    [state]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth outside AuthProvider');
  return ctx;
};
