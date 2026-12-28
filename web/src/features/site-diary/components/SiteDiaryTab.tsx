import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, BookOpenText, Download, FileText, ListChecks, Loader2, Truck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { diaryKey, downloadDiaryDocx, errorText, fetchDiary, plDate } from '@/features/site-diary/api'
import { ChecklistPanel } from '@/features/site-diary/components/ChecklistPanel'
import { DocumentsPanel } from '@/features/site-diary/components/DocumentsPanel'
import { DeliveriesPanel } from '@/features/site-diary/components/DeliveriesPanel'
import { EntriesPanel } from '@/features/site-diary/components/EntriesPanel'
import { ErrorNote } from '@/features/site-diary/components/diary-ui'

type Section = 'checklist' | 'documents' | 'deliveries' | 'entries'

/** Tab «Dziennik» of a project: the internal construction diary kept by the project manager */
export function SiteDiaryTab({ projectId }: { projectId: string }) {
  const [section, setSection] = useState<Section>('checklist')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const { data: diary, isLoading, error } = useQuery({
    queryKey: diaryKey(projectId),
    queryFn: () => fetchDiary(projectId),
  })

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-xs text-[var(--muted-foreground)]">
        <Loader2 size={14} className="animate-spin" /> Ładowanie dziennika…
      </div>
    )
  }
  if (error || !diary) return <ErrorNote message={error instanceof Error ? error.message : 'Nie udało się pobrać dziennika'} />

  const openProblems = diary.entries.filter((e) => e.isProblem && !e.resolvedAt).length
  const tabs: Array<{ key: Section; label: string; icon: typeof ListChecks; badge?: string; alert?: boolean }> = [
    { key: 'checklist', label: 'Check lista', icon: ListChecks, badge: `${diary.checklist.done}/${diary.checklist.total}` },
    { key: 'documents', label: 'Dokumenty', icon: FileText, badge: String(diary.documents.length) },
    { key: 'deliveries', label: 'Dostawy', icon: Truck, badge: String(diary.materials.length) },
    {
      key: 'entries',
      label: 'Wpisy',
      icon: BookOpenText,
      badge: openProblems ? String(openProblems) : String(diary.entries.length),
      alert: openProblems > 0,
    },
  ]

  const facts: Array<[string, string]> = [
    ['Nazwa budowy', diary.project.name],
    ['Kierownik', diary.project.managerName ?? '—'],
    ['Adres', diary.project.address || '—'],
    ['Data rozpoczęcia', plDate(diary.project.startDate)],
  ]

  const exportWord = async () => {
    setExporting(true)
    setExportError(null)
    try {
      await downloadDiaryDocx(projectId, diary.project.name)
    } catch (e) {
      setExportError(errorText(e))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="w-full space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3 shadow-sm animate-tab-content">
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--background)]/35 p-3 md:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">{label}</p>
            <p className="truncate text-xs font-semibold text-[var(--foreground)]" title={value}>
              {value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map(({ key, label, icon: Icon, badge, alert }) => (
          <button
            key={key}
            type="button"
            onClick={() => setSection(key)}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-bold transition',
              section === key
                ? 'border-[var(--sidebar-primary)] bg-[var(--sidebar-primary)]/10 text-[var(--sidebar-primary)]'
                : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]',
            )}
          >
            <Icon size={13} />
            {label}
            {badge && (
              <span
                className={cn(
                  'inline-flex items-center gap-0.5 rounded-full px-1.5 text-[10px] tabular-nums',
                  alert ? 'bg-rose-500 text-white' : 'bg-[var(--muted)]/50 text-[var(--muted-foreground)]',
                )}
              >
                {alert && <AlertTriangle size={9} />}
                {badge}
              </span>
            )}
          </button>
        ))}
        <button
          type="button"
          onClick={exportWord}
          disabled={exporting}
          className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-[11px] font-bold text-[var(--muted-foreground)] transition hover:text-[var(--foreground)] disabled:opacity-50"
          title="Dziennik i check lista w układzie wzoru Word"
        >
          {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
          Pobierz Word
        </button>
      </div>
      <ErrorNote message={exportError} />

      {section === 'checklist' && <ChecklistPanel projectId={projectId} diary={diary} />}
      {section === 'documents' && <DocumentsPanel projectId={projectId} diary={diary} />}
      {section === 'deliveries' && <DeliveriesPanel projectId={projectId} diary={diary} />}
      {section === 'entries' && <EntriesPanel projectId={projectId} diary={diary} />}
    </div>
  )
}
