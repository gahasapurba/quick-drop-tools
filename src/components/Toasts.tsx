import { CircleAlert, CircleCheck, Info, Undo2 } from 'lucide-react';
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
  /** Toast dengan satu tombol aksi (mis. "Batal"); hilang setelah durationMs. */
  showActionToast: (message: string, label: string, onClick: () => void, durationMs: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
const MAX_VISIBLE = 4;

const ICON = {
  success: <CircleCheck size={18} className="text-ok" aria-hidden="true" />,
  error: <CircleAlert size={18} className="text-danger" aria-hidden="true" />,
  warning: <Undo2 size={18} aria-hidden="true" />,
  info: <Info size={18} aria-hidden="true" />
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (toast: Omit<Toast, 'id'>, durationMs: number) => {
      const id = nextId.current++;
      setToasts((list) => [...list, { ...toast, id }].slice(-MAX_VISIBLE));
      setTimeout(() => dismiss(id), durationMs);
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      showToast: (message, type = 'info') => push({ message, type }, type === 'error' ? 6000 : 3500),
      showActionToast: (message, label, onClick, durationMs) =>
        push({ message, type: 'warning', action: { label, onClick } }, durationMs)
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-2 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            data-testid="toast"
            className="toast pointer-events-auto flex max-w-[min(32rem,100%)] items-center gap-3 rounded-2xl bg-toast py-2.5 pr-2.5 pl-4 text-sm text-toast-ink shadow-lg [animation:toast-in_160ms_ease-out]"
          >
            {ICON[t.type]}
            <span className="min-w-0 flex-1 py-1 [overflow-wrap:anywhere]">{t.message}</span>
            {t.action && (
              <button
                type="button"
                className="rounded-xl bg-accent px-3 py-1.5 text-sm font-semibold text-accent-ink hover:bg-accent-hover"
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
