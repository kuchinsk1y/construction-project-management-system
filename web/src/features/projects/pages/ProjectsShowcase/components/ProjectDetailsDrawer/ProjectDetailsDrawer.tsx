import { useState, useEffect, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeft, CalendarRange, Coins, Edit, ExternalLink, FileText, Flag, Loader2, MapPin, Trash2, UserRoundCheck, X, LayoutDashboard, Settings, Milestone, Users, Wrench, Clock, BookOpenText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useQuery, type UseMutationResult } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { DatePicker } from '@/components/ui/date-picker'
import { fetchWorkTypes } from '@/features/projects/api'
import type {
  ApiContractor,
  ApiMilestone,
  ApiProject,
  ApiProjectType,
  CreateMilestonePayload,
  CreateProjectPayload,
  ProjectStatus,
} from '@/features/projects/types'
import { MilestonesTab } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/Milestones/MilestonesTab'
import { MilestoneFormDrawer } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/Milestones/MilestoneFormDrawer'
import { WorksTab } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/Works/WorksTab'
import { ProjectDepartmentsTab } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/Departments/ProjectDepartmentsTab'
import { PlannedExpensesTab } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/PlannedExpenses/PlannedExpensesTab'
import { ProjectDashboardTab } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/Dashboard/ProjectDashboardTab'
import { HoursPlanTab } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/tabs/HoursPlan/HoursPlanTab'
import { SiteDiaryTab } from '@/features/site-diary/components/SiteDiaryTab'
import { LocationField, type LocationValue } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/LocationField'
import { GatheringPointsField } from '@/features/projects/pages/ProjectsShowcase/components/ProjectDetailsDrawer/GatheringPointsField'
type ProjectDetailsDrawerProps = {
  isOpen?: boolean
  /** New project form only: choice of the check lists */
  checklistBlock?: ReactNode
  editingProject: ApiProject | null
  isEditing: boolean
  setIsEditing: (val: boolean) => void
  formState: CreateProjectPayload
  setField: <K extends keyof CreateProjectPayload>(key: K, value: CreateProjectPayload[K]) => void
  setFormState: React.Dispatch<React.SetStateAction<CreateProjectPayload>>
  formError: string
  setFormError: (err: string) => void
  canEditProject: boolean
  canManageInvoiceDetails?: boolean
  isAdmin?: boolean
  canDeleteProject: boolean
  handleCloseDrawer: () => void
  handleCreate: (e: React.FormEvent) => void
  handleDeleteProject: () => void
  createMutation: UseMutationResult<ApiProject, Error, CreateProjectPayload, unknown>
  updateMutation: UseMutationResult<ApiProject, Error, { id: string; payload: Partial<CreateProjectPayload> }, unknown>
  deleteMutation: UseMutationResult<void, Error, string, unknown>
  contractors: ApiContractor[]
  contractorsLoading: boolean
  projectTypes: ApiProjectType[]
  typesLoading: boolean
  users: Array<{ id: number; firstName: string; lastName: string }>
  managerList: Array<{ id: number; firstName: string; lastName: string }>
  managerName: string
  selectedContractor: ApiContractor | undefined
  selectedProjectType: ApiProjectType | undefined
  filteredContractors: ApiContractor[]
  contractorSearch: string
  setContractorSearch: (val: string) => void
  showContractorList: boolean
  setShowContractorList: (show: boolean) => void
  handleSelectContractor: (contractorId: string) => void
  contractorRef: React.RefObject<HTMLDivElement | null>

  // Milestones & Works props
  activeTab: 'dashboard' | 'details' | 'expenses' | 'milestones' | 'departments' | 'works' | 'hours-plan' | 'diary'
  setActiveTab: (tab: 'dashboard' | 'details' | 'expenses' | 'milestones' | 'departments' | 'works' | 'hours-plan' | 'diary') => void
  milestones: ApiMilestone[]
  milestonesLoading: boolean
  showMilestoneForm: boolean
  setShowMilestoneForm: (show: boolean) => void
  milestoneForm: CreateMilestonePayload
  editingMilestoneId: string | null
  setEditingMilestoneId: (id: string | null) => void
  milestoneError: string
  setMilestoneError: (err: string) => void
  handleMilestoneSubmit: (e: React.FormEvent) => void
  createMilestoneMutation: UseMutationResult<ApiMilestone, Error, CreateMilestonePayload, unknown>
  createMilestonesBatchMutation: UseMutationResult<void, Error, CreateMilestonePayload[], unknown>
  updateMilestoneMutation: UseMutationResult<ApiMilestone, Error, { id: string; payload: Partial<CreateMilestonePayload> }, unknown>
  updateMilestonesBatchMutation: UseMutationResult<void, Error, { id: string; payload: Partial<CreateMilestonePayload> }[], unknown>
  deleteMilestoneMutation: UseMutationResult<void, Error, string, unknown>
  isContractor?: boolean
  canEditPlannedExpenses?: boolean
  canEditProjectDepartments?: boolean
  canEditWorks?: boolean

  formatDate: (val: string | undefined | null, fallback?: string) => string
  formatBudget: (val: number, currency?: string) => string
  statusTone: (status: string) => string
  showDeleteConfirm: boolean
  setShowDeleteConfirm: (show: boolean) => void
}

export function ProjectDetailsDrawer({
  isOpen = false,
  checklistBlock = null,
  editingProject,
  isEditing,
  setIsEditing,
  formState,
  setField,
  setFormState,
  formError,
  setFormError,
  canEditProject,
  canManageInvoiceDetails = false,
  isAdmin = false,
  canDeleteProject,
  handleCloseDrawer,
  handleCreate,
  handleDeleteProject,
  createMutation,
  updateMutation,
  deleteMutation,
  contractorsLoading,
  projectTypes,
  typesLoading,
  managerList,
  managerName,
  selectedContractor,
  selectedProjectType,
  filteredContractors,
  contractorSearch,
  setContractorSearch,
  showContractorList,
  setShowContractorList,
  handleSelectContractor,
  contractorRef,
  activeTab,
  setActiveTab,
  milestones,
  milestonesLoading,
  showMilestoneForm,
  setShowMilestoneForm,
  milestoneForm,
  editingMilestoneId,
  setEditingMilestoneId,
  milestoneError,
  setMilestoneError,
  handleMilestoneSubmit,
  createMilestoneMutation,
  createMilestonesBatchMutation,
  updateMilestoneMutation,
  updateMilestonesBatchMutation,
  deleteMilestoneMutation,
  isContractor = false,
  canEditPlannedExpenses = false,
  canEditProjectDepartments = false,
  canEditWorks = false,
  formatDate,
  formatBudget,
  statusTone,
  showDeleteConfirm,
  setShowDeleteConfirm,
}: ProjectDetailsDrawerProps) {
  const { t } = useTranslation()

  const { data: workTypes = [] } = useQuery({
    queryKey: ['work-types', editingProject?.id],
    queryFn: () => editingProject?.id ? fetchWorkTypes(editingProject.id) : Promise.resolve([]),
    enabled: !!editingProject?.id,
  })

  const [isBulkEditMilestones, setIsBulkEditMilestones] = useState(false)

  const handleOpenBulkEdit = () => {
    setIsBulkEditMilestones(true)
    setShowMilestoneForm(true)
  }

  const handleCloseMilestoneDrawer = () => {
    setIsBulkEditMilestones(false)
    setShowMilestoneForm(false)
  }

  useEffect(() => {
    if (editingProject && !isEditing) {
      setFormState({
        name: editingProject.name,
        contractorId: editingProject.contractors?.id ?? '',
        projectTypeId: editingProject.project_types?.id ?? 0,
        country: editingProject.country,
        city: editingProject.city,
        status: editingProject.status as ProjectStatus,
        currency: editingProject.currency || 'PLN',
        contractNetValue: editingProject.contract_net_value ? Number(editingProject.contract_net_value) : undefined,
        startDateContract: editingProject.start_date_contract || '',
        endDateContract: editingProject.end_date_contract || '',
        startDateFact: editingProject.start_date_fact || '',
        endDateFact: editingProject.end_date_fact || '',
        managerId: editingProject.manager?.id ?? undefined,
        power: editingProject.power ? Number(editingProject.power) : undefined,
        dokumentationUrl: editingProject.dokumentationUrl ?? '',
        pinUrl: editingProject.pinUrl ?? '',
        latitude: editingProject.latitude ?? undefined,
        longitude: editingProject.longitude ?? undefined,
        gatheringPoints: (editingProject.gatheringPoints ?? []).map((g) => ({ ...g, key: g.id })),
        vatRate: editingProject.vatRate ? Number(editingProject.vatRate) : undefined,
        warrantyPercent: editingProject.warrantyPercent ? Number(editingProject.warrantyPercent) : undefined,
        warrantyMonths: editingProject.warrantyMonths ?? undefined,
        paymentTermDays: editingProject.paymentTermDays ?? undefined,
        holdReason: editingProject.holdReason ?? '',
        holdStartedAt: editingProject.holdStartedAt ?? '',
        expectedResumeDate: editingProject.expectedResumeDate ?? '',
      })
      setFormError('')
    }
  }, [editingProject, isEditing, setFormState, setFormError])

  const handleCancelEdit = () => {
    if (editingProject) {
      setFormState({
        name: editingProject.name,
        contractorId: editingProject.contractors?.id ?? '',
        projectTypeId: editingProject.project_types?.id ?? 0,
        country: editingProject.country,
        city: editingProject.city,
        status: editingProject.status as ProjectStatus,
        currency: editingProject.currency || 'PLN',
        contractNetValue: editingProject.contract_net_value ? Number(editingProject.contract_net_value) : undefined,
        startDateContract: editingProject.start_date_contract || '',
        endDateContract: editingProject.end_date_contract || '',
        startDateFact: editingProject.start_date_fact || '',
        endDateFact: editingProject.end_date_fact || '',
        managerId: editingProject.manager?.id ?? undefined,
        power: editingProject.power ? Number(editingProject.power) : undefined,
        dokumentationUrl: editingProject.dokumentationUrl ?? '',
        pinUrl: editingProject.pinUrl ?? '',
        latitude: editingProject.latitude ?? undefined,
        longitude: editingProject.longitude ?? undefined,
        gatheringPoints: (editingProject.gatheringPoints ?? []).map((g) => ({ ...g, key: g.id })),
        vatRate: editingProject.vatRate ? Number(editingProject.vatRate) : undefined,
        warrantyPercent: editingProject.warrantyPercent ? Number(editingProject.warrantyPercent) : undefined,
        warrantyMonths: editingProject.warrantyMonths ?? undefined,
        paymentTermDays: editingProject.paymentTermDays ?? undefined,
        holdReason: editingProject.holdReason ?? '',
        holdStartedAt: editingProject.holdStartedAt ?? '',
        expectedResumeDate: editingProject.expectedResumeDate ?? '',
      })
      setFormError('')
    }
    setIsEditing(false)
  }

  if (!editingProject) {
    // Sliding Drawer Mode for Project Creation ONLY
    return (
      <>
        {/* Drawer Backdrop Overlay */}
        {isOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] transition-opacity duration-300"
            onClick={handleCloseDrawer}
          />
        )}

        {/* Sliding Drawer Container */}
        <aside
          className={[
            'fixed inset-y-0 right-0 z-50 flex w-full max-w-[600px] flex-col overflow-hidden border-l border-[var(--border)] bg-[var(--card)] shadow-2xl transition-transform duration-300 ease-out select-none',
            isOpen ? 'translate-x-0' : 'translate-x-full',
          ].join(' ')}
        >
          {/* Drawer Header */}
          <header className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4">
            <div>
              <h3 className="text-base font-bold tracking-tight text-[var(--foreground)]">
                {t('projects.form.title')}
              </h3>
              <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                {t('projects.form.subtitle')}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={handleCloseDrawer}
              className="rounded-xl border-[var(--sidebar-primary)]/20 text-[var(--sidebar-primary)] hover:bg-[var(--sidebar-primary)]/10"
              aria-label="Zamknij"
            >
              <X size={15} />
            </Button>
          </header>

          {/* Drawer scrollable content body */}
          <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-4 bg-[var(--card)]">
            <div className="w-full space-y-4 animate-tab-content pb-6">
              <div className="flex flex-col gap-2.5">
                {/* Basic Info Card */}
                <div className="space-y-4">
                  <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                    <FileText size={13} className="text-[var(--sidebar-primary)]" />
                    <span>{t('projects.form.sections.basic')}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block sm:col-span-1">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                        {t('projects.form.labels.name')} <span className="text-rose-500">*</span>
                      </span>
                      <input
                        value={formState.name}
                        onChange={(e) => setField('name', e.target.value)}
                        placeholder={t('projects.form.placeholders.name')}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>
                    <label className="block sm:col-span-1">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Moc (MW)</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formState.power ?? ''}
                        onChange={(e) => setField('power', e.target.value ? Number(e.target.value) : undefined)}
                        placeholder="Np. 1.5"
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.status')}</span>
                      <select
                        value={formState.status}
                        onChange={(e) => setField('status', e.target.value)}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                      >
                        <option value="DRAFT">{t('projects.form.statuses.DRAFT')}</option>
                        <option value="ACTIVE">{t('projects.form.statuses.ACTIVE')}</option>
                        <option value="ON_HOLD">{t('projects.form.statuses.ON_HOLD')}</option>
                        <option value="COMPLETED">{t('projects.form.statuses.COMPLETED')}</option>
                        <option value="CANCELLED">{t('projects.form.statuses.CANCELLED')}</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.manager')}</span>
                      <select
                        value={formState.managerId || ''}
                        onChange={(e) => setField('managerId', e.target.value ? Number(e.target.value) : undefined)}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                      >
                        <option value="">{t('projects.form.placeholders.selectManager')}</option>
                        {managerList.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.lastName} {m.firstName}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block sm:col-span-2">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.dokumentationUrl')}</span>
                      <input
                        value={formState.dokumentationUrl || ''}
                        onChange={(e) => setField('dokumentationUrl', e.target.value)}
                        placeholder={t('projects.form.placeholders.dokumentationUrl')}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>
                  </div>
                </div>

                {/* Timeline & Schedule Card */}
                <div className="space-y-4">
                  <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                    <CalendarRange size={13} className="text-[var(--sidebar-primary)]" />
                    <span>Terminy i harmonogram realizacji</span>
                  </p>
                  <div className="space-y-4 pt-1">
                    {/* Planned Dates */}
                    <div className="space-y-2 border-l-2 border-[var(--sidebar-primary)]/45 pl-2.5">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                        Terminy planowane (Harmonogram)
                      </span>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <span className="text-[11px] text-[var(--muted-foreground)] block mb-1">{t('projects.form.labels.startDate')}</span>
                          <DatePicker
                            value={formState.startDateContract ?? ''}
                            onChange={(v) => setField('startDateContract', v)}
                            placeholder="dd.mm.rrrr"
                            className="h-10 text-sm bg-[var(--background)] hover:border-zinc-400/60 dark:hover:border-zinc-600/60 focus:ring-[var(--sidebar-primary)]/15"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-[11px] text-[var(--muted-foreground)] block mb-1">{t('projects.form.labels.endDate')}</span>
                          <DatePicker
                            value={formState.endDateContract ?? ''}
                            onChange={(v) => setField('endDateContract', v)}
                            min={formState.startDateContract || undefined}
                            placeholder="dd.mm.rrrr"
                            className="h-10 text-sm bg-[var(--background)] hover:border-zinc-400/60 dark:hover:border-zinc-600/60 focus:ring-[var(--sidebar-primary)]/15"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Contract Details Card */}
                <div className="space-y-4">
                  <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                    <Coins size={13} className="text-[var(--sidebar-primary)]" />
                    <span>Szczegóły wartości i kontraktu</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                        {t('projects.form.labels.contractor')} <span className="text-rose-500">*</span>
                      </span>
                      <div className="relative" ref={contractorRef}>
                        <input
                          value={showContractorList ? contractorSearch : selectedContractor?.name ?? ''}
                          onChange={(e) => {
                            setContractorSearch(e.target.value)
                            setShowContractorList(true)
                            if (e.target.value === '') {
                              setField('contractorId', '')
                            }
                          }}
                          onFocus={() => setShowContractorList(true)}
                          placeholder={contractorsLoading ? t('projects.form.placeholders.loading') : t('projects.form.placeholders.selectContractor')}
                          disabled={contractorsLoading}
                          className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                        />
                        {showContractorList && !contractorsLoading && filteredContractors.length > 0 ? (
                          <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-48 overflow-y-auto custom-scrollbar rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg">
                            {filteredContractors.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => handleSelectContractor(c.id)}
                                className="w-full px-3 py-2 text-left text-xs transition hover:bg-[var(--sidebar-primary)]/10 cursor-pointer"
                              >
                                {c.name}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                        {t('projects.form.labels.projectType')} <span className="text-rose-500">*</span>
                      </span>
                      <select
                        value={formState.projectTypeId || ''}
                        onChange={(e) => setField('projectTypeId', Number(e.target.value))}
                        disabled={typesLoading}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                      >
                        <option value="">{typesLoading ? t('projects.form.placeholders.loading') : t('projects.form.placeholders.selectProjectType')}</option>
                        {projectTypes.map((pt) => (
                          <option key={pt.id} value={pt.id}>{pt.name}</option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.currency')}</span>
                      <select
                        value={formState.currency ?? 'PLN'}
                        onChange={(e) => setField('currency', e.target.value)}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                      >
                        <option value="PLN">PLN</option>
                        <option value="EUR">EUR</option>
                        <option value="USD">USD</option>
                      </select>
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.contractNetValue')}</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formState.contractNetValue ?? ''}
                        onChange={(e) => setField('contractNetValue', e.target.value ? Number(e.target.value) : undefined)}
                        placeholder={t('projects.form.placeholders.contractNetValue')}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>

                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Pobrana gwarancja, %</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={formState.warrantyPercent ?? ''}
                        onChange={(e) => setField('warrantyPercent', e.target.value ? Number(e.target.value) : undefined)}
                        placeholder="Np. 5.5"
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>
                  </div>
                </div>

                {/* Location Card */}
                <div className="space-y-4">
                  <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                    <MapPin size={13} className="text-[var(--sidebar-primary)]" />
                    <span>{t('projects.form.sections.location')}</span>
                  </p>
                  <LocationField
                    key={isOpen ? 'new-open' : 'new-closed'}
                    required
                    value={{ pinUrl: formState.pinUrl, latitude: formState.latitude, longitude: formState.longitude }}
                    onChange={(loc: LocationValue) => setFormState((prev) => ({ ...prev, ...loc }))}
                    onPlaceResolved={(place) => setFormState((prev) => ({
                      ...prev,
                      country: prev.country?.trim() ? prev.country : place.country ?? prev.country,
                      city: prev.city?.trim() ? prev.city : place.city ?? prev.city,
                    }))}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                        {t('projects.form.labels.country')} <span className="text-rose-500">*</span>
                      </span>
                      <input
                        value={formState.country}
                        onChange={(e) => setField('country', e.target.value)}
                        placeholder={t('projects.form.placeholders.country')}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                        {t('projects.form.labels.city')} <span className="text-rose-500">*</span>
                      </span>
                      <input
                        value={formState.city}
                        onChange={(e) => setField('city', e.target.value)}
                        placeholder={t('projects.form.placeholders.city')}
                        className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                      />
                    </label>
                  </div>
                </div>

                {/* Gathering points on site */}
                <GatheringPointsField
                  value={formState.gatheringPoints ?? []}
                  onChange={(points) => setField('gatheringPoints', points)}
                />

                {checklistBlock}
              </div>

              {formError && (
                <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm text-rose-500">
                  {formError}
                </p>
              )}

            </div>
          </div>
              {/* Action Buttons Footer — pinned to the bottom of the drawer */}
              <div className="flex shrink-0 items-center justify-end gap-3 border-t border-[var(--border)] bg-[var(--card)] px-5 py-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCloseDrawer}
                  className="rounded-xl"
                >
                  {t('projects.form.actions.cancel')}
                </Button>
                <Button
                  type="button"
                  onClick={handleCreate}
                  disabled={createMutation.isPending}
                  className="rounded-xl bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)] hover:bg-[var(--sidebar-primary)]/90 shadow-[0_4px_14px_color-mix(in_oklch,var(--sidebar-primary),transparent_65%)]"
                >
                  {createMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
                  {createMutation.isPending ? t('projects.form.actions.saving') : t('projects.form.actions.save')}
                </Button>
              </div>
        </aside>
      </>
    )
  }

  return (
    <>
      <section className="flex flex-col gap-3 p-3 select-none w-full max-w-full min-w-0 overflow-x-hidden">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3.5">
          <div className="flex items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={handleCloseDrawer}
              className="rounded-xl border-[var(--sidebar-primary)]/20 text-[var(--sidebar-primary)] hover:bg-[var(--sidebar-primary)]/10"
              aria-label="Wróć do listy"
            >
              <ArrowLeft size={15} />
            </Button>
            <div>
              <h1 className="text-base font-bold tracking-tight md:text-lg">
                {editingProject ? `Projekt: ${editingProject.name}` : t('projects.form.title')}
              </h1>
              <p className="text-[11px] text-[var(--muted-foreground)] md:text-xs">
                {editingProject ? 'Szczegóły i edycja projektu' : t('projects.form.subtitle')}
              </p>
            </div>
          </div>
          
          {editingProject?.dokumentationUrl && (
            <a 
              href={editingProject.dokumentationUrl} 
              target="_blank" 
              rel="noreferrer" 
              className="flex items-center gap-2 h-8 px-3 rounded-xl bg-[var(--sidebar-primary)]/10 text-[var(--sidebar-primary)] font-semibold text-xs hover:bg-[var(--sidebar-primary)]/20 transition-all ml-auto shrink-0"
              title="Otwórz dokumentację projektu"
            >
              <ExternalLink size={14} />
              Dokumentacja
            </a>
          )}
        </header>

        {/* Tab navigation */}
        {editingProject && (
          <div className="flex border-b border-[var(--border)] mb-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard')
                setMilestoneError('')
              }}
              className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'dashboard'
                ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
            >
              <LayoutDashboard size={14} className="text-[var(--sidebar-primary)]" />
              <span>Pulpit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('details')
                setMilestoneError('')
              }}
              className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'details'
                ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
            >
              <Settings size={14} className="text-[var(--sidebar-primary)]" />
              <span>Ogólne</span>
            </button>
            {!isContractor && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('expenses')
                  setMilestoneError('')
                }}
                className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'expenses'
                  ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
              >
                <Coins size={14} className="text-[var(--sidebar-primary)]" />
                <span>Planowane wydatki</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveTab('milestones')
                setMilestoneError('')
              }}
              className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'milestones'
                ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
            >
              <Milestone size={14} className="text-[var(--sidebar-primary)]" />
              <span>Kamienie milowe</span>
            </button>
            {(milestones.length > 0 || milestonesLoading) && (
              <>
                {!isContractor && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('departments')
                      setMilestoneError('')
                    }}
                    className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'departments'
                      ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                      : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }`}
                  >
                    <Users size={14} className="text-[var(--sidebar-primary)]" />
                    <span>Działy</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('works')
                    setMilestoneError('')
                  }}
                  className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'works'
                    ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                    : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                    }`}
                >
                  <Wrench size={14} className="text-[var(--sidebar-primary)]" />
                  <span>Roboty</span>
                </button>
                {workTypes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('hours-plan')
                      setMilestoneError('')
                    }}
                    className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'hours-plan'
                      ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                      : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                      }`}
                  >
                    <Clock size={14} className="text-[var(--sidebar-primary)]" />
                    <span>Planowane godziny</span>
                  </button>
                )}
              </>
            )}
            {!isContractor && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('diary')
                  setMilestoneError('')
                }}
                className={`flex items-center gap-1.5 pb-2 px-3 text-xs font-semibold border-b-2 transition-all cursor-pointer ${activeTab === 'diary'
                  ? 'border-[var(--sidebar-primary)] text-[var(--sidebar-primary)]'
                  : 'border-transparent text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                  }`}
              >
                <BookOpenText size={14} className="text-[var(--sidebar-primary)]" />
                <span>Dziennik</span>
              </button>
            )}
          </div>
        )}

        {/* Main Details and Milestones View */}
        <div className="w-full min-w-0">
          {activeTab === 'details' ? (
            <>
              {/* Read-only view */}
              <div className="w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 md:p-5 shadow-sm space-y-4 animate-tab-content">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-stretch">
                  {/* Left: basic info, contract, timeline */}
                  <div className="lg:col-span-7 flex flex-col gap-2">
                    {/* Basic Info Card */}
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)]/35 p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] pb-2">
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                          <FileText size={14} className="text-[var(--sidebar-primary)]" />
                          <span>{t('projects.form.sections.basic')}</span>
                        </div>
                        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${statusTone(formState.status || '')}`}>
                          {t(`projects.form.statuses.${formState.status}`)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">

                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.manager')}</span>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <UserRoundCheck size={13} className="text-[var(--muted-foreground)] shrink-0" />
                            <p className="text-xs font-semibold text-[var(--foreground)]">{managerName}</p>
                          </div>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">Moc (MW)</span>
                          <p className="text-xs font-bold text-[var(--foreground)] mt-0.5">{formState.power ? `${formState.power} MW` : '-'}</p>
                        </div>
                        <div className="sm:col-span-1">
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.dokumentationUrl')}</span>
                          <div className="mt-0.5">
                            {formState.dokumentationUrl ? (
                              <a
                                href={formState.dokumentationUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-[var(--sidebar-primary)] hover:bg-[var(--sidebar-primary)]/10 transition"
                              >
                                <span>Otwórz dokumentację</span>
                                <ExternalLink size={12} />
                              </a>
                            ) : (
                              <p className="text-xs font-medium text-[var(--muted-foreground)] italic">Brak linku do dokumentacji</p>
                            )}
                          </div>
                        </div>
                        <div className="sm:col-span-1">
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.pinUrl')}</span>
                          <div className="mt-0.5">
                            {formState.pinUrl ? (
                              <a
                                href={formState.pinUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-[var(--sidebar-primary)] hover:bg-[var(--sidebar-primary)]/10 transition"
                              >
                                <MapPin size={12} />
                                <span>Otwórz w Google Maps</span>
                                <ExternalLink size={12} />
                              </a>
                            ) : (
                              <p className="text-xs font-medium text-[var(--muted-foreground)] italic">Brak pinezki Google Maps</p>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Financials Card */}
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)]/35 p-3.5 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] border-b border-[var(--border)] pb-2">
                        <Coins size={14} className="text-[var(--sidebar-primary)]" />
                        <span>Szczegóły wartości i kontraktu</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.contractor')}</span>
                          <p className="text-xs font-bold text-[var(--foreground)] mt-0.5">{selectedContractor?.name || '-'}</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.projectType')}</span>
                          <p className="text-xs font-semibold text-[var(--foreground)] mt-0.5">{selectedProjectType?.name || '-'}</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.contractNetValue')}</span>
                          <p className="text-xs font-extrabold text-[var(--foreground)] mt-0.5">
                            {formState.contractNetValue ? formatBudget(formState.contractNetValue, formState.currency) : '-'}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">Pobrana gwarancja, %</span>
                          <p className="text-xs font-semibold text-[var(--foreground)] mt-0.5">{formState.warrantyPercent ? `${formState.warrantyPercent}%` : '-'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Timeline Card */}
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--background)]/35 p-3.5 space-y-3">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] border-b border-[var(--border)] pb-2">
                        <CalendarRange size={14} className="text-[var(--sidebar-primary)]" />
                        <span>Okresy i terminy realizacji</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                        {/* Planned Dates */}
                        <div className="space-y-1.5 border-l-2 border-[var(--sidebar-primary)]/45 pl-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]/80 block">
                            Terminy planowane (Harmonogram)
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <span className="text-[9px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.startDate')}</span>
                              <p className="text-xs font-semibold text-[var(--foreground)] mt-0.5">{formatDate(formState.startDateContract || '', '-')}</p>
                            </div>
                            <div>
                              <span className="text-[9px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.endDate')}</span>
                              <p className="text-xs font-semibold text-[var(--foreground)] mt-0.5">{formatDate(formState.endDateContract || '', '-')}</p>
                            </div>
                          </div>
                        </div>

                        {/* Actual Dates */}
                        <div className="space-y-1.5 border-l-2 border-emerald-500/45 pl-2.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]/80 block">
                            Terminy rzeczywiste (Faktyczne)
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <span className="text-[9px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">Faktyczny start</span>
                              <p className="text-xs font-semibold text-emerald-500 mt-0.5">{formatDate(formState.startDateFact || '', '-')}</p>
                            </div>
                            <div>
                              <span className="text-[9px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">Faktyczny koniec</span>
                              <p className="text-xs font-semibold text-emerald-500 mt-0.5">{formatDate(formState.endDateFact || '', '-')}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: location takes the left column height; long lists of points scroll inside */}
                  <div className="lg:col-span-5 relative">
                    {/* Location Card */}
                    <div className="flex h-full flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)]/35 p-3.5 lg:absolute lg:inset-0">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--muted-foreground)] border-b border-[var(--border)] pb-2">
                        <MapPin size={14} className="text-[var(--sidebar-primary)]" />
                        <span>{t('projects.form.sections.location')}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.country')}</span>
                          <p className="text-xs font-semibold text-[var(--foreground)] mt-0.5">{formState.country || '-'}</p>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-[var(--muted-foreground)]">{t('projects.form.labels.city')}</span>
                          <p className="text-xs font-semibold text-[var(--foreground)] mt-0.5">{formState.city || '-'}</p>
                        </div>
                      </div>

                      {/* Site pin */}
                      {formState.latitude != null && formState.longitude != null ? (
                        <a
                          href={formState.pinUrl || `https://www.google.com/maps?q=${formState.latitude},${formState.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="group flex items-center gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 transition-colors hover:border-[color-mix(in_oklch,var(--sidebar-primary)_45%,var(--border))]"
                          title="Otwórz w Google Maps"
                        >
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklch,var(--sidebar-primary)_12%,transparent)] text-[var(--sidebar-primary)]">
                            <MapPin size={14} />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold text-[var(--foreground)]">Budowa</span>
                            <span className="block text-[10px] tabular-nums text-[var(--muted-foreground)]">
                              {formState.latitude.toFixed(6)}, {formState.longitude.toFixed(6)}
                            </span>
                          </span>
                          <ExternalLink size={13} className="shrink-0 text-[var(--muted-foreground)] transition-colors group-hover:text-[var(--sidebar-primary)]" />
                        </a>
                      ) : null}

                      {/* Gathering points on site */}
                      <div className="flex min-h-0 flex-1 flex-col gap-1.5">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--muted-foreground)]">
                          <Flag size={11} className="text-[var(--sidebar-primary)]" />
                          Punkty zbiórki
                          {(formState.gatheringPoints?.length ?? 0) > 0 ? (
                            <span className="rounded-full bg-[color-mix(in_oklch,var(--sidebar-primary)_12%,transparent)] px-1.5 text-[9px] text-[var(--sidebar-primary)]">
                              {formState.gatheringPoints!.length}
                            </span>
                          ) : null}
                        </div>
                        {formState.gatheringPoints?.length ? (
                          <ul className="min-h-0 max-h-72 lg:max-h-none flex-1 divide-y divide-[var(--border)] overflow-y-auto custom-scrollbar rounded-lg border border-[var(--border)] bg-[var(--card)]">
                            {formState.gatheringPoints.map((g, i) => (
                              <li key={g.key}>
                                <a
                                  href={`https://www.google.com/maps?q=${g.latitude},${g.longitude}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="group flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-[color-mix(in_oklch,var(--sidebar-primary)_5%,transparent)]"
                                  title="Otwórz w Google Maps"
                                >
                                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[color-mix(in_oklch,var(--sidebar-primary)_12%,transparent)] text-[10px] font-bold text-[var(--sidebar-primary)]">
                                    {i + 1}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-semibold text-[var(--foreground)]">{g.name}</span>
                                    <span className="block text-[10px] tabular-nums text-[var(--muted-foreground)]">
                                      {g.latitude?.toFixed(6)}, {g.longitude?.toFixed(6)}
                                    </span>
                                  </span>
                                  <ExternalLink size={13} className="shrink-0 text-[var(--muted-foreground)] transition-colors group-hover:text-[var(--sidebar-primary)]" />
                                </a>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-[11px] text-[var(--muted-foreground)]">
                            Brak punktów zbiórki — dodasz je w edycji projektu.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons Footer (Read-only) */}
                <div className="border-t border-[var(--border)] pt-4 flex items-center justify-between gap-4">
                  <div />
                  <div className="flex items-center gap-3">
                    <Button type="button" variant="outline" onClick={handleCloseDrawer} className="rounded-xl">
                      Zamknij
                    </Button>
                    {canEditProject && (
                      <Button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="rounded-xl bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)] hover:bg-[var(--sidebar-primary)]/90 shadow-[0_4px_14px_color-mix(in_oklch,var(--sidebar-primary),transparent_65%)]"
                      >
                        <Edit size={14} className="mr-1.5" />
                        Edytuj
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Edit Project Sliding Drawer Backdrop Overlay */}
              {isEditing && (
                <div
                  className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px] transition-opacity duration-300"
                  onClick={handleCancelEdit}
                />
              )}

              {/* Edit Project Sliding Drawer Container */}
              <aside
                className={[
                  'fixed inset-y-0 right-0 z-50 flex w-full max-w-[600px] flex-col overflow-hidden border-l border-[var(--border)] bg-[var(--card)] shadow-2xl transition-transform duration-300 ease-out select-none',
                  isEditing ? 'translate-x-0' : 'translate-x-full',
                ].join(' ')}
              >
                {/* Drawer Header */}
                <header className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4">
                  <div>
                    <h3 className="text-base font-bold tracking-tight text-[var(--foreground)]">
                      Edycja projektu
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                      Edytuj dane i ustawienia projektu
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    onClick={handleCancelEdit}
                    className="rounded-xl border-[var(--sidebar-primary)]/20 text-[var(--sidebar-primary)] hover:bg-[var(--sidebar-primary)]/10"
                    aria-label="Zamknij"
                  >
                    <X size={15} />
                  </Button>
                </header>

                {/* Drawer scrollable content body */}
                <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-4 bg-[var(--card)]">
                  <div className="w-full space-y-4 animate-tab-content pb-6">
                    <div className="flex flex-col gap-5">
                      {/* Basic Info Card */}
                      <div className="space-y-4">
                        <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                          <FileText size={13} className="text-[var(--sidebar-primary)]" />
                          <span>{t('projects.form.sections.basic')}</span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <label className="block sm:col-span-1">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              {t('projects.form.labels.name')} <span className="text-rose-500">*</span>
                            </span>
                            <input
                              value={formState.name}
                              onChange={(e) => setField('name', e.target.value)}
                              placeholder={t('projects.form.placeholders.name')}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>
                          <label className="block sm:col-span-1">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Moc (MW)</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={formState.power ?? ''}
                              onChange={(e) => setField('power', e.target.value ? Number(e.target.value) : undefined)}
                              placeholder="Np. 1.5"
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>
                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.status')}</span>
                            <select
                              value={formState.status}
                              onChange={(e) => setField('status', e.target.value)}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                            >
                              <option value="DRAFT">{t('projects.form.statuses.DRAFT')}</option>
                              <option value="ACTIVE">{t('projects.form.statuses.ACTIVE')}</option>
                              <option value="ON_HOLD">{t('projects.form.statuses.ON_HOLD')}</option>
                              <option value="COMPLETED">{t('projects.form.statuses.COMPLETED')}</option>
                              <option value="CANCELLED">{t('projects.form.statuses.CANCELLED')}</option>
                            </select>
                          </label>
                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.manager')}</span>
                            <select
                              value={formState.managerId || ''}
                              onChange={(e) => setField('managerId', e.target.value ? Number(e.target.value) : undefined)}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                            >
                              <option value="">{t('projects.form.placeholders.selectManager')}</option>
                              {managerList.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.lastName} {m.firstName}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="block sm:col-span-2">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.dokumentationUrl')}</span>
                            <input
                              value={formState.dokumentationUrl || ''}
                              onChange={(e) => setField('dokumentationUrl', e.target.value)}
                              placeholder={t('projects.form.placeholders.dokumentationUrl')}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Timeline & Schedule Card */}
                      <div className="space-y-4">
                        <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                          <CalendarRange size={13} className="text-[var(--sidebar-primary)]" />
                          <span>Terminy i harmonogram realizacji</span>
                        </p>
                        <div className="space-y-4 pt-1">
                          {/* Planned Dates */}
                          <div className="space-y-2 border-l-2 border-[var(--sidebar-primary)]/45 pl-2.5">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              Terminy planowane (Harmonogram)
                            </span>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <span className="text-[11px] text-[var(--muted-foreground)] block mb-1">{t('projects.form.labels.startDate')}</span>
                                <DatePicker
                                  value={formState.startDateContract ?? ''}
                                  onChange={(v) => setField('startDateContract', v)}
                                  placeholder="dd.mm.rrrr"
                                  className="h-10 text-sm bg-[var(--background)] hover:border-zinc-400/60 dark:hover:border-zinc-600/60 focus:ring-[var(--sidebar-primary)]/15"
                                />
                              </div>
                              <div className="space-y-1">
                                <span className="text-[11px] text-[var(--muted-foreground)] block mb-1">{t('projects.form.labels.endDate')}</span>
                                <DatePicker
                                  value={formState.endDateContract ?? ''}
                                  onChange={(v) => setField('endDateContract', v)}
                                  min={formState.startDateContract || undefined}
                                  placeholder="dd.mm.rrrr"
                                  className="h-10 text-sm bg-[var(--background)] hover:border-zinc-400/60 dark:hover:border-zinc-600/60 focus:ring-[var(--sidebar-primary)]/15"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Actual Dates */}
                          <div className="space-y-2 border-l-2 border-emerald-500/45 pl-2.5">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              Terminy rzeczywiste (Faktyczne)
                            </span>
                            <div className="grid grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <span className="text-[11px] text-[var(--muted-foreground)] block mb-1">Faktyczny start</span>
                                <DatePicker
                                  value={formState.startDateFact ?? ''}
                                  onChange={(v) => setField('startDateFact', v)}
                                  placeholder="dd.mm.rrrr"
                                  className="h-10 text-sm bg-[var(--background)] hover:border-zinc-400/60 dark:hover:border-zinc-600/60 focus:ring-[var(--sidebar-primary)]/15"
                                />
                              </div>
                              <div className="space-y-1">
                                <span className="text-[11px] text-[var(--muted-foreground)] block mb-1">Faktyczny koniec</span>
                                <DatePicker
                                  value={formState.endDateFact ?? ''}
                                  onChange={(v) => setField('endDateFact', v)}
                                  min={formState.startDateFact || undefined}
                                  placeholder="dd.mm.rrrr"
                                  className="h-10 text-sm bg-[var(--background)] hover:border-zinc-400/60 dark:hover:border-zinc-600/60 focus:ring-[var(--sidebar-primary)]/15"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Contract Details Card */}
                      <div className="space-y-4">
                        <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                          <Coins size={13} className="text-[var(--sidebar-primary)]" />
                          <span>Szczegóły wartości i kontraktu</span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              {t('projects.form.labels.contractor')} <span className="text-rose-500">*</span>
                            </span>
                            <div className="relative" ref={contractorRef}>
                              <input
                                value={showContractorList ? contractorSearch : selectedContractor?.name ?? ''}
                                onChange={(e) => {
                                  setContractorSearch(e.target.value)
                                  setShowContractorList(true)
                                  if (e.target.value === '') {
                                    setField('contractorId', '')
                                  }
                                }}
                                onFocus={() => setShowContractorList(true)}
                                placeholder={contractorsLoading ? t('projects.form.placeholders.loading') : t('projects.form.placeholders.selectContractor')}
                                disabled={contractorsLoading}
                                className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                              />
                              {showContractorList && !contractorsLoading && filteredContractors.length > 0 ? (
                                <div className="absolute top-full left-0 right-0 z-50 mt-1 max-h-48 overflow-y-auto custom-scrollbar rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-lg">
                                  {filteredContractors.map((c) => (
                                    <button
                                      key={c.id}
                                      type="button"
                                      onClick={() => handleSelectContractor(c.id)}
                                      className="w-full px-3 py-2 text-left text-xs transition hover:bg-[var(--sidebar-primary)]/10 cursor-pointer"
                                    >
                                      {c.name}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          </label>

                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              {t('projects.form.labels.projectType')} <span className="text-rose-500">*</span>
                            </span>
                            <select
                              value={formState.projectTypeId || ''}
                              onChange={(e) => setField('projectTypeId', Number(e.target.value))}
                              disabled={typesLoading}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                            >
                              <option value="">{typesLoading ? t('projects.form.placeholders.loading') : t('projects.form.placeholders.selectProjectType')}</option>
                              {projectTypes.map((pt) => (
                                <option key={pt.id} value={pt.id}>{pt.name}</option>
                              ))}
                            </select>
                          </label>

                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.currency')}</span>
                            <select
                              value={formState.currency ?? 'PLN'}
                              onChange={(e) => setField('currency', e.target.value)}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50 cursor-pointer"
                            >
                              <option value="PLN">PLN</option>
                              <option value="EUR">EUR</option>
                              <option value="USD">USD</option>
                            </select>
                          </label>

                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">{t('projects.form.labels.contractNetValue')}</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={formState.contractNetValue ?? ''}
                              onChange={(e) => setField('contractNetValue', e.target.value ? Number(e.target.value) : undefined)}
                              placeholder={t('projects.form.placeholders.contractNetValue')}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>

                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">Pobrana gwarancja, %</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={formState.warrantyPercent ?? ''}
                              onChange={(e) => setField('warrantyPercent', e.target.value ? Number(e.target.value) : undefined)}
                              placeholder="Np. 5.5"
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Location Card */}
                      <div className="space-y-4">
                        <p className="mb-3 border-b border-[var(--border)] pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)] flex items-center gap-1.5">
                          <MapPin size={13} className="text-[var(--sidebar-primary)]" />
                          <span>{t('projects.form.sections.location')}</span>
                        </p>
                        <LocationField
                          key={`${editingProject?.id}-${isEditing ? 'edit' : 'view'}`}
                          required
                          value={{ pinUrl: formState.pinUrl, latitude: formState.latitude, longitude: formState.longitude }}
                          onChange={(loc: LocationValue) => setFormState((prev) => ({ ...prev, ...loc }))}
                          onPlaceResolved={(place) => setFormState((prev) => ({
                            ...prev,
                            country: prev.country?.trim() ? prev.country : place.country ?? prev.country,
                            city: prev.city?.trim() ? prev.city : place.city ?? prev.city,
                          }))}
                        />
                        <div className="grid grid-cols-2 gap-4">
                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              {t('projects.form.labels.country')} <span className="text-rose-500">*</span>
                            </span>
                            <input
                              value={formState.country}
                              onChange={(e) => setField('country', e.target.value)}
                              placeholder={t('projects.form.placeholders.country')}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>
                          <label className="block">
                            <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300 block mb-1">
                              {t('projects.form.labels.city')} <span className="text-rose-500">*</span>
                            </span>
                            <input
                              value={formState.city}
                              onChange={(e) => setField('city', e.target.value)}
                              placeholder={t('projects.form.placeholders.city')}
                              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 text-sm outline-none transition duration-150 ease-in-out placeholder:text-zinc-500/70 dark:placeholder:text-zinc-400/70 focus:border-[var(--sidebar-primary)] focus:ring-2 focus:ring-[var(--sidebar-primary)]/15 hover:border-zinc-400/60 dark:hover:border-zinc-600/60 disabled:opacity-50"
                            />
                          </label>
                        </div>
                      </div>

                      {/* Gathering points on site */}
                      <GatheringPointsField
                        key={`${editingProject?.id}-${isEditing ? 'edit' : 'view'}-points`}
                        value={formState.gatheringPoints ?? []}
                        onChange={(points) => setField('gatheringPoints', points)}
                      />
                    </div>

                    {formError && (
                      <p className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm text-rose-500">
                        {formError}
                      </p>
                    )}

                  </div>
                </div>
                    {/* Action Buttons Footer (Edit Mode) — pinned to the bottom of the drawer */}
                    <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[var(--border)] bg-[var(--card)] px-5 py-4">
                      {editingProject && canDeleteProject ? (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleDeleteProject}
                          disabled={deleteMutation.isPending}
                          className="border-rose-500/50 text-rose-500 hover:bg-rose-500/10 rounded-xl"
                        >
                          {deleteMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
                          <Trash2 size={14} />
                          {deleteMutation.isPending ? 'Usuwanie...' : 'Usuń projekt'}
                        </Button>
                      ) : (
                        <div />
                      )}
                      <div className="flex items-center gap-3">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleCancelEdit}
                          className="rounded-xl"
                        >
                          {t('projects.form.actions.cancel')}
                        </Button>
                        <Button
                          type="button"
                          onClick={handleCreate}
                          disabled={createMutation.isPending || updateMutation.isPending}
                          className="rounded-xl bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)] hover:bg-[var(--sidebar-primary)]/90 shadow-[0_4px_14px_color-mix(in_oklch,var(--sidebar-primary),transparent_65%)]"
                        >
                          {createMutation.isPending || updateMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
                          {createMutation.isPending || updateMutation.isPending ? t('projects.form.actions.saving') : t('projects.form.actions.save')}
                        </Button>
                      </div>
                    </div>
              </aside>
            </>
          ) : (
            <></>
          )}

          {activeTab === 'dashboard' && editingProject && (
            <div className="animate-tab-content h-full min-w-0">
              <ProjectDashboardTab project={editingProject} milestones={milestones} formatBudget={formatBudget} />
            </div>
          )}

          {activeTab === 'expenses' && editingProject && (
            <div className="animate-tab-content h-full min-w-0">
              <PlannedExpensesTab project={editingProject} canEdit={canEditPlannedExpenses} />
            </div>
          )}

          {activeTab === 'milestones' && (
            /* Milestones View */
            <MilestonesTab
              milestones={milestones}
              milestonesLoading={milestonesLoading}
              editingProject={editingProject}
              canEditProject={canEditProject}
              canManageInvoiceDetails={canManageInvoiceDetails}
              isAdmin={isAdmin}
              editingMilestoneId={editingMilestoneId}
              handleMilestoneSubmit={handleMilestoneSubmit}
              createMilestoneMutation={createMilestoneMutation}
              updateMilestoneMutation={updateMilestoneMutation}
              deleteMilestoneMutation={deleteMilestoneMutation}
              handleCloseDrawer={handleCloseDrawer}
              formatBudget={formatBudget}
              onBulkEdit={handleOpenBulkEdit}
              works={workTypes}
            />
          )}

          {activeTab === 'departments' && editingProject && (
            <ProjectDepartmentsTab
              projectId={editingProject.id}
              milestones={milestones}
              canEditProject={canEditProjectDepartments}
            />
          )}

          {activeTab === 'works' && editingProject && (
            <WorksTab
              projectId={editingProject.id}
              milestones={milestones}
              formatBudget={formatBudget}
              currency={editingProject.currency || 'PLN'}
              canEditProject={canEditWorks}
            />
          )}

          {activeTab === 'diary' && editingProject && !isContractor && <SiteDiaryTab projectId={editingProject.id} />}

          {activeTab === 'hours-plan' && editingProject && (
            <div className="animate-tab-content h-full min-w-0">
              <HoursPlanTab
                projectId={editingProject.id}
                works={workTypes}
                canEditProject={canEditProject}
              />
            </div>
          )}
        </div>
      </section>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm animate-fade-in">
          <div className="w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-2xl motion-safe:animate-[auth-rise_320ms_ease-out]">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
                <AlertTriangle size={20} />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-[var(--foreground)]">Usuń projekt</h4>
                <p className="text-xs text-[var(--muted-foreground)] leading-relaxed">
                  Czy na pewno chcesz usunąć ten projekt? Tej operacji nie można cofnąć.
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleteMutation.isPending}
              >
                Anuluj
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={deleteMutation.isPending}
                onClick={() => {
                  if (editingProject) {
                    deleteMutation.mutate(editingProject.id, {
                      onSettled: () => {
                        setShowDeleteConfirm(false)
                      },
                    })
                  }
                }}
              >
                {deleteMutation.isPending ? <Loader2 size={14} className="animate-spin mr-1.5" /> : null}
                Usuń
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Milestone Form Drawer */}
      <MilestoneFormDrawer
        isOpen={showMilestoneForm}
        onClose={handleCloseMilestoneDrawer}
        milestones={milestones}
        editingMilestoneId={isBulkEditMilestones ? null : editingMilestoneId}
        setEditingMilestoneId={setEditingMilestoneId}
        milestoneForm={milestoneForm}
        milestoneError={milestoneError}
        setMilestoneError={setMilestoneError}
        createMilestoneMutation={createMilestoneMutation}
        createMilestonesBatchMutation={createMilestonesBatchMutation}
        updateMilestoneMutation={updateMilestoneMutation}
        updateMilestonesBatchMutation={updateMilestonesBatchMutation}
        deleteMilestoneMutation={deleteMilestoneMutation}
        contractNetValue={editingProject?.contract_net_value ? Number(editingProject.contract_net_value) : 0}
        isBulkEdit={isBulkEditMilestones}
        projectId={editingProject?.id}
      />
    </>
  )
}
