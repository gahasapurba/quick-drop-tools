import clsx from 'clsx';
import { MoreHorizontal } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface MenuItem {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  tone?: 'danger';
}

/**
 * Tombol ⋯ dengan menu aksi (role=menu). Dirender di portal dengan posisi fixed agar tidak
 * terpotong kartu; panah atas/bawah berpindah item, Esc/klik di luar menutup, fokus kembali ke tombol.
 */
export function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; up: boolean }>({ top: 0, left: 0, up: false });
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  const place = useCallback(() => {
    if (!button.current) return;
    const r = button.current.getBoundingClientRect();
    const width = 200;
    const height = items.length * 44 + 12;
    const up = r.bottom + height + 8 > window.innerHeight && r.top - height - 8 > 0;
    setPos({ top: up ? r.top - height - 6 : r.bottom + 6, left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)), up });
  }, [items.length]);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const first = menu.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus();
    const close = (e: Event) => {
      if (menu.current?.contains(e.target as Node) || button.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    // Scroll kecil (mis. toolbar Safari muncul/hilang) tidak menutup menu; geseran nyata menutupnya.
    const startY = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - startY) > 24) setOpen(false);
      else place();
    };
    document.addEventListener('pointerdown', close);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('pointerdown', close);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', place);
    };
  }, [open, place]);

  function onKeyDown(e: React.KeyboardEvent) {
    const nodes = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      nodes[(i + 1) % nodes.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className="inline-grid size-9 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-subtle hover:text-ink"
      >
        <MoreHorizontal size={18} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={id}
            role="menu"
            aria-label={label}
            onKeyDown={onKeyDown}
            className="fixed z-40 w-[200px] rounded-2xl border border-line bg-surface p-1.5 text-ink shadow-xl"
            style={{ top: pos.top, left: pos.left }}
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  setOpen(false);
                  button.current?.focus();
                  item.onSelect();
                }}
                className={clsx(
                  'flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium focus:bg-subtle focus:outline-none',
                  item.tone === 'danger' ? 'text-danger hover:bg-danger-tint focus:bg-danger-tint' : 'hover:bg-subtle'
                )}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
