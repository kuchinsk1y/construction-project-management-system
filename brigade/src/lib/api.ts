import { readSession, writeSession, type Session } from './session'

const BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** Called when the session can no longer be renewed (refresh rejected): the app goes back to sign-in */
let onSessionEnded: () => void = () => {}
export function setSessionEndedHandler(handler: () => void) {
  onSessionEnded = handler
}

async function parse<T>(response: Response): Promise<T> {
  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = { message: text }
    }
  }
  if (!response.ok) {
    const raw = (body as { message?: unknown } | null)?.message
    const message = Array.isArray(raw) ? raw.join(', ') : typeof raw === 'string' ? raw : 'Coś poszło nie tak. Spróbuj ponownie.'
    throw new ApiError(response.status, message)
  }
  return body as T
}

async function send<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new ApiError(0, 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.')
  }
  return parse<T>(response)
}

// --- Sign-in (no token) ---

export type Tokens = { accessToken: string; refreshToken: string; expiresAt: string }

export const authApi = {
  sendCode: (phone: string) => send<{ message: string }>('/brigade/auth/send-code', { method: 'POST', body: JSON.stringify({ phone }) }),
  verifyCode: (phone: string, code: string) =>
    send<Tokens>('/brigade/auth/verify-code', { method: 'POST', body: JSON.stringify({ phone, code }) }),
  logout: (refreshToken: string) =>
    send<void>('/brigade/auth/logout', { method: 'POST', body: JSON.stringify({ refreshToken }) }).catch(() => undefined),
}

// --- Authorized requests with token renewal ---

/**
 * One refresh at a time: the server rotates refresh tokens, so a second parallel refresh
 * with the old token would end the session. Parallel 401s wait for the same promise.
 */
let refreshing: Promise<Session | null> | null = null

function refreshSession(): Promise<Session | null> {
  refreshing ??= (async () => {
    const current = readSession()
    if (!current) return null
    try {
      const tokens = await send<Tokens>('/brigade/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      })
      writeSession(tokens)
      return tokens
    } catch (error) {
      // Rejected by the server (expired / revoked): sign out. A network error keeps the session.
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        writeSession(null)
        onSessionEnded()
        return null
      }
      throw error
    }
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const session = readSession()
  if (!session) {
    onSessionEnded()
    throw new ApiError(401, 'Sesja wygasła. Zaloguj się ponownie.')
  }
  try {
    return await send<T>(path, init, session.accessToken)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error
    const renewed = await refreshSession()
    if (!renewed) throw new ApiError(401, 'Sesja wygasła. Zaloguj się ponownie.')
    return send<T>(path, init, renewed.accessToken)
  }
}

/** Signed-in foreman (from TMA, not an ERP user) */
export type Me = { id: string; firstName: string; lastName: string; phone: string }

export type CountItem = { name: string; count: number }

export type Pulpit = {
  generatedAt: string
  today: string
  workers: {
    total: number
    ispikPolska: { count: number; positions: CountItem[] }
    ispikLotwa: { count: number; positions: CountItem[] }
    agencies: { count: number; companies: CountItem[]; positions: CountItem[] }
  } | null
  activity: {
    /** Days sent with «Zapisz» (ERP) */
    source: 'erp'
    latestEntryDate: string | null
    daysWithoutEntry: number | null
    days: Array<{ date: string; filled: boolean; workers: number; hours: number }>
  } | null
  projects: Array<{ id: string; name: string; city: string; status: string; departments: string[] }>
  warnings: string[]
}

export type RowKind = 'work' | 'extra' | 'day_off' | 'vacation' | 'sick' | 'dismissed' | 'absence' | 'penalty'

export type WorkLog = {
  from: string
  to: string
  source: 'erp'
  generatedAt: string
  days: Array<{
    date: string
    status: null
    totals: { workers: number; hours: number }
    workers: Array<{
      worker: { id: string | null; name: string; company: string | null }
      hours: number
      rating: number | null
      rows: Array<{
        project: { id: string | null; name: string } | null
        workType: { id: string | null; name: string; kind: RowKind }
        hours: number
        surcharge: { ratePerHour: number } | null
        note: string | null
      }>
    }>
  }>
}

export type HoursReport = {
  month: string
  prevMonth: string | null
  nextMonth: string | null
  dates: string[]
  overtimeThreshold: number
  source: 'erp'
  generatedAt: string
  filters: { companies: string[]; company: string | null }
  totals: { workers: number; hours: number }
  workers: Array<{
    key: string
    id: string | null
    name: string
    company: string | null
    hours: Array<number | null>
    marks: Array<'U' | 'C' | 'W' | 'Z' | 'A' | 'K' | null>
    total: number
  }>
}

export type WorkTypeOption = {
  id: string
  name: string
  unit: string | null
  department: string | null
  departmentId: string | null
  /** Planned quantity (ERP); null = no plan */
  plannedQuantity: number | null
  /** Done before the form date */
  doneQuantity: number
  /** ERP user responsible by default (foreman of its department, else the project manager) */
  responsibleId: number | null
}
/** ERP person who can answer for a work of the project */
export type ResponsiblePerson = { id: number; name: string; role: string; departmentIds: string[] }
export type KindOption = { name: string; kind: RowKind }

export type DayForm = {
  date: string
  isFriday: boolean
  /** TMA allows filling in this day; otherwise the form is read-only */
  dayOpen: boolean
  alreadyFilled: boolean
  generatedAt: string
  crew: Array<{
    key: string
    id: string
    name: string
    company: string
    position: string
    rate: number | null
    /** Project of his QR check-in that day, else his assigned project (TMA): the form opens with it chosen */
    projectId: string | null
    /** His check-ins that day (TMA), earliest first; empty = not checked in; several = he worked on several projects */
    checkIns: Array<{
      /** TMA work day event id (uuid); saved with the hours */
      id: string
      projectId: string
      /** check-in time (ISO) */
      at: string
      /** end of the work day (ISO); null while the day is open */
      closedAt: string | null
      method: 'qr' | 'manual' | 'self'
      status: 'open' | 'close_requested' | 'closed' | 'auto_closed'
      /** Work type the worker chose in TMA (ERP id); null = not chosen */
      workTypeId: string | null
      /** What the worker wrote about his day in TMA */
      note: string | null
    }>
    /** Absence on the date, from TMA */
    status: 'vacation' | 'sick' | 'day_off' | 'absence' | 'drunk' | 'drunk_on_site' | 'dismissed' | null
    lastRating: number | null
  }>
  projects: Array<{
    id: string
    name: string
    city: string | null
    isService: boolean
    manager: { id: number; name: string } | null
    people: ResponsiblePerson[]
    workTypes: WorkTypeOption[]
  }>
  serviceKinds: KindOption[]
  foremanKinds: KindOption[]
  surcharges: Array<{ id: string; name: string; ratePerHour: number }>
  warnings: string[]
}

/** Days of a month TMA opens for filling in */
export type FormCalendar = { month: string; today: string; openDays: string[]; suggestedDate: string | null }

/** «Zapisz» of the day form: the cards and the works of the second step */
export type SubmitDay = {
  /** Made once per day in the browser: sending again with the same id does not write twice */
  id: string
  date: string
  foreman: { projectId: string; workType: string; hours: number; note: string }
  workers: Array<{
    key: string
    rating: number
    rows: Array<{ projectId: string; workType: string; hours: number; surchargeIds: string[]; note: string }>
  }>
  works: Array<{ projectId: string; workTypeId: string; hours: number; quantity: number; note: string }>
}
export type SubmitDayResult = { id: string; repeated: boolean; lines: number; hours: number; works: number }

export const brigadeApi = {
  me: () => apiRequest<Me>('/brigade/me'),
  pulpit: (fresh = false) => apiRequest<Pulpit>(`/brigade/pulpit${fresh ? '?fresh=1' : ''}`),
  workLog: (fresh = false) => apiRequest<WorkLog>(`/brigade/work-log${fresh ? '?fresh=1' : ''}`),
  dayFormCalendar: (month?: string) => apiRequest<FormCalendar>(`/brigade/day-form/calendar${month ? `?month=${month}` : ''}`),
  dayForm: (date: string) => apiRequest<DayForm>(`/brigade/day-form?date=${encodeURIComponent(date)}`),
  submitDay: (body: SubmitDay) => apiRequest<SubmitDayResult>('/brigade/day-form', { method: 'POST', body: JSON.stringify(body) }),
  hoursReport: (month: string, company: string | null, fresh = false) => {
    const q = new URLSearchParams({ month })
    if (company) q.set('company', company)
    if (fresh) q.set('fresh', '1')
    return apiRequest<HoursReport>(`/brigade/hours-report?${q}`)
  },
}
