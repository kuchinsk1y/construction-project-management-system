import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileText, Pencil, Plus, Trash2, X } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { cn } from '@/lib/utils'
import {
  errorText,
  addDocument,
  diaryKey,
  plDate,
  removeDocument,
  updateDocument,
  type DiaryDocument,
  type DocumentPayload,
  type SiteDiary,
} from '@/features/site-diary/api'
import { EmptyState, ErrorNote, GhostButton, PrimaryButton, YesNo, cardClass, inputClass } from '@/features/site-diary/components/diary-ui'

type Props = { projectId: string; diary: SiteDiary }

/** «Projekty i dokumenty»: which designs the site has received and whether they are approved */
export function DocumentsPanel({ projectId, diary }: Props) {
  const queryClient = useQueryClient()
  const { canWrite } = diary.access
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const done = () => {
    setError(null)
    setEditingId(null)
    return queryClient.invalidateQueries({ queryKey: diaryKey(projectId) })
  }
  const onError = (e: unknown) => setError(errorText(e))

  const addMut = useMutation({ mutationFn: (p: DocumentPayload) => addDocument(projectId, p), onSuccess: done, onError })
  const updateMut = useMutation({
    mutationFn: (v: { id: string; payload: DocumentPayload }) => updateDocument(projectId, v.id, v.payload),
    onSuccess: done,
    onError,
  })
  const removeMut = useMutation({ mutationFn: (id: string) => removeDocument(projectId, id), onSuccess: done, onError })
  // A quick TAK / NIE without opening the row
  const quickApprove = (d: DiaryDocument, approved: boolean | null) =>
    updateMut.mutate({ id: d.id, payload: { name: d.name, receivedDate: d.receivedDate, approved, note: d.note } })

  return (
    <div className="space-y-3">
      <ErrorNote message={error} />
      <div className={cn(cardClass, 'overflow-hidden')}>
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--background)]/95 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
            <tr>
              <th className="w-12 px-3 py-2">Lp.</th>
              <th className="px-3 py-2">Typ projektu / dokumentu</th>
              <th className="w-40 px-3 py-2">Data otrzymania</th>
              <th className="w-32 px-3 py-2 text-center">Zatwierdzony</th>
              {canWrite && <th className="w-20 px-3 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {diary.documents.map((d, i) =>
              editingId === d.id ? (
                <DocumentRowForm
                  key={d.id}
                  index={i + 1}
                  initial={d}
                  busy={updateMut.isPending}
                  onCancel={() => setEditingId(null)}
                  onSave={(payload) => updateMut.mutate({ id: d.id, payload })}
                />
              ) : (
                <tr key={d.id} className="align-middle">
                  <td className="px-3 py-2 tabular-nums text-[var(--muted-foreground)]">{i + 1}</td>
                  <td className="px-3 py-2 font-semibold text-[var(--foreground)]">
                    {d.name}
                    {d.note && <p className="mt-0.5 text-[10px] font-normal text-[var(--muted-foreground)]">{d.note}</p>}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{plDate(d.receivedDate)}</td>
                  <td className="px-3 py-2 text-center">
                    <YesNo value={d.approved} onChange={(v) => quickApprove(d, v)} disabled={!canWrite || updateMut.isPending} />
                  </td>
                  {canWrite && (
                    <td className="px-2 py-2">
                      <div className="flex justify-end">
                        <GhostButton title="Edytuj" onClick={() => setEditingId(d.id)}>
                          <Pencil size={13} />
                        </GhostButton>
                        <GhostButton
                          tone="danger"
                          title="Usuń"
                          disabled={removeMut.isPending}
                          onClick={() => {
                            if (window.confirm(`Usunąć „${d.name}”?`)) removeMut.mutate(d.id)
                          }}
                        >
                          <Trash2 size={13} />
                        </GhostButton>
                      </div>
                    </td>
                  )}
                </tr>
              ),
            )}
            {canWrite && (
              <DocumentRowForm
                key={`new-${diary.documents.length}`}
                index={diary.documents.length + 1}
                busy={addMut.isPending}
                onSave={(payload) => addMut.mutate(payload)}
              />
            )}
          </tbody>
        </table>
        {!canWrite && diary.documents.length === 0 && <EmptyState>Nie dodano jeszcze żadnych dokumentów.</EmptyState>}
      </div>
    </div>
  )
}

function DocumentRowForm({
  index,
  initial,
  busy,
  onSave,
  onCancel,
}: {
  index: number
  initial?: DiaryDocument
  busy: boolean
  onSave: (payload: DocumentPayload) => void
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [receivedDate, setReceivedDate] = useState(initial?.receivedDate ?? '')
  const [approved, setApproved] = useState<boolean | null>(initial?.approved ?? null)
  const save = () => {
    if (name.trim()) onSave({ name: name.trim(), receivedDate: receivedDate || null, approved, note: initial?.note ?? null })
  }
  return (
    <tr className={cn('align-middle', !initial && 'bg-[var(--muted)]/10')}>
      <td className="px-3 py-2 tabular-nums text-[var(--muted-foreground)]">{initial ? index : <FileText size={13} />}</td>
      <td className="px-3 py-2">
        <input
          className={inputClass}
          placeholder={initial ? '' : 'Nowy dokument, np. Projekt konstrukcji'}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          maxLength={255}
        />
      </td>
      <td className="px-3 py-2">
        <DatePicker size="sm" placeholder="dd.mm.rrrr" value={receivedDate} onChange={setReceivedDate} ariaLabel="Data otrzymania" />
      </td>
      <td className="px-3 py-2 text-center">
        <YesNo value={approved} onChange={setApproved} />
      </td>
      <td className="px-2 py-2">
        <div className="flex justify-end gap-1">
          <PrimaryButton onClick={save} busy={busy} disabled={!name.trim()} className="h-7 px-2">
            {initial ? 'Zapisz' : <Plus size={13} />}
          </PrimaryButton>
          {onCancel && (
            <GhostButton title="Anuluj" onClick={onCancel}>
              <X size={13} />
            </GhostButton>
          )}
        </div>
      </td>
    </tr>
  )
}
