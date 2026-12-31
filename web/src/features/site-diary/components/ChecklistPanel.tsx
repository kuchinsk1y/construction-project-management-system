import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Check, Copy, ListChecks, Pencil, Plus, Star, Trash2 } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { cn } from '@/lib/utils'
import {
  addQuestion,
  answerChecklistItem,
  diaryKey,
  errorText,
  fetchImportSources,
  groupBySection,
  importQuestions,
  plDate,
  removeQuestion,
  renameSection,
  reorderQuestions,
  rewordQuestion,
  saveAsStandard,
  todayPl,
  type ChecklistItem,
  type SiteDiary,
} from '@/features/site-diary/api'
import { EmptyState, ErrorNote, GhostButton, PrimaryButton, ProgressBar, YesNo, cardClass, inputClass } from '@/features/site-diary/components/diary-ui'

type Props = { projectId: string; diary: SiteDiary }

/** Check list of one project. The director edits the questions, the project manager answers them; other projects are not affected. */
export function ChecklistPanel({ projectId, diary }: Props) {
  const queryClient = useQueryClient()
  const { canWrite, canEditChecklist } = diary.access
  const items = diary.checklist.items
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const refresh = () => {
    setError(null)
    return queryClient.invalidateQueries({ queryKey: diaryKey(projectId) })
  }
  const onError = (e: unknown) => setError(errorText(e))

  const answerMut = useMutation({
    mutationFn: (v: { id: string; answer?: boolean | null; doneDate?: string | null }) =>
      answerChecklistItem(projectId, v.id, { answer: v.answer, doneDate: v.doneDate }),
    onSuccess: refresh,
    onError,
  })
  const standardMut = useMutation({
    mutationFn: () => saveAsStandard(projectId),
    onSuccess: (r) => {
      setNotice(`Zapisano. Nowe projekty mogą zacząć od tej listy (${r.standard} pytań).`)
      queryClient.invalidateQueries({ queryKey: ['site-diary', 'sources'] })
    },
    onError,
  })

  const groups = useMemo(() => groupBySection(items), [items])
  const { done, total } = diary.checklist
  const percent = total ? Math.round((done / total) * 100) : 0

  const setAnswer = (item: ChecklistItem, answer: boolean | null) => {
    // TAK without a date → today; no answer → no date
    const doneDate = answer === null ? null : answer && !item.doneDate ? todayPl() : item.doneDate
    answerMut.mutate({ id: item.id, answer, doneDate })
  }

  // A project without a list: start from the standard, another project, or from scratch
  if (items.length === 0 && !editing) {
    return (
      <div className="space-y-3">
        <ErrorNote message={error} />
        <div className={cn(cardClass, 'flex flex-col items-center gap-3 px-4 py-8 text-center')}>
          <ListChecks size={28} className="text-[var(--sidebar-primary)]" />
          <div>
            <p className="text-sm font-bold text-[var(--foreground)]">Ten projekt nie ma jeszcze check listy</p>
            <p className="mt-1 text-[11px] text-[var(--muted-foreground)]">
              {canEditChecklist ? 'Zacznij od gotowej listy i dopasuj ją do tego projektu.' : 'Listę zakłada dyrektor operacyjny.'}
            </p>
          </div>
          {canEditChecklist && (
            <div className="flex w-full max-w-xl flex-col gap-2">
              <ImportQuestions projectId={projectId} onDone={refresh} onError={onError} big />
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-[11px] font-semibold text-[var(--muted-foreground)] underline-offset-2 hover:text-[var(--foreground)] hover:underline"
              >
                albo zacznij od pustej listy
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className={cn(cardClass, 'flex flex-wrap items-center gap-3 p-3')}>
        <ListChecks size={16} className="text-[var(--sidebar-primary)]" />
        <div className="min-w-[180px] flex-1 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
            <span>Wykonano</span>
            <span className={percent === 100 ? 'text-emerald-500' : 'text-[var(--foreground)]'}>
              {done} / {total}
            </span>
          </div>
          <ProgressBar percent={percent} />
        </div>
        {canEditChecklist && (
          <button
            type="button"
            onClick={() => {
              setEditing((v) => !v)
              setNotice(null)
            }}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-bold transition',
              editing
                ? 'border-[var(--sidebar-primary)] bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            )}
          >
            {editing ? <Check size={13} /> : <Pencil size={13} />}
            {editing ? 'Gotowe' : 'Edytuj listę'}
          </button>
        )}
      </div>

      {editing && (
        <div className={cn(cardClass, 'flex flex-wrap items-center gap-2 p-3')}>
          <div className="min-w-[260px] flex-1">
            <ImportQuestions
              projectId={projectId}
              onDone={(added) => {
                setNotice(added ? `Dodano ${added} pytań.` : 'Wszystkie te pytania już są na liście.')
                refresh()
              }}
              onError={onError}
            />
          </div>
          {items.length > 0 && (
            <GhostButton
              title="Nowe projekty będą mogły zacząć od tej listy"
              disabled={standardMut.isPending}
              onClick={() => {
                if (window.confirm('Ustawić tę listę jako standardową dla nowych projektów? Trwające projekty się nie zmienią.')) {
                  standardMut.mutate()
                }
              }}
            >
              <Star size={13} /> Ustaw jako standard
            </GhostButton>
          )}
        </div>
      )}

      <ErrorNote message={error} />
      {notice && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-[11px] font-semibold text-emerald-600">{notice}</p>}

      {editing ? (
        <ChecklistEditor projectId={projectId} items={items} onChanged={refresh} onError={onError} />
      ) : (
        <div className={cn(cardClass, 'overflow-hidden')}>
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-[var(--border)] bg-[var(--background)]/95 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
              <tr>
                <th className="w-12 px-3 py-2">Lp.</th>
                <th className="px-3 py-2">Punkt kontrolny</th>
                <th className="w-28 px-3 py-2 text-center">Czy wykonano?</th>
                <th className="w-40 px-3 py-2">Data wykonania</th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.section} className="divide-y divide-[var(--border)]">
                <tr className="bg-[var(--muted)]/20">
                  <td colSpan={4} className="px-3 py-1.5 text-[11px] font-extrabold text-[var(--foreground)]">
                    {group.number}. {group.section}
                  </td>
                </tr>
                {group.items.map((item) => (
                  <tr key={item.id} className="align-middle">
                    <td className="px-3 py-2 tabular-nums text-[var(--muted-foreground)]">{item.number}</td>
                    <td className="px-3 py-2 font-medium text-[var(--foreground)]">
                      {item.text}
                      {item.answeredBy && item.answer !== null && (
                        <p className="mt-0.5 text-[10px] text-[var(--muted-foreground)]">{item.answeredBy}</p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <YesNo value={item.answer} onChange={(v) => setAnswer(item, v)} disabled={!canWrite || answerMut.isPending} />
                    </td>
                    <td className="px-3 py-2">
                      {canWrite ? (
                        <DatePicker
                          size="sm"
                          placeholder="dd.mm.rrrr"
                          value={item.doneDate ?? ''}
                          onChange={(v) => answerMut.mutate({ id: item.id, doneDate: v || null })}
                          ariaLabel="Data wykonania"
                        />
                      ) : (
                        <span className="tabular-nums">{plDate(item.doneDate)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </div>
  )
}

/** «Add questions from…»: the standard list or another project's list (answers are not copied) */
function ImportQuestions({
  projectId,
  onDone,
  onError,
  big,
}: {
  projectId: string
  onDone: (added: number) => void
  onError: (e: unknown) => void
  big?: boolean
}) {
  const { data } = useQuery({ queryKey: ['site-diary', 'sources', projectId], queryFn: () => fetchImportSources(projectId) })
  const [source, setSource] = useState('standard')
  const options = [
    ...((data?.standard ?? 0) > 0 ? [{ value: 'standard', label: `Standardowa lista (${data?.standard} pytań)` }] : []),
    ...(data?.projects ?? []).map((p) => ({ value: p.id, label: `Z projektu: ${p.name} (${p.questions})` })),
  ]
  const value = options.some((o) => o.value === source) ? source : (options[0]?.value ?? '')
  const mut = useMutation({
    mutationFn: () => importQuestions(projectId, value === 'standard' ? undefined : value),
    onSuccess: (r) => onDone(r.added),
    onError,
  })

  if (data && options.length === 0) {
    return <p className="text-[11px] text-[var(--muted-foreground)]">Nie ma jeszcze list do skopiowania — dodaj pytania ręcznie.</p>
  }
  return (
    <div className={cn('flex gap-2', big ? 'flex-col sm:flex-row' : 'items-center')}>
      {!big && (
        <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[var(--muted-foreground)]">
          <Copy size={13} /> Dodaj pytania:
        </span>
      )}
      <select
        className={cn(inputClass, big && 'h-9 text-sm')}
        value={value}
        onChange={(e) => setSource(e.target.value)}
        aria-label="Skąd skopiować pytania"
        disabled={!data}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <PrimaryButton onClick={() => mut.mutate()} busy={mut.isPending} disabled={!value} className={big ? 'h-9 px-4 text-xs' : undefined}>
        {big ? 'Wstaw pytania' : 'Dodaj'}
      </PrimaryButton>
    </div>
  )
}

/** Editing the list: reword in place, move, delete, add questions and groups */
function ChecklistEditor({
  projectId,
  items,
  onChanged,
  onError,
}: {
  projectId: string
  items: ChecklistItem[]
  onChanged: () => void
  onError: (e: unknown) => void
}) {
  const groups = useMemo(() => groupBySection(items), [items])
  const mutOpts = { onSuccess: onChanged, onError }
  const rewordMut = useMutation({ mutationFn: (v: { id: string; text: string }) => rewordQuestion(projectId, v.id, v.text), ...mutOpts })
  const removeMut = useMutation({ mutationFn: (id: string) => removeQuestion(projectId, id), ...mutOpts })
  const orderMut = useMutation({ mutationFn: (ids: string[]) => reorderQuestions(projectId, ids), ...mutOpts })
  const sectionMut = useMutation({ mutationFn: (v: { from: string; to: string }) => renameSection(projectId, v.from, v.to), ...mutOpts })
  const addMut = useMutation({ mutationFn: (v: { section: string; text: string }) => addQuestion(projectId, v), ...mutOpts })

  /** Swap a question with its neighbour in the same group */
  const moveQuestion = (item: ChecklistItem, dir: -1 | 1) => {
    const ids = groups.flatMap((g) => g.items.map((i) => i.id))
    const group = groups.find((g) => g.section === item.section)
    const at = group?.items.findIndex((i) => i.id === item.id) ?? -1
    const other = group?.items[at + dir]
    if (!other) return
    const a = ids.indexOf(item.id)
    const b = ids.indexOf(other.id)
    ;[ids[a], ids[b]] = [ids[b], ids[a]]
    orderMut.mutate(ids)
  }
  /** Swap a whole group with its neighbour */
  const moveGroup = (index: number, dir: -1 | 1) => {
    const order = groups.map((g) => g.items.map((i) => i.id))
    const target = index + dir
    if (target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    orderMut.mutate(order.flat())
  }
  const busy = orderMut.isPending

  return (
    <div className="space-y-3">
      <div className={cn(cardClass, 'overflow-hidden')}>
        {groups.length === 0 && <EmptyState>Lista jest pusta. Dodaj pierwszą grupę i pytanie poniżej.</EmptyState>}
        {groups.map((group, gi) => (
          <div key={group.section} className="border-b border-[var(--border)] last:border-b-0">
            <div className="flex items-center gap-2 bg-[var(--muted)]/20 px-3 py-1.5">
              <span className="w-8 text-[11px] font-extrabold tabular-nums">{group.number}.</span>
              <InlineText
                value={group.section}
                maxLength={200}
                bold
                ariaLabel="Nazwa grupy"
                onSave={(to) => sectionMut.mutate({ from: group.section, to })}
              />
              <GhostButton title="Grupa w górę" disabled={gi === 0 || busy} onClick={() => moveGroup(gi, -1)}>
                <ArrowUp size={13} />
              </GhostButton>
              <GhostButton title="Grupa w dół" disabled={gi === groups.length - 1 || busy} onClick={() => moveGroup(gi, 1)}>
                <ArrowDown size={13} />
              </GhostButton>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {group.items.map((item, ii) => (
                <li key={item.id} className="flex items-center gap-2 px-3 py-1.5">
                  <span className="w-8 text-xs tabular-nums text-[var(--muted-foreground)]">{item.number}</span>
                  <InlineText value={item.text} maxLength={500} ariaLabel="Treść pytania" onSave={(text) => rewordMut.mutate({ id: item.id, text })} />
                  {item.answer !== null && (
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold',
                        item.answer ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-500',
                      )}
                    >
                      {item.answer ? 'TAK' : 'NIE'}
                    </span>
                  )}
                  <GhostButton title="W górę" disabled={ii === 0 || busy} onClick={() => moveQuestion(item, -1)}>
                    <ArrowUp size={13} />
                  </GhostButton>
                  <GhostButton title="W dół" disabled={ii === group.items.length - 1 || busy} onClick={() => moveQuestion(item, 1)}>
                    <ArrowDown size={13} />
                  </GhostButton>
                  <GhostButton
                    tone="danger"
                    title="Usuń pytanie"
                    disabled={removeMut.isPending}
                    onClick={() => {
                      const warn = item.answer !== null ? ' Ma już odpowiedź — zniknie razem z nią.' : ''
                      if (window.confirm(`Usunąć pytanie „${item.text}”?${warn}`)) removeMut.mutate(item.id)
                    }}
                  >
                    <Trash2 size={13} />
                  </GhostButton>
                </li>
              ))}
              <li className="px-3 py-1.5 pl-[52px]">
                <AddLine
                  placeholder="+ Dodaj pytanie do tej grupy"
                  busy={addMut.isPending}
                  onAdd={(text) => addMut.mutateAsync({ section: group.section, text })}
                />
              </li>
            </ul>
          </div>
        ))}
      </div>
      <NewGroupForm busy={addMut.isPending} onAdd={(section, text) => addMut.mutateAsync({ section, text })} />
    </div>
  )
}

/** Text edited in place; saved on Enter or when leaving the field, Esc cancels */
function InlineText({
  value,
  onSave,
  maxLength,
  bold,
  ariaLabel,
}: {
  value: string
  onSave: (value: string) => void
  maxLength: number
  bold?: boolean
  ariaLabel: string
}) {
  const [draft, setDraft] = useState(value)
  const [prev, setPrev] = useState(value)
  // A new value from the server replaces the draft
  if (prev !== value) {
    setPrev(value)
    setDraft(value)
  }
  const commit = () => {
    const next = draft.trim()
    if (!next) setDraft(value)
    else if (next !== value) onSave(next)
  }
  return (
    <input
      value={draft}
      maxLength={maxLength}
      aria-label={ariaLabel}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          const input = e.currentTarget
          setTimeout(() => input.blur())
        }
      }}
      className={cn(
        'h-7 min-w-0 flex-1 rounded-md border border-transparent bg-transparent px-1.5 text-xs outline-none transition hover:border-[var(--border)] focus:border-[var(--sidebar-primary)] focus:bg-[var(--background)]',
        bold ? 'font-extrabold' : 'font-medium',
      )}
    />
  )
}

/** One-line input that adds on Enter and stays open for the next question */
function AddLine({ placeholder, onAdd, busy }: { placeholder: string; onAdd: (text: string) => Promise<unknown>; busy: boolean }) {
  const [text, setText] = useState('')
  const submit = async () => {
    const t = text.trim()
    if (!t || busy) return
    try {
      await onAdd(t)
      setText('')
    } catch {
      // the error is shown above the list
    }
  }
  return (
    <div className="flex items-center gap-2">
      <input
        value={text}
        maxLength={500}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        className="h-7 min-w-0 flex-1 rounded-md border border-dashed border-[var(--border)] bg-transparent px-1.5 text-xs outline-none transition placeholder:text-[var(--muted-foreground)] focus:border-solid focus:border-[var(--sidebar-primary)] focus:bg-[var(--background)]"
      />
      {text.trim() && (
        <PrimaryButton onClick={submit} busy={busy} className="h-7 px-2">
          <Plus size={13} />
        </PrimaryButton>
      )}
    </div>
  )
}

function NewGroupForm({ onAdd, busy }: { onAdd: (section: string, text: string) => Promise<unknown>; busy: boolean }) {
  const [section, setSection] = useState('')
  const [text, setText] = useState('')
  const valid = !!section.trim() && !!text.trim()
  const submit = async () => {
    if (!valid || busy) return
    try {
      await onAdd(section.trim(), text.trim())
      setSection('')
      setText('')
    } catch {
      // the error is shown above the list
    }
  }
  return (
    <form
      className={cn(cardClass, 'grid gap-2 p-3 md:grid-cols-[220px_minmax(0,1fr)_auto]')}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <input className={inputClass} placeholder="Nowa grupa, np. W trakcie robót" value={section} onChange={(e) => setSection(e.target.value)} maxLength={200} />
      <input className={inputClass} placeholder="Pierwsze pytanie w tej grupie" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      <PrimaryButton type="submit" busy={busy} disabled={!valid}>
        <Plus size={13} /> Dodaj grupę
      </PrimaryButton>
    </form>
  )
}
