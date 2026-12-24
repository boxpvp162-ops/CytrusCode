import { useState } from 'react';
import {
  Settings, KeyRound, ShieldCheck, LogOut, Trash2, AlertTriangle, CheckCircle2,
  Lock, Loader2, Eye, EyeOff, Info, UserX
} from 'lucide-react';
import { api } from '../api.js';
import { useToast } from '../components/Toast.jsx';
import { ConfirmModal } from '../components/Modal.jsx';
import { ROLE_LABELS } from '../utils.js';

export default function Account({ user }) {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const changePassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (!form.currentPassword || !form.newPassword) { setError('Wypełnij wszystkie pola.'); return; }
    if (form.newPassword !== form.confirm) { setError('Nowe hasła nie są identyczne.'); return; }
    if (form.newPassword.length < 8 || !/[A-Za-z]/.test(form.newPassword) || !/[0-9]/.test(form.newPassword)) {
      setError('Nowe hasło musi mieć co najmniej 8 znaków, w tym literę i cyfrę.');
      return;
    }
    setSaving(true);
    try {
      const res = await api('/account/password', { method: 'POST', body: { currentPassword: form.currentPassword, newPassword: form.newPassword } });
      setSuccess(res.message);
      toast.push(res.message);
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const logoutOthers = async () => {
    setLoggingOut(true);
    try {
      const res = await api('/account/logout-others', { method: 'POST' });
      toast.push(res.message);
    } catch (err) {
      toast.push(err.message, 'error');
    } finally {
      setLoggingOut(false);
    }
  };

  const deleteAccount = async () => {
    setDeleteError('');
    if (!deletePassword) { setDeleteError('Podaj hasło, aby potwierdzić.'); return; }
    setDeleting(true);
    try {
      const res = await api('/account', { method: 'DELETE', body: { password: deletePassword } });
      toast.push(res.message || 'Konto zostało usunięte.');
      window.location.href = '/login';
    } catch (err) {
      setDeleteError(err.message);
      setDeleting(false);
    }
  };

  return (
    <div className="section-page">
      <div className="section-head">
        <div>
          <div className="eyebrow"><Settings size={14} /> Bezpieczeństwo</div>
          <h1>Ustawienia konta</h1>
          <p>Zarządzaj hasłem, sesjami i usunięciem konta.</p>
        </div>
      </div>

      <div className="account-grid">
        <section className="card card-pad">
          <div className="card-title-row">
            <div className="icon-badge icon-badge-purple"><KeyRound size={19} /></div>
            <div>
              <h2>Zmiana hasła</h2>
              <p>Po zmianie hasła wszystkie pozostałe sesje zostaną wylogowane.</p>
            </div>
          </div>
          <form onSubmit={changePassword} className="form-stack">
            {error && <div className="error-box" role="alert"><AlertTriangle size={16} /><span>{error}</span></div>}
            {success && <div className="success-box"><CheckCircle2 size={16} /><span>{success}</span></div>}
            <label className="field">
              <span className="label">Aktualne hasło</span>
              <div className="input-icon">
                <Lock size={17} />
                <input className="input" type={show ? 'text' : 'password'} autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} disabled={saving} />
              </div>
            </label>
            <div className="field-row">
              <label className="field">
                <span className="label">Nowe hasło</span>
                <div className="input-icon">
                  <KeyRound size={17} />
                  <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="Min. 8 znaków, litera + cyfra" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} disabled={saving} />
                </div>
              </label>
              <label className="field">
                <span className="label">Powtórz nowe hasło</span>
                <div className="input-icon">
                  <KeyRound size={17} />
                  <input className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} disabled={saving} />
                </div>
              </label>
            </div>
            <label className="checkbox-row">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              <span>{show ? <EyeOff size={15} /> : <Eye size={15} />} Pokaż hasła</span>
            </label>
            <div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? <span className="spinner spinner-sm" /> : <KeyRound size={16} />}
                {saving ? 'Zmienianie…' : 'Zmień hasło'}
              </button>
            </div>
          </form>
        </section>

        <div className="account-side">
          <section className="card card-pad">
            <div className="card-title-row">
              <div className="icon-badge"><ShieldCheck size={19} /></div>
              <div>
                <h2>Rola i sesje</h2>
                <p>Twoje konto ma rolę: <strong>{ROLE_LABELS[user.role] || user.role}</strong>.</p>
              </div>
            </div>
            <div className="info-list">
              <div><span>Login</span><strong>{user.username}</strong></div>
              <div><span>E-mail</span><strong>{user.email}</strong></div>
              <div><span>Rola</span><strong>{ROLE_LABELS[user.role] || user.role}</strong></div>
              <div><span>Ranga</span><strong>{user.rank || 'Brak'}</strong></div>
            </div>
            <button type="button" className="btn btn-secondary btn-block" onClick={logoutOthers} disabled={loggingOut}>
              {loggingOut ? <span className="spinner spinner-sm" /> : <LogOut size={16} />}
              {loggingOut ? 'Wylogowywanie…' : 'Wyloguj wszystkie inne sesje'}
            </button>
            <p className="hint"><Info size={13} /> Ta sesja pozostanie aktywna. Inne przeglądarki i urządzenia zostaną wylogowane.</p>
          </section>

          <section className="card card-pad danger-zone">
            <div className="card-title-row">
              <div className="icon-badge icon-badge-danger"><UserX size={19} /></div>
              <div>
                <h2>Usunięcie konta</h2>
                <p>Trwale usuwa konto, projekty, pliki źródłowe oraz pliki JAR i ZIP.</p>
              </div>
            </div>
            <button type="button" className="btn btn-danger btn-block" onClick={() => { setDeletePassword(''); setDeleteError(''); setDeleteOpen(true); }}>
              <Trash2 size={16} /> Usuń moje konto
            </button>
            <p className="hint">Tej operacji nie można cofnąć. Jeśli jesteś administratorem, najpierw upewnij się, że istnieje inne konto administratora.</p>
          </section>
        </div>
      </div>

      {deleteOpen && (
        <ConfirmModal
          title="Usunąć konto na zawsze?"
          danger
          busy={deleting}
          confirmLabel="Usuń konto i wszystkie dane"
          onClose={() => { if (!deleting) { setDeleteOpen(false); setDeleteError(''); } }}
          onConfirm={deleteAccount}
        >
          <p>Wszystkie Twoje projekty, historia, pliki <strong>.jar</strong> i <strong>.zip</strong> zostaną trwale usunięte. Nie będzie można ich odzyskać.</p>
          {deleteError && <div className="error-box" role="alert"><AlertTriangle size={16} /><span>{deleteError}</span></div>}
          <label className="field">
            <span className="label">Potwierdź hasłem</span>
            <div className="input-icon">
              <Lock size={17} />
              <input className="input" type="password" autoComplete="current-password" placeholder="Twoje aktualne hasło" value={deletePassword} onChange={(e) => setDeletePassword(e.target.value)} disabled={deleting} />
            </div>
          </label>
        </ConfirmModal>
      )}
    </div>
  );
}
