import { Fragment, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Pencil, Plus, Trash2, Truck, X } from 'lucide-react'
import { DatePicker } from '@/components/ui/date-picker'
import { cn } from '@/lib/utils'
import {
  errorText,
  addDelivery,
  addMaterial,
  diaryKey,
  plDate,
  plNumber,
  removeDelivery,
  removeMaterial,
  todayPl,
  updateMaterial,
  type DiaryMaterial,
  type MaterialPayload,
  type SiteDiary,
} from '@/features/site-diary/api'
import { EmptyState, ErrorNote, GhostButton, PrimaryButton, ProgressBar, cardClass, inputClass } from '@/features/site-diary/components/diary-ui'

type Props = { projectId: string; diary: SiteDiary }

/** Decimal input that accepts «12,5» */
const parseQty = (s: string) => {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return s.trim() !== '' && Number.isFinite(n) ? n : null
}

/** «Dostawy materiałów»: what the design needs, what came and when; % is counted, not typed */
export function DeliveriesPanel({ projectId, diary }: Props) {
  const queryClient = useQueryClient()
  const { canWrite } = diary.access
  const [open, setOpen] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refresh = () => {
    setError(null)
    return queryClient.invalidateQueries({ queryKey: diaryKey(projectId) })
  }
  const onError = (e: unknown) => setError(errorText(e))

  const addMut = useMutation({
    mutationFn: (p: MaterialPayload) => addMaterial(projectId, p),
    onSuccess: (m) => {
      setOpen(m.id)
      return refresh()
    },
    onError,
  })
  const updateMut = useMutation({
    mutationFn: (v: { id: string; payload: MaterialPayload }) => updateMaterial(projectId, v.id, v.payload),
    onSuccess: () => {
      setEditingId(null)
      return refresh()
    },
    onError,
  })
  const removeMut = useMutation({ mutationFn: (id: string) => removeMaterial(projectId, id), onSuccess: refresh, onError })

  return (
    <div className="space-y-3">
      <ErrorNote message={error} />
      <div className={cn(cardClass, 'overflow-hidden')}>
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-[var(--border)] bg-[var(--background)]/95 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
            <tr>
              <th className="w-10 px-3 py-2">Lp.</th>
              <th className="px-3 py-2">Typ materiału</th>
              <th className="w-32 px-3 py-2 text-right">Wg projektu</th>
              <th className="w-32 px-3 py-2 text-right">Dostarczono</th>
              <th className="w-40 px-3 py-2">% dostarczonego</th>
              <th className="w-28 px-3 py-2">Ostatnia dostawa</th>
              {canWrite && <th className="w-20 px-3 py-2" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {diary.materials.map((m, i) => {
              const expanded = open === m.id
              if (editingId === m.id) {
                return (
                  <MaterialRowForm
                    key={m.id}
                    initial={m}
                    busy={updateMut.isPending}
                    onCancel={() => setEditingId(null)}
                    onSave={(payload) => updateMut.mutate({ id: m.id, payload })}
                  />
                )
              }
              return (
                <Fragment key={m.id}>
                  <tr className="cursor-pointer align-middle hover:bg-[var(--muted)]/15" onClick={() => setOpen(expanded ? null : m.id)}>
                    <td className="px-3 py-2 text-[var(--muted-foreground)]">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        {i + 1}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-semibold text-[var(--foreground)]">
                      {m.name}
                      {m.unit && <span className="ml-1 font-normal text-[var(--muted-foreground)]">[{m.unit}]</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{plNumber(m.plannedQuantity)}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{plNumber(m.deliveredQuantity)}</td>
                    <td className="px-3 py-2">
                      {m.percent === null ? (
                        <span className="text-[var(--muted-foreground)]">—</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <ProgressBar percent={m.percent} className="flex-1" />
                          <span className={cn('w-12 text-right font-bold tabular-nums', m.percent >= 100 && 'text-emerald-500')}>
                            {plNumber(m.percent)}%
                          </span>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums">{plDate(m.lastDeliveryDate)}</td>
                    {canWrite && (
                      <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-end">
                          <GhostButton title="Edytuj materiał" onClick={() => setEditingId(m.id)}>
                            <Pencil size={13} />
                          </GhostButton>
                          <GhostButton
                            tone="danger"
                            title="Usuń materiał"
                            disabled={removeMut.isPending}
                            onClick={() => {
                              if (window.confirm(`Usunąć „${m.name}” razem z dostawami?`)) removeMut.mutate(m.id)
                            }}
                          >
                            <Trash2 size={13} />
                          </GhostButton>
                        </div>
                      </td>
                    )}
                  </tr>
                  {expanded && (
                    <tr>
                      <td colSpan={canWrite ? 7 : 6} className="bg-[var(--muted)]/10 px-3 py-2">
                        <DeliveriesList projectId={projectId} material={m} canWrite={canWrite} onError={onError} onChanged={refresh} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
            {canWrite && (
              <MaterialRowForm key={`new-${diary.materials.length}`} busy={addMut.isPending} onSave={(p) => addMut.mutate(p)} />
            )}
          </tbody>
        </table>
        {!canWrite && diary.materials.length === 0 && <EmptyState>Nie dodano jeszcze materiałów.</EmptyState>}
      </div>
      {canWrite && diary.materials.length > 0 && (
        <p className="text-[10px] text-[var(--muted-foreground)]">Kliknij materiał, aby zobaczyć dostawy lub dodać nową.</p>
      )}
    </div>
  )
}

function MaterialRowForm({
  initial,
  busy,
  onSave,
  onCancel,
}: {
  initial?: DiaryMaterial
  busy: boolean
  onSave: (payload: MaterialPayload) => void
  onCancel?: () => void
}) {
  const [name, setName] = useState(initial?.name ?? '')
  const [unit, setUnit] = useState(initial?.unit ?? '')
  const [planned, setPlanned] = useState(initial ? String(initial.plannedQuantity).replace('.', ',') : '')
  const qty = parseQty(planned)
  const valid = !!name.trim() && qty !== null && qty >= 0
  const save = () => {
    if (valid) onSave({ name: name.trim(), unit: unit.trim() || null, plannedQuantity: qty })
  }
  return (
    <tr className={cn('align-middle', !initial && 'bg-[var(--muted)]/10')}>
      <td className="px-3 py-2 text-[var(--muted-foreground)]">{!initial && <Truck size={13} />}</td>
      <td className="px-3 py-2">
        <div className="flex gap-1.5">
          <input
            className={inputClass}
            placeholder={initial ? '' : 'Nowy materiał, np. Słup przedni'}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save()}
            maxLength={255}
          />
          <input className={cn(inputClass, 'w-20')} placeholder="jedn." value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={30} />
        </div>
      </td>
      <td className="px-3 py-2">
        <input
          className={cn(inputClass, 'text-right')}
          inputMode="decimal"
          placeholder="ilość"
          value={planned}
          onChange={(e) => setPlanned(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
      </td>
      <td colSpan={3} className="px-3 py-2 text-[10px] text-[var(--muted-foreground)]">
        {initial ? 'Dostawy zostają bez zmian' : 'Dostawy dodasz po zapisaniu materiału'}
      </td>
      <td className="px-2 py-2">
        <div className="flex justify-end gap-1">
          <PrimaryButton onClick={save} busy={busy} disabled={!valid} className="h-7 px-2">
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

function DeliveriesList({
  projectId,
  material,
  canWrite,
  onError,
  onChanged,
}: {
  projectId: string
  material: DiaryMaterial
  canWrite: boolean
  onError: (e: unknown) => void
  onChanged: () => void
}) {
  const [date, setDate] = useState(todayPl())
  const [quantity, setQuantity] = useState('')
  const qty = parseQty(quantity)

  const addMut = useMutation({
    mutationFn: () => addDelivery(projectId, material.id, { date, quantity: qty ?? 0 }),
    onSuccess: () => {
      setQuantity('')
      onChanged()
    },
    onError,
  })
  const removeMut = useMutation({ mutationFn: (id: string) => removeDelivery(projectId, id), onSuccess: onChanged, onError })
  const unit = material.unit ? ` ${material.unit}` : ''

  return (
    <div className="space-y-2 pl-6">
      {material.deliveries.length === 0 ? (
        <p className="text-[11px] italic text-[var(--muted-foreground)]">Brak dostaw.</p>
      ) : (
        <ul className="space-y-1">
          {material.deliveries.map((d) => (
            <li key={d.id} className="flex items-center gap-3 text-[11px]">
              <span className="w-20 tabular-nums text-[var(--muted-foreground)]">{plDate(d.date)}</span>
              <span className="w-28 font-semibold tabular-nums">
                {plNumber(d.quantity)}
                {unit}
              </span>
              <span className="flex-1 truncate text-[10px] text-[var(--muted-foreground)]">{d.createdBy}</span>
              {canWrite && (
                <GhostButton
                  tone="danger"
                  title="Usuń dostawę"
                  disabled={removeMut.isPending}
                  onClick={() => {
                    if (window.confirm(`Usunąć dostawę z ${plDate(d.date)}?`)) removeMut.mutate(d.id)
                  }}
                >
                  <Trash2 size={12} />
                </GhostButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (qty && qty > 0 && date) addMut.mutate()
          }}
        >
          <span className="text-[11px] font-semibold text-[var(--muted-foreground)]">Nowa dostawa:</span>
          <div className="w-36">
            <DatePicker size="sm" placeholder="dd.mm.rrrr" value={date} onChange={setDate} max={todayPl()} ariaLabel="Data dostawy" />
          </div>
          <input
            className={cn(inputClass, 'w-28 text-right')}
            inputMode="decimal"
            placeholder={`ilość${unit}`}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
          <PrimaryButton type="submit" busy={addMut.isPending} disabled={!qty || qty <= 0 || !date} className="h-7 px-2.5">
            <Plus size={13} /> Dodaj
          </PrimaryButton>
        </form>
      )}
    </div>
  )
}
