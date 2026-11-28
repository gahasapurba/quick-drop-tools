import clsx from 'clsx';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:bg-accent-hover',
  secondary: 'border border-line bg-surface text-muted hover:text-ink hover:border-line-strong',
  ghost: 'text-muted hover:bg-subtle hover:text-ink',
  danger: 'text-muted hover:bg-danger-tint hover:text-danger'
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  icon?: ReactNode;
  /** Sembunyikan teks di layar sempit (ikon tetap tampil, label tetap terbaca screen reader). */
  collapseLabel?: boolean;
}

export function Button({ variant = 'secondary', icon, collapseLabel, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={clsx(
        'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition-colors disabled:opacity-60',
        VARIANTS[variant],
        className
      )}
      {...rest}
    >
      {icon}
      {children && <span className={clsx(collapseLabel && 'max-sm:sr-only')}>{children}</span>}
    </button>
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: Variant;
  size?: 'sm' | 'md';
}

/** Tombol ikon: label wajib (aria-label + tooltip). */
export function IconButton({ label, variant = 'ghost', size = 'sm', className, children, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={clsx(
        'inline-grid shrink-0 place-items-center rounded-xl transition-colors disabled:opacity-60',
        size === 'sm' ? 'size-9' : 'size-10',
        VARIANTS[variant],
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
