import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { ToastProvider } from './components/Toast.jsx';
import Logo from './components/Logo.jsx';
import Login from './pages/Login.jsx';
import UserApp from './pages/UserApp.jsx';
import AdminApp from './admin/AdminApp.jsx';

function BootScreen({ error, onRetry }) {
  return (
    <div className="boot-screen">
      <div className="boot-card">
        <Logo size={54} subtitle />
        {!error ? (
          <>
            <div className="boot-bar"><span /></div>
            <p>Ładowanie CytrusCode Plugin AI…</p>
          </>
        ) : (
          <>
            <p className="boot-error">{error}</p>
            <button type="button" className="btn btn-primary" onClick={onRetry}>Spróbuj ponownie</button>
          </>
        )}
      </div>
    </div>
  );
}

function AppInner() {
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState('');
  const [user, setUser] = useState(null);
  const [config, setConfig] = useState(null);
  const [bootKey, setBootKey] = useState(0);
  const pathname = window.location.pathname;

  const refreshConfig = useCallback(async () => {
    try {
      const cfg = await api('/public/config');
      setConfig(cfg);
      return cfg;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setBooting(true);
    setBootError('');
    (async () => {
      try {
        const [cfg, me] = await Promise.all([
          api('/public/config'),
          api('/auth/me').catch((err) => (err.status === 401 || err.status === 403 ? null : Promise.reject(err)))
        ]);
        if (cancelled) return;
        setConfig(cfg);
        setUser(me?.user || null);
      } catch (err) {
        if (!cancelled) setBootError(err.message || 'Nie udało się połączyć z serwerem.');
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => { cancelled = true; };
  }, [bootKey]);

  useEffect(() => {
    if (pathname === '/admin' && !booting && user && user.role !== 'admin') {
      window.location.replace('/');
    }
  }, [pathname, booting, user]);

  if (booting) return <BootScreen error={bootError} onRetry={() => setBootKey((k) => k + 1)} />;

  if (pathname === '/login') {
    if (user) {
      window.location.replace(user.role === 'admin' ? '/admin' : '/');
      return <BootScreen />;
    }
    return <Login config={config} refreshConfig={refreshConfig} />;
  }

  if (pathname === '/admin') {
    if (!user) {
      window.location.replace('/login');
      return <BootScreen />;
    }
    if (user.role !== 'admin') {
      return (
        <div className="boot-screen">
          <div className="boot-card">
            <Logo size={54} />
            <p className="boot-error">Brak dostępu. Panel administratora wymaga roli administratora.</p>
            <a className="btn btn-primary" href="/">Wróć do aplikacji</a>
          </div>
        </div>
      );
    }
    return <AdminApp user={user} config={config} refreshConfig={refreshConfig} onUserChange={setUser} />;
  }

  // pathname === '/'
  if (!user) {
    window.location.replace('/login');
    return <BootScreen />;
  }
  return <UserApp user={user} config={config} refreshConfig={refreshConfig} onUserChange={setUser} />;
}

export default function App() {
  return (
    <ToastProvider>
      <AppInner />
    </ToastProvider>
  );
}
