import { Zap } from 'lucide-react';

export function Logo({ size = 40 }: { size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-xl bg-accent-soft text-white"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Zap size={size * 0.48} strokeWidth={2.2} fill="currentColor" />
    </span>
  );
}
