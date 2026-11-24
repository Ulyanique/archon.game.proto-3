import type { ReactNode, ButtonHTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export function Btn({ className, variant = 'default', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'amber' | 'danger' | 'ghost' }) {
  const v = {
    default: 'border-[#2a3630] bg-[#151a17] hover:bg-[#1d2420] hover:border-[#e3a23c] text-[#cdd6d0]',
    amber: 'border-[#e3a23c] bg-[#e3a23c]/10 hover:bg-[#e3a23c]/25 text-[#f0b858]',
    danger: 'border-[#d8452f] bg-[#d8452f]/10 hover:bg-[#d8452f]/25 text-[#f07a65]',
    ghost: 'border-transparent hover:bg-white/5 text-[#9fb0a6]',
  }[variant];
  return <button {...p} className={cn('border px-3 py-1.5 text-sm tracking-wide transition-colors disabled:opacity-35 disabled:hover:bg-[#151a17] disabled:hover:border-[#2a3630]', v, className)} />;
}

export function Bar({ value, max = 100, color = '#e3a23c', label, h = 8 }: { value: number; max?: number; color?: string; label?: string; h?: number }) {
  return (
    <div>
      {label && <div className="mb-0.5 flex justify-between text-[10px] uppercase tracking-widest text-[#7d8a82]"><span>{label}</span><span>{Math.round(value)}/{Math.round(max)}</span></div>}
      <div className="bg-black/60 border border-[#2a3630]" style={{ height: h }}>
        <div className="h-full transition-[width] duration-150" style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} />
      </div>
    </div>
  );
}

export function Panel({ title, children, className, right }: { title?: string; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <div className={cn('border border-[#2a3630] bg-[#101412]/95', className)}>
      {title && <div className="flex items-center justify-between border-b border-[#2a3630] bg-[#151a17] px-3 py-1.5 text-[11px] uppercase tracking-[0.2em] text-[#e3a23c]"><span>{title}</span>{right}</div>}
      <div className="p-3">{children}</div>
    </div>
  );
}

export const Tag = ({ children, color = '#e3a23c' }: { children: ReactNode; color?: string }) => (
  <span className="border px-1.5 py-[1px] text-[10px] uppercase tracking-wider" style={{ borderColor: color + '88', color }}>{children}</span>
);
