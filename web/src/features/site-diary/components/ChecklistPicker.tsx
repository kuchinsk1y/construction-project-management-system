import { useState } from 'react'
import { ListChecks, Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { STANDARD_LIST, groupBySection, type ChecklistChoice } from '@/features/site-diary/api'

type Props = {
  choices: ChecklistChoice[]
  loading: boolean
  error: boolean
  /** Ids of the picked lists */
  value: string[]
  onChange: (value: string[]) => void
}

/** New project form (director and admin): which ready check lists the project starts with */
export function ChecklistPicker({ choices, loading, error, value, onChange }: Props) {
  const [previewId, setPreviewId] = useState<string | null>(null)
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])

  return (
    <div>
      <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
        <ListChecks size={13} className="text-[var(--sidebar-primary)]" />
        <span>Check lista</span>
      </p>

      {loading && (
        <p className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <Loader2 size={14} className="animate-spin" /> Ładowanie…
        </p>
      )}
      {error && <p className="text-xs text-rose-500">Nie udało się pobrać list. Check listę dodasz później w zakładce „Dziennik”.</p>}
      {!loading && !error && choices.length === 0 && (
        <p className="text-xs text-[var(--muted-foreground)]">Nie ma jeszcze gotowych list. Pytania dodasz w zakładce „Dziennik” projektu.</p>
      )}

      {choices.length > 0 && (
        <>
          <ul className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] custom-scrollbar">
            {choices.map((choice) => {
              const open = previewId === choice.id
              return (
                <li key={choice.id}>
                  <div className="flex items-center gap-3 px-3 py-2">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={value.includes(choice.id)}
                        onChange={() => toggle(choice.id)}
                        className="size-4 shrink-0 cursor-pointer accent-[var(--sidebar-primary)]"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-[var(--foreground)]">{choice.name}</span>
                        <span className="block text-[11px] text-[var(--muted-foreground)]">
                          {choice.id === STANDARD_LIST ? '' : 'z innego projektu · '}liczba pytań: {choice.questions.length}
                        </span>
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setPreviewId(open ? null : choice.id)}
                      className={cn(
                        'shrink-0 text-[11px] font-semibold transition hover:text-[var(--foreground)]',
                        open ? 'text-[var(--foreground)]' : 'text-[var(--sidebar-primary)]',
                      )}
                    >
                      {open ? 'Ukryj' : 'Podgląd'}
                    </button>
                  </div>
                  {open && (
                    <div className="space-y-2 bg-[var(--muted)]/15 px-3 py-2.5 pl-[38px] text-xs">
                      {groupBySection(choice.questions).map((group) => (
                        <div key={group.section}>
                          <p className="font-bold text-[var(--foreground)]">
                            {group.number}. {group.section}
                          </p>
                          <ul className="mt-0.5 space-y-0.5 text-[var(--muted-foreground)]">
                            {group.items.map((q) => (
                              <li key={q.number}>
                                {q.number} {q.text}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
          <p className="mt-1.5 text-[11px] text-[var(--muted-foreground)]">
            {value.length === 0
              ? 'Projekt powstanie bez check listy.'
              : 'Pytania zostaną skopiowane do projektu, bez powtórzeń. Zmienisz je później w zakładce „Dziennik”.'}
          </p>
        </>
      )}
    </div>
  )
}
