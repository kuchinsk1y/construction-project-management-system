import type { ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Small building blocks shared by the diary tab and the «Budowy» page */

export const inputClass =
  'h-8 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs outline-none transition focus:border-[var(--sidebar-primary)] disabled:opacity-60'

export const cardClass = 'rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-xs'

export function PrimaryButton({
  children,
  onClick,
  disabled,
  busy,
  type = 'button',
  className,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  busy?: boolean
  type?: 'button' | 'submit'
  className?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || busy}
      className={cn(
        'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[var(--sidebar-primary)] px-3 text-[11px] font-bold text-[var(--sidebar-primary-foreground)] shadow-sm transition hover:bg-[var(--sidebar-primary)]/90 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {busy && <Loader2 size={13} className="animate-spin" />}
      {children}
    </button>
  )
}

export function GhostButton({
  children,
  onClick,
  disabled,
  title,
  tone = 'default',
  className,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  title?: string
  tone?: 'default' | 'danger'
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      className={cn(
        'inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-md px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40',
        tone === 'danger'
          ? 'text-rose-500 hover:bg-rose-500/10'
          : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/40 hover:text-[var(--foreground)]',
        className,
      )}
    >
      {children}
    </button>
  )
}

/** TAK / NIE; pressing the chosen one again clears the answer */
export function YesNo({
  value,
  onChange,
  disabled,
}: {
  value: boolean | null
  onChange: (value: boolean | null) => void
  disabled?: boolean
}) {
  const option = (v: boolean, label: string) => {
    const active = value === v
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(active ? null : v)}
        aria-pressed={active}
        className={cn(
          'h-7 min-w-11 px-2 text-[11px] font-bold transition disabled:cursor-not-allowed',
          active
            ? v
              ? 'bg-emerald-500 text-white'
              : 'bg-rose-500 text-white'
            : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/40 disabled:hover:bg-transparent',
        )}
      >
        {label}
      </button>
    )
  }
  return (
    <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[var(--border)] divide-x divide-[var(--border)]">
      {option(true, 'TAK')}
      {option(false, 'NIE')}
    </div>
  )
}

export function ProgressBar({ percent, className }: { percent: number; className?: string }) {
  const p = Math.max(0, Math.min(100, percent))
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full border border-[var(--border)] bg-[var(--muted)]/30', className)}>
      <div
        className={cn(
          'h-full rounded-full transition-all duration-500',
          p >= 100 ? 'bg-emerald-500' : p > 0 ? 'bg-[var(--sidebar-primary)]' : 'bg-transparent',
        )}
        style={{ width: `${p}%` }}
      />
    </div>
  )
}

export function ErrorNote({ message }: { message: string | null | undefined }) {
  if (!message) return null
  return <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-500">{message}</p>
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="px-3 py-8 text-center text-[11px] italic text-[var(--muted-foreground)]">{children}</p>
}
