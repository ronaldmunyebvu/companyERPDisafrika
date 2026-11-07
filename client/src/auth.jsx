import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [me, setup] = await Promise.all([
        api.get('/auth/me').catch((error) => {
          if (error.status === 401) return null;
          throw error;
        }),
        api.get('/auth/setup-status'),
      ]);

      if (me) {
        setUser(me.user);
        setSettings(me.settings);
      } else {
        setUser(null);
        setSettings(null);
      }
      setNeedsSetup(Boolean(setup?.needsSetup));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => setLoading(false));
  }, [refresh]);

  useEffect(() => {
    function handleUnauthorized() {
      setUser(null);
      setSettings(null);
      setNeedsSetup(false);
    }
    window.addEventListener('disafrika:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('disafrika:unauthorized', handleUnauthorized);
  }, []);

  async function login(email, password) {
    const data = await api.post('/auth/login', { email, password });
    setUser(data.user);
    setSettings(data.settings);
    setNeedsSetup(false);
    return data;
  }

  async function setup(payload) {
    const data = await api.post('/auth/setup', payload);
    setUser(data.user);
    setSettings(data.settings);
    setNeedsSetup(false);
    return data;
  }

  async function logout() {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      setSettings(null);
    }
  }

  const value = {
    user,
    settings,
    needsSetup,
    loading,
    login,
    setup,
    logout,
    refresh,
    setSettings,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
