import { apiDelete, apiGet, apiGetBlob, apiPatch, apiPost, apiPut } from '@/lib/api-client'

// ── Types (as the API returns them) ──

export type ChecklistItem = {
  id: string
  section: string
  text: string
  sortOrder: number
  /** null = no answer yet, true = TAK, false = NIE */
  answer: boolean | null
  doneDate: string | null
  note: string | null
  answeredBy: string | null
  answeredAt: string | null
}

export type DiaryDocument = {
  id: string
  name: string
  receivedDate: string | null
  approved: boolean | null
  note: string | null
  createdBy: string | null
}

export type DiaryDelivery = {
  id: string
  date: string
  quantity: number
  note: string | null
  createdBy: string | null
}

export type DiaryMaterial = {
  id: string
  name: string
  unit: string | null
  plannedQuantity: number
  deliveredQuantity: number
  percent: number | null
  lastDeliveryDate: string | null
  deliveries: DiaryDelivery[]
}

export type DiaryEntry = {
  id: string
  date: string
  text: string
  isProblem: boolean
  resolvedAt: string | null
  resolvedBy: string | null
  authorId: number | null
  authorName: string
  createdAt: string
  /** The signed-in user may change or delete it */
  canEdit?: boolean
}

export type SiteDiary = {
  project: { id: string; name: string; address: string; managerName: string | null; startDate: string | null }
  checklist: { done: number; total: number; items: ChecklistItem[] }
  documents: DiaryDocument[]
  materials: DiaryMaterial[]
  entries: DiaryEntry[]
  access: { canWrite: boolean; canEditChecklist: boolean }
}

export type SitesOverview = {
  projects: Array<{
    id: string
    name: string
    city: string
    status: string
    managerName: string | null
    checklist: { done: number; no: number; total: number }
    entries: { total: number; lastWeek: number; lastDate: string | null; daysSinceLast: number | null }
    openProblems: number
  }>
  problems: Array<DiaryEntry & { projectId: string; projectName: string }>
}

// ── Project diary ──

const base = (projectId: string) => `/projects/${projectId}/diary`

export const diaryKey = (projectId: string) => ['site-diary', projectId] as const

export const fetchDiary = (projectId: string) => apiGet<SiteDiary>(base(projectId))

/** Downloads the diary as a Word file (layout of the paper «Dziennik budowy» + «Check lista») */
export async function downloadDiaryDocx(projectId: string, projectName: string) {
  const blob = await apiGetBlob(`${base(projectId)}/export`)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Dziennik budowy - ${projectName.replace(/[\\/:*?"<>|]+/g, ' ').trim()}.docx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const answerChecklistItem = (
  projectId: string,
  itemId: string,
  payload: { answer?: boolean | null; doneDate?: string | null; note?: string | null },
) => apiPatch<ChecklistItem>(`${base(projectId)}/checklist/${itemId}`, payload)

export const addQuestion = (projectId: string, payload: { section: string; text: string }) =>
  apiPost<ChecklistItem>(`${base(projectId)}/checklist`, payload)

export const rewordQuestion = (projectId: string, itemId: string, text: string) =>
  apiPut<ChecklistItem>(`${base(projectId)}/checklist/${itemId}/text`, { text })

export const removeQuestion = (projectId: string, itemId: string) =>
  apiDelete<{ ok: true }>(`${base(projectId)}/checklist/${itemId}`)

export const reorderQuestions = (projectId: string, ids: string[]) =>
  apiPut<{ ok: true }>(`${base(projectId)}/checklist/order`, { ids })

export const renameSection = (projectId: string, from: string, to: string) =>
  apiPut<{ ok: true }>(`${base(projectId)}/checklist/section`, { from, to })

export type ImportSources = { standard: number; projects: Array<{ id: string; name: string; questions: number }> }

export const fetchImportSources = (projectId: string) => apiGet<ImportSources>(`${base(projectId)}/checklist/sources`)

/** Without fromProjectId: the standard list */
export const importQuestions = (projectId: string, fromProjectId?: string) =>
  apiPost<{ added: number }>(`${base(projectId)}/checklist/import`, fromProjectId ? { fromProjectId } : {})

export const STANDARD_LIST = 'standard'

export type ChecklistChoice = { id: string; name: string; questions: Array<{ section: string; text: string }> }

/** Ready lists for the new project form: the standard one first, then the lists of other projects */
export async function fetchChecklistChoices(): Promise<ChecklistChoice[]> {
  const { standard, projects } = await apiGet<{
    standard: ChecklistChoice['questions']
    projects: ChecklistChoice[]
  }>('/site-diary/checklists')
  return [...(standard.length ? [{ id: STANDARD_LIST, name: 'Standardowa lista', questions: standard }] : []), ...projects]
}

export const saveAsStandard = (projectId: string) => apiPost<{ standard: number }>(`${base(projectId)}/checklist/standard`, {})

export type DocumentPayload = { name: string; receivedDate: string | null; approved: boolean | null; note?: string | null }

export const addDocument = (projectId: string, payload: DocumentPayload) =>
  apiPost<DiaryDocument>(`${base(projectId)}/documents`, payload)

export const updateDocument = (projectId: string, id: string, payload: DocumentPayload) =>
  apiPut<DiaryDocument>(`${base(projectId)}/documents/${id}`, payload)

export const removeDocument = (projectId: string, id: string) =>
  apiDelete<{ ok: true }>(`${base(projectId)}/documents/${id}`)

export type MaterialPayload = { name: string; unit: string | null; plannedQuantity: number }

export const addMaterial = (projectId: string, payload: MaterialPayload) =>
  apiPost<DiaryMaterial>(`${base(projectId)}/materials`, payload)

export const updateMaterial = (projectId: string, id: string, payload: MaterialPayload) =>
  apiPut<DiaryMaterial>(`${base(projectId)}/materials/${id}`, payload)

export const removeMaterial = (projectId: string, id: string) =>
  apiDelete<{ ok: true }>(`${base(projectId)}/materials/${id}`)

export const addDelivery = (projectId: string, materialId: string, payload: { date: string; quantity: number; note?: string | null }) =>
  apiPost<DiaryMaterial>(`${base(projectId)}/materials/${materialId}/deliveries`, payload)

export const removeDelivery = (projectId: string, deliveryId: string) =>
  apiDelete<DiaryMaterial>(`${base(projectId)}/deliveries/${deliveryId}`)

export type EntryPayload = { date: string; text: string; isProblem: boolean }

export const addEntry = (projectId: string, payload: EntryPayload) =>
  apiPost<DiaryEntry>(`${base(projectId)}/entries`, payload)

export const updateEntry = (projectId: string, id: string, payload: EntryPayload) =>
  apiPut<DiaryEntry>(`${base(projectId)}/entries/${id}`, payload)

export const resolveEntry = (projectId: string, id: string, resolved: boolean) =>
  apiPatch<DiaryEntry>(`${base(projectId)}/entries/${id}/resolve`, { resolved })

export const removeEntry = (projectId: string, id: string) =>
  apiDelete<{ ok: true }>(`${base(projectId)}/entries/${id}`)

// ── Menu «Budowy» ──

export const fetchSitesOverview = () => apiGet<SitesOverview>('/site-diary/overview')

// ── Helpers ──

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Nie udało się zapisać')

/** Today in Poland as YYYY-MM-DD */
export const todayPl = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())

/** 2026-12-25 → 25.12.2026 */
export const plDate = (d: string | null | undefined) => (d ? d.split('-').reverse().join('.') : '—')

/** 1234.5 → «1 234,5» */
export const plNumber = (n: number) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 3 }).format(n)

/** Groups check list questions by their section, keeping the order; numbers them 1.1, 1.2 … */
export function groupBySection<T extends { section: string }>(items: T[]) {
  const groups: Array<{ section: string; number: number; items: Array<T & { number: string }> }> = []
  for (const item of items) {
    let group = groups.find((g) => g.section === item.section)
    if (!group) {
      group = { section: item.section, number: groups.length + 1, items: [] }
      groups.push(group)
    }
    group.items.push({ ...item, number: `${group.number}.${group.items.length + 1}` })
  }
  return groups
}
