import { useState } from 'react';
import {
  ArrowRight, Eye, EyeOff, Lock, Mail, User, Sparkles, Boxes, TerminalSquare,
  ShieldCheck, Download, AlertTriangle, Info, CheckCircle2, KeyRound
} from 'lucide-react';
import { api } from '../api.js';
import Logo from '../components/Logo.jsx';

const FEATURES = [
  { icon: Sparkles, title: 'Opisz po polsku', text: 'Napisz, co ma robić plugin. AI tworzy kompletny kod Java, plugin.yml i konfigurację.' },
  { icon: TerminalSquare, title: 'Prawdziwy Maven', text: 'Backend pobiera paper-api, purpur-api lub spigot-api i kompiluje działający plik .jar.' },
  { icon: Boxes, title: 'Paper, Purpur, Spigot', text: 'Wersje Minecraft od 1.16.5 do 1.21.11. Komendy, permisje, zdarzenia, GUI i zapis danych.' },
  { icon: Download, title: 'JAR i źródła', text: 'Pobierz gotowy plugin, archiwum ZIP z kodem oraz przeglądaj pliki w edytorze.' }
];

export default function Login({ config, refreshConfig }) {
  const [tab, setTab] = useState('login');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loginForm, setLoginForm] = useState({ identifier: '', password: '' });
  const [registerForm, setRegisterForm] = useState({ username: '', email: '', password: '', confirm: '' });

  const app = config?.app || {};
  const regEnabled = app.registrationEnabled !== false;
  const firstRun = Boolean(config?.firstRun);
  const aiConfigured = Boolean(config?.ai?.configured);

  const switchTab = (next) => {
    setTab(next);
    setError('');
    setNotice('');
    setShowPass(false);
  };

  const submitLogin = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!loginForm.identifier.trim() || !loginForm.password) {
      setError('Podaj login (lub e-mail) i hasło.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/auth/login', { method: 'POST', body: loginForm });
      window.location.href = res.user.role === 'admin' ? '/admin' : '/';
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const submitRegister = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const { username, email, password, confirm } = registerForm;
    if (!username.trim() || !email.trim() || !password) {
      setError('Wypełnij wszystkie pola.');
      return;
    }
    if (password !== confirm) {
      setError('Hasła nie są identyczne.');
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Hasło musi mieć co najmniej 8 znaków, w tym literę i cyfrę.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/auth/register', { method: 'POST', body: { username: username.trim(), email: email.trim(), password } });
      window.location.href = res.user.role === 'admin' ? '/admin' : '/';
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-bg-orb orb-a" />
      <div className="login-bg-orb orb-b" />
      <div className="login-shell">
        <section className="login-hero">
          <Logo size={52} subtitle />
          <div className="login-hero-copy">
            <div className="eyebrow"><Sparkles size={14} /> Generator pluginów Minecraft z AI</div>
            <h1>Z opisu po polsku do <span className="grad-text">działającego pluginu.</span></h1>
            <p className="login-lead">
              {app.tagline || 'Opisz plugin po polsku. Odbierz kompletny projekt Java i prawdziwy plik .JAR gotowy do folderu /plugins.'}
            </p>
          </div>

          <div className="login-features">
            {FEATURES.map((f) => (
              <div className="login-feature" key={f.title}>
                <div className="feature-icon"><f.icon size={19} /></div>
                <div>
                  <strong>{f.title}</strong>
                  <span>{f.text}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="login-targets">
            <span className="chip"><Boxes size={13} /> Paper</span>
            <span className="chip"><Boxes size={13} /> Purpur</span>
            <span className="chip"><Boxes size={13} /> Spigot</span>
            <span className="chip"><ShieldCheck size={13} /> Minecraft 1.16.5 – 1.21.11</span>
          </div>
        </section>

        <section className="login-panel">
          <div className="login-card">
            <div className="auth-tabs" role="tablist" aria-label="Logowanie i rejestracja">
              <button type="button" role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'active' : ''} onClick={() => switchTab('login')}>
                Logowanie
              </button>
              <button type="button" role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'active' : ''} onClick={() => switchTab('register')}>
                Rejestracja
              </button>
            </div>

            {!aiConfigured && (
              <div className="banner banner-warn banner-sm">
                <AlertTriangle size={17} />
                <div>
                  <strong>Generowanie AI nie jest jeszcze skonfigurowane.</strong>
                  <span>Konta, panel i historia działają. Administrator musi dodać klucz API w Ustawieniach AI.</span>
                </div>
              </div>
            )}

            {tab === 'login' ? (
              <form className="auth-form" onSubmit={submitLogin} noValidate>
                <div className="auth-heading">
                  <h2>Witaj ponownie</h2>
                  <p>Zaloguj się, aby generować i edytować swoje pluginy.</p>
                </div>
                {error && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}
                {notice && <div className="success-box"><CheckCircle2 size={17} /><span>{notice}</span></div>}
                <label className="field">
                  <span className="label">Login lub e-mail</span>
                  <div className="input-icon">
                    <User size={17} />
                    <input
                      className="input" type="text" name="identifier" autoComplete="username" placeholder="np. admin lub admin@example.com"
                      value={loginForm.identifier} onChange={(e) => setLoginForm({ ...loginForm, identifier: e.target.value })} disabled={busy}
                    />
                  </div>
                </label>
                <label className="field">
                  <span className="label">Hasło</span>
                  <div className="input-icon">
                    <Lock size={17} />
                    <input
                      className="input input-with-btn" type={showPass ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Twoje hasło"
                      value={loginForm.password} onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })} disabled={busy}
                    />
                    <button type="button" className="input-reveal" onClick={() => setShowPass((v) => !v)} aria-label={showPass ? 'Ukryj hasło' : 'Pokaż hasło'} tabIndex={-1}>
                      {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </label>
                <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
                  {busy ? <span className="spinner spinner-sm" /> : <ArrowRight size={18} />}
                  {busy ? 'Logowanie…' : 'Zaloguj się'}
                </button>
                <p className="auth-switch">
                  Nie masz konta?{' '}
                  <button type="button" className="link-btn" onClick={() => switchTab('register')} disabled={!regEnabled}>Zarejestruj się</button>
                </p>
              </form>
            ) : (
              <form className="auth-form" onSubmit={submitRegister} noValidate>
                <div className="auth-heading">
                  <h2>Utwórz konto</h2>
                  <p>Zacznij generować pluginy w kilka sekund.</p>
                </div>
                {firstRun && (
                  <div className="banner banner-info banner-sm">
                    <Info size={17} />
                    <div>
                      <strong>Pierwsze konto w tej instalacji.</strong>
                      <span>Otrzyma ono automatycznie rolę administratora i dostęp do panelu /admin.</span>
                    </div>
                  </div>
                )}
                {!regEnabled && (
                  <div className="error-box" role="alert"><AlertTriangle size={17} /><span>Rejestracja nowych kont jest wyłączona przez administratora.</span></div>
                )}
                {error && <div className="error-box" role="alert"><AlertTriangle size={17} /><span>{error}</span></div>}
                {notice && <div className="success-box"><CheckCircle2 size={17} /><span>{notice}</span></div>}
                <label className="field">
                  <span className="label">Nazwa użytkownika</span>
                  <div className="input-icon">
                    <User size={17} />
                    <input
                      className="input" type="text" name="username" autoComplete="username" placeholder="3-24 znaki: litery, cyfry, . _ -"
                      value={registerForm.username} onChange={(e) => setRegisterForm({ ...registerForm, username: e.target.value })} disabled={busy || !regEnabled}
                    />
                  </div>
                </label>
                <label className="field">
                  <span className="label">Adres e-mail</span>
                  <div className="input-icon">
                    <Mail size={17} />
                    <input
                      className="input" type="email" name="email" autoComplete="email" placeholder="ty@example.com"
                      value={registerForm.email} onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })} disabled={busy || !regEnabled}
                    />
                  </div>
                </label>
                <div className="field-row">
                  <label className="field">
                    <span className="label">Hasło</span>
                    <div className="input-icon">
                      <Lock size={17} />
                      <input
                        className="input" type={showPass ? 'text' : 'password'} name="new-password" autoComplete="new-password" placeholder="Min. 8 znaków, litera + cyfra"
                        value={registerForm.password} onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })} disabled={busy || !regEnabled}
                      />
                    </div>
                  </label>
                  <label className="field">
                    <span className="label">Powtórz hasło</span>
                    <div className="input-icon">
                      <Lock size={17} />
                      <input
                        className="input" type={showPass ? 'text' : 'password'} name="confirm-password" autoComplete="new-password" placeholder="Powtórz hasło"
                        value={registerForm.confirm} onChange={(e) => setRegisterForm({ ...registerForm, confirm: e.target.value })} disabled={busy || !regEnabled}
                      />
                    </div>
                  </label>
                </div>
                <p className="hint"><KeyRound size={13} /> Hasła są bezpiecznie hashowane (bcrypt). Nie przechowujemy ich w postaci jawnej.</p>
                <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || !regEnabled}>
                  {busy ? <span className="spinner spinner-sm" /> : <Sparkles size={18} />}
                  {busy ? 'Tworzenie konta…' : 'Zarejestruj się'}
                </button>
                <p className="auth-switch">
                  Masz już konto?{' '}
                  <button type="button" className="link-btn" onClick={() => switchTab('login')}>Zaloguj się</button>
                </p>
              </form>
            )}
          </div>

          <p className="login-foot">{app.footerText || 'CytrusCode Plugin AI © 2026'} · Bezpieczna sesja · Prywatne pliki projektów</p>
        </section>
      </div>
    </div>
  );
}
