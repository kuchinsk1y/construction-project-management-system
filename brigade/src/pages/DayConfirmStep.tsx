import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeft, Building2, Loader2, Save } from 'lucide-react'
import { FloatBox, FloatInput } from '@/components/FloatField'
import { brigadeApi, type DayForm, type SubmitDay, type SubmitDayResult, type WorkTypeOption } from '@/lib/api'
import { isServiceValue, toNumber, type FormState } from '@/lib/dayForm'

const fmt = (n: number) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 2 }).format(n)

/** What the foreman types for one work of a project on that day */
export type ConfirmEntry = {
  hours: string
  /** Hours the cards gave last time: while «hours» equals it, the field follows the cards */
  cardHours: string
  quantity: string
  note: string
}
export type ConfirmState = Record<string, ConfirmEntry>

/** One work of a project that day: people and hours come from the cards */
type WorkLine = { key: string; workType: WorkTypeOption; people: number; hours: number }
type ProjectBlock = { project: DayForm['projects'][number]; works: WorkLine[] }

const keyOf = (projectId: string, workTypeId: string) => `${projectId}|${workTypeId}`

/** Works of the day grouped by project, from the worker cards and the foreman's card */
export function workLines(form: DayForm, state: FormState): ProjectBlock[] {
  const byProject = new Map<string, Map<string, { people: Set<string>; hours: number }>>()
  const add = (projectId: string, workType: string, person: string, hours: number) => {
    if (!projectId || !workType.startsWith('wt:') || isServiceValue(workType)) return
    const works = byProject.get(projectId) ?? new Map()
    const line = works.get(workType) ?? { people: new Set<string>(), hours: 0 }
    line.people.add(person)
    line.hours += hours
    works.set(workType, line)
    byProject.set(projectId, works)
  }
  for (const w of state.workers) for (const r of w.rows) add(r.projectId, r.workType, w.key, toNumber(r.hours))
  add(state.foreman.projectId, state.foreman.workType, 'foreman', toNumber(state.foreman.hours))

  const blocks: ProjectBlock[] = []
  for (const project of form.projects) {
    const works = byProject.get(project.id)
    if (!works) continue
    const lines: WorkLine[] = []
    for (const [value, line] of works) {
      const workType = project.workTypes.find((w) => `wt:${w.id}` === value)
      if (workType) lines.push({ key: keyOf(project.id, workType.id), workType, people: line.people.size, hours: line.hours })
    }
    lines.sort((a, b) => a.workType.name.localeCompare(b.workType.name, 'pl', { numeric: true }))
    if (lines.length) blocks.push({ project, works: lines })
  }
  return blocks
}

/** Starting values: hours from the cards (recounted each time the step opens), quantity and remarks as typed */
function initial(blocks: ProjectBlock[], saved: ConfirmState | null): ConfirmState {
  const out: ConfirmState = {}
  for (const b of blocks) {
    for (const w of b.works) {
      const old = saved?.[w.key]
      const cardHours = String(Math.round(w.hours * 2) / 2)
      // Typed by hand on this step → kept; otherwise it follows what the cards say now
      const edited = old !== undefined && old.cardHours !== undefined && old.hours !== old.cardHours
      out[w.key] = {
        hours: edited ? old.hours : cardHours,
        cardHours,
        quantity: old?.quantity ?? '',
        note: old?.note ?? '',
      }
    }
  }
  return out
}

const storageKey = (userId: string, date: string) => `brigade_day_confirm:${userId}:${date}`
function readSaved(userId: string, date: string): ConfirmState | null {
  try {
    const raw = localStorage.getItem(storageKey(userId, date))
    return raw ? (JSON.parse(raw) as ConfirmState) : null
  } catch {
    return null
  }
}

/** Id of the day's «Zapisz», kept until it is written: a retry after a lost answer is not written twice */
const submitKey = (userId: string, date: string) => `brigade_day_submit:${userId}:${date}`
function submissionId(userId: string, date: string): string {
  const saved = localStorage.getItem(submitKey(userId, date))
  if (saved) return saved
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
  localStorage.setItem(submitKey(userId, date), id)
  return id
}
/** The day is written: what this step kept in the browser is no longer needed */
export function clearConfirmStep(userId: string, date: string) {
  localStorage.removeItem(storageKey(userId, date))
  localStorage.removeItem(submitKey(userId, date))
}

type Problems = Set<string>

/**
 * Second step of «Dodaj wpis» (as in ST_BR): per project, the works done that day.
 * People and hours come from the cards; the foreman types the quantity done, checks the hours,
 * sees who is responsible (set in ERP, not chosen here) and adds remarks. «Zapisz» sends the whole day.
 */
export function DayConfirmStep({
  form,
  state,
  userId,
  onBack,
  onSaved,
}: {
  form: DayForm
  state: FormState
  userId: string
  onBack: () => void
  onSaved: (result: SubmitDayResult) => void
}) {
  const blocks = useMemo(() => workLines(form, state), [form, state])
  const [values, setValues] = useState<ConfirmState>(() => initial(blocks, readSaved(userId, form.date)))
  const [problems, setProblems] = useState<Problems | null>(null)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')

  // Saved at once (small data): «Wróć do kart» right after typing keeps it
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(userId, form.date), JSON.stringify(values))
    } catch {
      /* storage unavailable: the step still works */
    }
  }, [values, userId, form.date])

  const set = (key: string, patch: Partial<ConfirmEntry>) => {
    setValues((v) => ({ ...v, [key]: { ...v[key], ...patch } }))
    setSendError('')
  }

  const totals = useMemo(() => {
    let works = 0
    let hours = 0
    for (const b of blocks) for (const w of b.works) {
      works += 1
      hours += toNumber(values[w.key]?.hours ?? '')
    }
    return { works, hours }
  }, [blocks, values])

  const submit = () => {
    const bad: Problems = new Set()
    for (const b of blocks) {
      for (const w of b.works) {
        const v = values[w.key]
        if (!v || v.quantity.trim() === '' || toNumber(v.quantity) < 0) bad.add(`${w.key}|quantity`)
        if (!v || toNumber(v.hours) <= 0) bad.add(`${w.key}|hours`)
      }
    }
    setProblems(bad)
    if (bad.size) {
      const first = [...bad][0].split('|').slice(0, 2).join('|')
      document.querySelector(`[data-work="${CSS.escape(first)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    void send()
  }

  /** The cards and the works of the day as the API takes them */
  const payload = (): SubmitDay => ({
    id: submissionId(userId, form.date),
    date: form.date,
    foreman: { ...state.foreman, hours: toNumber(state.foreman.hours) },
    workers: state.workers.map((w) => ({
      key: w.key,
      rating: w.rating,
      rows: w.rows.map((r) => ({ projectId: r.projectId, workType: r.workType, hours: toNumber(r.hours), surchargeIds: r.surchargeIds, note: r.note })),
    })),
    works: blocks.flatMap((b) =>
      b.works.map((w) => {
        const v = values[w.key]
        return { projectId: b.project.id, workTypeId: w.workType.id, hours: toNumber(v.hours), quantity: toNumber(v.quantity), note: v.note }
      }),
    ),
  })

  const send = async () => {
    if (sending) return
    setSending(true)
    setSendError('')
    try {
      const result = await brigadeApi.submitDay(payload())
      clearConfirmStep(userId, form.date)
      onSaved(result)
    } catch (err) {
      // Nothing is lost: the cards and this step stay in the browser, «Zapisz» can be pressed again
      setSendError((err as Error).message)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-3 pb-24 sm:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          disabled={sending}
          className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-medium transition hover:bg-[var(--muted)] sm:h-9"
        >
          <ArrowLeft className="size-4 text-[var(--muted-foreground)]" />
          Wróć do kart
        </button>
        <span className="rounded-full bg-[var(--muted)] px-2.5 py-1 text-xs font-semibold tabular-nums text-[var(--muted-foreground)]">
          {blocks.length} {blocks.length === 1 ? 'obiekt' : 'obiekty'} · {totals.works} rob. · {fmt(totals.hours)} h
        </span>
        <button
          type="button"
          onClick={submit}
          disabled={sending}
          className="ml-auto hidden h-9 items-center gap-2 rounded-lg bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] shadow-sm transition hover:bg-[color-mix(in_oklch,var(--primary)_88%,black)] disabled:opacity-70 sm:inline-flex"
        >
          {sending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {sending ? 'Zapisuję…' : 'Zapisz'}
        </button>
      </div>

      {problems && problems.size > 0 ? (
        <Note tone="destructive" icon={AlertTriangle}>
          <b>Uzupełnij {new Set([...problems].map((p) => p.split('|').slice(0, 2).join('|'))).size} rob.:</b> ilość wykonana i godziny większe niż 0.
        </Note>
      ) : null}
      {sendError ? (
        <Note tone="destructive" icon={AlertTriangle}>
          <b>Nie zapisano.</b> {sendError} Dane zostały w formularzu — spróbuj ponownie.
        </Note>
      ) : null}

      {blocks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--card)] px-4 py-10 text-center text-sm text-[var(--muted-foreground)]">
          W kartach nie ma robót na obiektach.
        </p>
      ) : null}

      {blocks.map(({ project, works }) => {
        const hours = works.reduce((s, w) => s + toNumber(values[w.key]?.hours ?? ''), 0)
        // Responsible comes from ERP (foreman of the work's department, else the project manager): shown, not chosen
        const responsibleOf = (id: number | null) => {
          if (id === null) return null
          const person = project.people.find((p) => p.id === id)
          // A department foreman needs no label (the department is next to the work); the project manager gets one
          if (person) return { name: person.name, role: person.departmentIds.length ? '' : person.role }
          return project.manager?.id === id ? { name: project.manager.name, role: 'Kierownik projektu' } : null
        }
        return (
          <section key={project.id} className="rise-in rounded-xl border border-[var(--border)] bg-[var(--card)]">
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-3 py-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--muted)] text-[var(--muted-foreground)]">
                <Building2 className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold sm:text-sm">{project.name}</p>
                <p className="truncate text-xs text-[var(--muted-foreground)]">
                  {[project.city, project.manager ? `Kierownik: ${project.manager.name}` : null].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <span className="text-xs font-semibold tabular-nums text-[var(--muted-foreground)]">
                {works.length} rob. · {fmt(hours)} h
              </span>
            </header>

            <div className="divide-y divide-[var(--border)]">
              {works.map((w) => {
                const v = values[w.key] ?? { hours: '', cardHours: '', quantity: '', note: '' }
                // Marked after «Zapisz» and cleared as soon as the field is right
                const stillWrong: Record<string, boolean> = {
                  quantity: v.quantity.trim() === '',
                  hours: toNumber(v.hours) <= 0,
                }
                const bad = (f: string) => !!problems?.has(`${w.key}|${f}`) && stillWrong[f]
                const unit = w.workType.unit ?? ''
                return (
                  <div
                    key={w.key}
                    data-work={w.key}
                    className="grid grid-cols-2 items-center gap-x-2 gap-y-2.5 px-3 py-2.5 sm:grid-cols-[130px_88px_minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.5fr)_130px_88px_minmax(0,1fr)_minmax(0,1fr)]"
                  >
                    <div className="col-span-2 min-w-0 sm:col-span-4 xl:col-span-1">
                      <WorkHead line={w} today={toNumber(v.quantity)} hasToday={v.quantity.trim() !== ''} />
                    </div>
                      <FloatInput
                        label="Wykonano"
                        invalid={bad('quantity')}
                        inputMode="decimal"
                        hint="np. 12"
                        suffix={unit || undefined}
                        value={v.quantity}
                        onChange={(e) => set(w.key, { quantity: e.target.value.replace(/[^\d.,]/g, '') })}
                      />
                      <FloatInput
                        label="Godziny"
                        invalid={bad('hours')}
                        inputMode="decimal"
                        hint={fmt(w.hours)}
                        suffix="h"
                        value={v.hours}
                        onChange={(e) => set(w.key, { hours: e.target.value.replace(/[^\d.,]/g, '') })}
                        onBlur={(e) => {
                          const raw = e.target.value.trim()
                          if (raw) set(w.key, { hours: String(Math.round(Math.max(toNumber(raw), 0) * 2) / 2) })
                        }}
                      />
                      <div className="col-span-2 sm:col-span-1">
                        <Responsible person={responsibleOf(w.workType.responsibleId)} />
                      </div>
                      <FloatInput
                        label="Uwagi"
                        wrapperClassName="col-span-2 sm:col-span-1"
                        hint="Uwagi do roboty"
                        value={v.note}
                        onChange={(e) => set(w.key, { note: e.target.value })}
                      />
                  </div>
                )
              })}
            </div>
          </section>
        )
      })}

      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[color-mix(in_oklch,var(--card)_92%,transparent)] px-3 pt-2.5 backdrop-blur-xl sm:hidden"
        style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-[var(--muted-foreground)]">Roboty</p>
            <p className="truncate text-sm font-semibold tabular-nums">
              {totals.works} rob. · {fmt(totals.hours)} h
            </p>
          </div>
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--primary)] px-6 text-base font-semibold text-[var(--primary-foreground)] transition active:translate-y-px disabled:opacity-70"
          >
            {sending ? <Loader2 className="size-5 animate-spin" /> : <Save className="size-5" />}
            {sending ? 'Zapisuję…' : 'Zapisz'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Name of the work with its people and hours from the cards, and a thin plan bar: done so far + today */
function WorkHead({ line, today, hasToday }: { line: WorkLine; today: number; hasToday: boolean }) {
  const { workType: w } = line
  const unit = w.unit ? ` ${w.unit}` : ''
  const plan = w.plannedQuantity
  const before = w.doneQuantity
  const after = before + (hasToday ? today : 0)
  const hasPlan = plan !== null && plan > 0
  const over = hasPlan && after > plan
  const pct = (n: number) => (hasPlan ? Math.min(100, (n / plan) * 100) : 0)
  return (
    <div className="min-w-0 space-y-1">
      <div className="flex min-w-0 items-center gap-2">
        <p className="line-clamp-2 min-w-0 text-[15px] font-semibold leading-snug sm:truncate sm:text-sm" title={w.name}>
          {w.name}
        </p>
        {w.department ? <span className="shrink-0 rounded bg-[var(--muted)] px-1.5 py-px text-[10px] font-medium">{w.department}</span> : null}
      </div>
      <div className="flex items-center gap-2" title={over ? 'Więcej niż plan — sprawdź ilość' : undefined}>
        <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted-foreground)]" title="Ludzie i godziny z kart">
          {line.people} os. · {fmt(line.hours)} h
        </span>
        {hasPlan ? (
          <div className="relative h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--muted)]">
            <div className="absolute inset-y-0 left-0 rounded-full bg-[color-mix(in_oklch,var(--primary)_45%,transparent)]" style={{ width: `${pct(before)}%` }} />
            {hasToday && today > 0 ? (
              <div
                className={`absolute inset-y-0 rounded-full ${over ? 'bg-amber-500' : 'bg-[var(--primary)]'}`}
                style={{ left: `${pct(before)}%`, width: `${Math.max(0, pct(after) - pct(before))}%` }}
              />
            ) : null}
          </div>
        ) : (
          <span className="flex-1 text-[11px] text-[var(--muted-foreground)]">bez planu</span>
        )}
        <span
          className={`shrink-0 text-[11px] tabular-nums ${over ? 'font-semibold text-amber-600 dark:text-amber-400' : 'text-[var(--muted-foreground)]'}`}
        >
          {hasPlan ? `${fmt(after)} / ${fmt(plan)}${unit}` : before > 0 ? `${fmt(after)}${unit}` : ''}
          {over ? ' · ponad plan' : ''}
        </span>
      </div>
    </div>
  )
}

/** Who answers for the work, as assigned in ERP (read-only here) */
function Responsible({ person }: { person: { name: string; role: string } | null }) {
  return (
    <FloatBox label="Odpowiedzialny" title={person ? `${person.name}${person.role ? ` · ${person.role}` : ''} (przypisanie w ERP)` : 'Brak przypisania w ERP'}>
      <div className="flex h-11 min-w-0 items-center gap-2 rounded-lg border border-[var(--border)] bg-[color-mix(in_oklch,var(--muted)_55%,transparent)] px-3 text-base sm:h-9 sm:px-2.5 sm:text-sm">
        {person ? (
          <>
            <span className="min-w-0 truncate">{person.name}</span>
            {person.role ? <span className="ml-auto min-w-0 max-w-[45%] truncate text-xs text-[var(--muted-foreground)]">{person.role}</span> : null}
          </>
        ) : (
          <span className="truncate text-[var(--muted-foreground)]">Brak w ERP</span>
        )}
      </div>
    </FloatBox>
  )
}

function Note({ tone, icon: Icon, children }: { tone: 'destructive' | 'success'; icon: typeof AlertTriangle; children: ReactNode }) {
  const color = tone === 'destructive' ? 'var(--destructive)' : 'var(--success)'
  return (
    <div
      className="rise-in flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm"
      style={{ borderColor: `color-mix(in oklch, ${color} 35%, transparent)`, background: `color-mix(in oklch, ${color} 8%, transparent)` }}
    >
      <Icon className="mt-0.5 size-4 shrink-0" style={{ color }} />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

