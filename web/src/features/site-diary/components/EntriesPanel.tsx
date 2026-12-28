import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Pencil, RotateCcw, Trash2, X } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { cn } from '@/lib/utils'
import {
  errorText,
  addEntry,
  diaryKey,
  plDate,
  removeEntry,
  resolveEntry,
  todayPl,
  updateEntry,
  type DiaryEntry,
  type EntryPayload,
  type SiteDiary,
} from '@/features/site-diary/api'
import { EmptyState, ErrorNote, GhostButton, PrimaryButton, cardClass, inputClass } from '@/features/site-diary/components/diary-ui'

type Props = { projectId: string; diary: SiteDiary }
type Filter = 'all' | 'open'

/** «Roboty budowlane»: what happened on site, day by day; a problem stays open until it is solved */
export function EntriesPanel({ projectId, diary }: Props) {
  const queryClient = useQueryClient()
  const { canWrite } = diary.access
  const [filter, setFilter] = useState<Filter>('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = () => {
    setError(null)
    return queryClient.invalidateQueries({ queryKey: diaryKey(projectId) })
  }
  const onError = (e: unknown) => setError(errorText(e))

  const addMut = useMutation({ mutationFn: (p: EntryPayload) => addEntry(projectId, p), onSuccess: refresh, onError })
  const updateMut = useMutation({
    mutationFn: (v: { id: string; payload: EntryPayload }) => updateEntry(projectId, v.id, v.payload),
    onSuccess: () => {
      setEditingId(null)
      return refresh()
    },
    onError,
  })
  const resolveMut = useMutation({
    mutationFn: (v: { id: string; resolved: boolean }) => resolveEntry(projectId, v.id, v.resolved),
    onSuccess: refresh,
    onError,
  })
  const removeMut = useMutation({ mutationFn: (id: string) => removeEntry(projectId, id), onSuccess: refresh, onError })

  const openProblems = diary.entries.filter((e) => e.isProblem && !e.resolvedAt).length
  const shown = filter === 'open' ? diary.entries.filter((e) => e.isProblem && !e.resolvedAt) : diary.entries
  // Newest day first; inside a day as written
  const days = useMemo(() => {
    const map = new Map<string, DiaryEntry[]>()
    for (const e of shown) map.set(e.date, [...(map.get(e.date) ?? []), e])
    return [...map.entries()]
  }, [shown])

  return (
    <div className="space-y-3">
      {canWrite && <EntryForm key={`new-${diary.entries.length}`} busy={addMut.isPending} onSave={(p) => addMut.mutate(p)} />}
      <ErrorNote message={error} />

      <div className="flex items-center gap-1.5">
        {(
          [
            ['all', `Wszystkie (${diary.entries.length})`],
            ['open', `Otwarte problemy (${openProblems})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              'h-7 rounded-full border px-3 text-[11px] font-bold transition',
              filter === key
                ? key === 'open'
                  ? 'border-rose-500 bg-rose-500/10 text-rose-500'
                  : 'border-[var(--sidebar-primary)] bg-[var(--sidebar-primary)]/10 text-[var(--sidebar-primary)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={cn(cardClass, 'divide-y divide-[var(--border)]')}>
        {days.length === 0 ? (
          <EmptyState>{filter === 'open' ? 'Brak otwartych problemów.' : 'Brak wpisów w dzienniku.'}</EmptyState>
        ) : (
          days.map(([date, entries]) => (
            <div key={date} className="grid gap-2 p-3 md:grid-cols-[90px_minmax(0,1fr)]">
              <p className="text-xs font-extrabold tabular-nums text-[var(--foreground)]">{plDate(date)}</p>
              <div className="space-y-2">
                {entries.map((e) =>
                  editingId === e.id ? (
                    <EntryForm
                      key={e.id}
                      initial={e}
                      busy={updateMut.isPending}
                      onCancel={() => setEditingId(null)}
                      onSave={(payload) => updateMut.mutate({ id: e.id, payload })}
                    />
                  ) : (
                    <div
                      key={e.id}
                      className={cn(
                        'rounded-lg border p-2.5',
                        e.isProblem && !e.resolvedAt
                          ? 'border-rose-500/40 bg-rose-500/5'
                          : e.isProblem
                            ? 'border-emerald-500/30 bg-emerald-500/5'
                            : 'border-transparent',
                      )}
                    >
                      <div className="flex items-start gap-2">
                        {e.isProblem &&
                          (e.resolvedAt ? (
                            <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                          ) : (
                            <AlertTriangle size={14} className="mt-0.5 shrink-0 text-rose-500" />
                          ))}
                        <p className="flex-1 whitespace-pre-wrap text-xs text-[var(--foreground)]">{e.text}</p>
                        {e.canEdit && (
                          <div className="flex shrink-0">
                            <GhostButton title="Edytuj" onClick={() => setEditingId(e.id)}>
                              <Pencil size={12} />
                            </GhostButton>
                            <GhostButton
                              tone="danger"
                              title="Usuń"
                              disabled={removeMut.isPending}
                              onClick={() => {
                                if (window.confirm('Usunąć ten wpis?')) removeMut.mutate(e.id)
                              }}
                            >
                              <Trash2 size={12} />
                            </GhostButton>
                          </div>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[var(--muted-foreground)]">
                        <span>{e.authorName}</span>
                        {e.isProblem && e.resolvedAt && (
                          <span className="font-semibold text-emerald-600">
                            Rozwiązano {new Date(e.resolvedAt).toLocaleDateString('pl-PL')}
                            {e.resolvedBy ? ` · ${e.resolvedBy}` : ''}
                          </span>
                        )}
                        {e.isProblem && canWrite && (
                          <button
                            type="button"
                            disabled={resolveMut.isPending}
                            onClick={() => resolveMut.mutate({ id: e.id, resolved: !e.resolvedAt })}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold transition',
                              e.resolvedAt
                                ? 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/40'
                                : 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20',
                            )}
                          >
                            {e.resolvedAt ? (
                              <>
                                <RotateCcw size={11} /> Otwórz ponownie
                              </>
                            ) : (
                              <>
                                <CheckCircle2 size={11} /> Oznacz jako rozwiązany
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  ),
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function EntryForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial?: DiaryEntry
  busy: boolean
  onSave: (payload: EntryPayload) => void
  onCancel?: () => void
}) {
  const [date, setDate] = useState(initial?.date ?? todayPl())
  const [text, setText] = useState(initial?.text ?? '')
  const [isProblem, setIsProblem] = useState(initial?.isProblem ?? false)
  const valid = !!date && !!text.trim()
  const save = () => {
    if (valid) onSave({ date, text: text.trim(), isProblem })
  }
  return (
    <form
      className={cn(cardClass, 'space-y-2 p-3', initial && 'shadow-none')}
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <textarea
        className={cn(inputClass, 'h-auto min-h-[64px] resize-y py-2 leading-relaxed')}
        placeholder="Co się dziś wydarzyło na budowie? Np. Rozpoczęto montaż ogrodzenia. Nie dojechały słupy."
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save()
        }}
        maxLength={5000}
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-36">
          <DatePicker size="sm" placeholder="dd.mm.rrrr" value={date} onChange={setDate} max={todayPl()} ariaLabel="Data wpisu" />
        </div>
        <label
          className={cn(
            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-bold transition select-none',
            isProblem ? 'border-rose-500 bg-rose-500/10 text-rose-500' : 'border-[var(--border)] text-[var(--muted-foreground)]',
          )}
        >
          <input type="checkbox" className="sr-only" checked={isProblem} onChange={(e) => setIsProblem(e.target.checked)} />
          <AlertTriangle size={13} /> To jest problem
        </label>
        <div className="ml-auto flex gap-1">
          {onCancel && (
            <GhostButton title="Anuluj" onClick={onCancel}>
              <X size={13} /> Anuluj
            </GhostButton>
          )}
          <PrimaryButton type="submit" busy={busy} disabled={!valid}>
            {initial ? 'Zapisz' : 'Dodaj wpis'}
          </PrimaryButton>
        </div>
      </div>
    </form>
  )
}
