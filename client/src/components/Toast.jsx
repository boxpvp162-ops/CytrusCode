import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

const ToastContext = createContext({ push: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(1);

  const remove = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback((message, type = 'success') => {
    const id = idRef.current++;
    setToasts((list) => [...list.slice(-3), { id, message: String(message || ''), type }]);
    window.setTimeout(() => remove(id), type === 'error' ? 7000 : 4500);
    return id;
  }, [remove]);

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.type === 'error' ? AlertCircle : t.type === 'info' ? Info : CheckCircle2;
          return (
            <div key={t.id} className={`toast toast-${t.type}`} role="status">
              <Icon size={19} />
              <span>{t.message}</span>
              <button type="button" className="toast-close" onClick={() => remove(t.id)} aria-label="Zamknij powiadomienie">
                <X size={16} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
