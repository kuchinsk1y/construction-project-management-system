import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, BookOpenText, CalendarX2, FilterX, HardHat, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { errorText, fetchSitesOverview, plDate } from '@/features/site-diary/api'
import { EmptyState, ProgressBar } from '@/features/site-diary/components/diary-ui'

/** A site without an entry for this many days is flagged */
const QUIET_DAYS = 3
const isQuiet = (days: number | null) => days === null || days >= QUIET_DAYS

// Same look as the tables of Projekty, Kontrahenci and Użytkownicy
const cardCls = 'w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-sm animate-fade-in mb-3'
const thCls =
  'border-b border-[var(--border)] px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]'
const tdCls = 'px-4 py-3.5 align-middle text-xs'

export function SitesOverviewPanel() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const { data, isLoading, error } = useQuery({ queryKey: ['site-diary', 'overview'], queryFn: fetchSitesOverview })
  const openDiary = (projectId: string) => navigate(`/projects/${projectId}/diary`)

  if (isLoading) {
    return (
      <div className={cn(cardCls, 'flex items-center gap-2 px-4 py-6 text-sm text-[var(--muted-foreground)]')}>
        <Loader2 size={16} className="animate-spin" /> Ładowanie…
      </div>
    )
  }
  if (error || !data) {
    return <div className={cn(cardCls, 'px-4 py-6 text-sm text-rose-500')}>{error ? errorText(error) : 'Nie udało się pobrać danych'}</div>
  }

  const quietCount = data.projects.filter((p) => isQuiet(p.entries.daysSinceLast)).length
  const tiles = [
    { label: 'Trwające budowy', value: data.projects.length, icon: HardHat, tone: '' },
    { label: 'Otwarte problemy', value: data.problems.length, icon: AlertTriangle, tone: data.problems.length ? 'text-rose-500' : '' },
    { label: `Bez wpisu od ${QUIET_DAYS}+ dni`, value: quietCount, icon: CalendarX2, tone: quietCount ? 'text-amber-500' : '' },
  ]

  // The search covers both the table and the list of problems
  const needle = query.trim().toLowerCase()
  const projects = data.projects.filter((p) => [p.name, p.city, p.managerName].some((v) => (v ?? '').toLowerCase().includes(needle)))
  const shownIds = new Set(projects.map((p) => p.id))
  const problems = data.problems.filter((p) => shownIds.has(p.projectId))

  return (
    <>
      <div className="mb-3 grid gap-3 animate-fade-in sm:grid-cols-3">
        {tiles.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex flex-col gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 shadow-sm">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
              <Icon size={14} className="shrink-0 text-[var(--sidebar-primary)]" />
              <span className="truncate">{label}</span>
            </div>
            <div className={cn('text-lg font-extrabold leading-7 tabular-nums', tone || 'text-[var(--foreground)]')}>{value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 shadow-sm animate-fade-in mb-3">
        <label className="relative min-w-[200px] flex-1">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Szukaj budowy, miasta lub kierownika..."
            className="h-8 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] pl-8 pr-3 text-sm outline-none transition focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/20"
          />
        </label>
        {/* Same as on the projects, contractors and users pages */}
        <Button
          type="button"
          disabled={!query}
          onClick={() => setQuery('')}
          variant="outline"
          className="h-8 shrink-0 gap-1.5 rounded-xl border-[color-mix(in_oklch,var(--sidebar-primary)_25%,transparent)] text-[var(--sidebar-primary)] hover:bg-[color-mix(in_oklch,var(--sidebar-primary)_10%,transparent)] hover:text-[var(--sidebar-primary)] disabled:border-[var(--border)] disabled:bg-transparent disabled:text-[var(--muted-foreground)] disabled:opacity-50 transition-all duration-200"
        >
          <FilterX size={14} />
          <span>{t('projects.filters.reset')}</span>
        </Button>
      </div>

      {problems.length > 0 && (
        <article className={cardCls}>
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
            <AlertTriangle size={14} className="text-rose-500" />
            Otwarte problemy
          </div>
          <ul className="divide-y divide-[var(--border)]">
            {problems.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => openDiary(p.projectId)}
                  className="grid w-full cursor-pointer gap-x-4 gap-y-1 px-4 py-3 text-left text-xs transition-colors hover:bg-[var(--sidebar-primary)]/[0.045] md:grid-cols-[80px_200px_minmax(0,1fr)_auto]"
                >
                  <span className="tabular-nums text-[var(--muted-foreground)]">{plDate(p.date)}</span>
                  <span className="truncate font-bold text-[var(--foreground)]">{p.projectName}</span>
                  <span className="whitespace-pre-wrap text-[var(--foreground)]">{p.text}</span>
                  <span className="text-[var(--muted-foreground)]">{p.authorName}</span>
                </button>
              </li>
            ))}
          </ul>
        </article>
      )}

      <article className={cardCls}>
        {projects.length === 0 ? (
          <EmptyState>{needle ? 'Nie znaleziono budów pasujących do wyszukiwania.' : 'Brak trwających projektów.'}</EmptyState>
        ) : (
          <div className="overflow-x-auto hide-scrollbar">
            <table className="w-full whitespace-nowrap border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr className="bg-[var(--background)]/95">
                  <th className={thCls}>Budowa</th>
                  <th className={thCls}>Kierownik</th>
                  <th className={thCls}>Check lista</th>
                  <th className={thCls}>Ostatni wpis</th>
                  <th className={thCls}>Wpisy (7 dni)</th>
                  <th className={thCls}>Problemy</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p, index) => {
                  const { done, no, total } = p.checklist
                  const { lastDate, daysSinceLast, lastWeek } = p.entries
                  return (
                    <tr
                      key={p.id}
                      onClick={() => openDiary(p.id)}
                      style={{ animationDelay: `${index * 25}ms` }}
                      className="group relative cursor-pointer transition-all duration-300 ease-out odd:bg-[var(--background)]/20 hover:bg-[var(--sidebar-primary)]/[0.045] animate-row-fade-in"
                    >
                      <td className="relative px-4 py-3.5 align-middle">
                        <div className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[var(--sidebar-primary)] opacity-0 shadow-[0_0_10px_var(--sidebar-primary)] transition-all duration-300 ease-out group-hover:opacity-100" />
                        <p className="text-sm font-bold leading-snug text-[var(--foreground)] transition-all duration-300 ease-out group-hover:translate-x-1 group-hover:text-[var(--sidebar-primary)]">
                          {p.name}
                        </p>
                        <p className="mt-0.5 text-xs font-medium text-[var(--muted-foreground)] transition-all duration-300 ease-out group-hover:translate-x-1">
                          {p.city}
                        </p>
                      </td>
                      <td className={cn(tdCls, 'font-semibold text-[var(--foreground)]')}>{p.managerName ?? '—'}</td>
                      <td className={tdCls}>
                        {total === 0 ? (
                          <span className="text-[11px] italic text-[var(--muted-foreground)]">Brak listy</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <ProgressBar percent={(done / total) * 100} className="w-28" />
                            <span className="font-bold tabular-nums text-[var(--foreground)]">
                              {done}/{total}
                            </span>
                            {no > 0 && <span className="font-semibold text-rose-500">NIE: {no}</span>}
                          </div>
                        )}
                      </td>
                      <td className={tdCls}>
                        {lastDate ? (
                          <>
                            <p className="font-semibold tabular-nums text-[var(--foreground)]">{plDate(lastDate)}</p>
                            <p className={cn('mt-0.5', isQuiet(daysSinceLast) ? 'font-semibold text-amber-500' : 'text-[var(--muted-foreground)]')}>
                              {daysSinceLast === 0 ? 'dziś' : daysSinceLast === 1 ? 'wczoraj' : `${daysSinceLast} dni temu`}
                            </p>
                          </>
                        ) : (
                          <span className="font-semibold text-amber-500">Brak wpisów</span>
                        )}
                      </td>
                      <td className={tdCls}>
                        <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-[var(--foreground)]">
                          <BookOpenText size={13} className="text-[var(--muted-foreground)]" />
                          {lastWeek}
                        </span>
                      </td>
                      <td className={tdCls}>
                        {p.openProblems > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 font-semibold text-rose-500">
                            <AlertTriangle size={12} /> {p.openProblems}
                          </span>
                        ) : (
                          <span className="text-[var(--muted-foreground)]">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </>
  )
}
