import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';

export type ToastType = 'info' | 'success' | 'error' | 'warning';

interface Toast {
  id: number;
  message: string;
  type: ToastType;
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  showToast: (message: string, type?: ToastType) => void;
  /** Toast dengan satu tombol aksi (mis. "Batal ↩️"); hilang setelah durationMs. */
  showActionToast: (message: string, label: string, onClick: () => void, durationMs: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (toast: Omit<Toast, 'id'>, durationMs: number) => {
      const id = nextId.current++;
      setToasts((list) => [...list, { ...toast, id }]);
      setTimeout(() => dismiss(id), durationMs);
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      showToast: (message, type = 'info') => push({ message, type }, 3500),
      showActionToast: (message, label, onClick, durationMs) =>
        push({ message, type: 'warning', action: { label, onClick } }, durationMs)
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span>{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="toast-undo-btn"
                onClick={() => {
                  dismiss(t.id);
                  t.action!.onClick();
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast harus di dalam <ToastProvider>');
  return api;
}
