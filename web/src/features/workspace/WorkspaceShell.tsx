import { Bell, CircleUserRound, LogOut, Menu, Moon, Sun, X, MoreVertical, Building2 } from 'lucide-react'
import { useMemo, useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { workspaceNavigation } from '@/features/workspace/config/navigation'
import { WorkspaceContent } from '@/features/workspace/pages/WorkspaceContent'
import type { WorkspaceSection } from '@/features/workspace/types'
import type { ThemeMode, ThemePreset, UserProfile } from '@/types/auth'
import { BugReporter } from '@/components/BugReporter'

type WorkspaceShellProps = {
  onLogout: () => void
  theme: ThemeMode
  themePreset: ThemePreset
  onThemePresetChange: (preset: ThemePreset) => void
  onToggleTheme: () => void
  profile: UserProfile | null
}

function titleForSection(section: string): string {
  const item = workspaceNavigation.find((entry) => entry.key === section)
  return item?.label ?? 'Projekty'
}

export function WorkspaceShell({ onLogout, theme, themePreset, onThemePresetChange, onToggleTheme, profile }: WorkspaceShellProps) {
  const { t, i18n } = useTranslation()
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false)
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const location = useLocation()

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false)
      }
    }
    if (isProfileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [isProfileMenuOpen])
  
  const activeSection = useMemo(() => {
    const path = location.pathname.split('/')[1]
    return (path || 'projects') as WorkspaceSection
  }, [location.pathname])

  const isAdmin = useMemo(() => {
    const role = (profile?.role ?? '').toLowerCase()
    const roles = (profile?.roles ?? []).map((entry) => entry.toLowerCase())
    return role === 'admin' || role === 'administrator' || roles.includes('admin') || roles.includes('administrator')
  }, [profile?.role, profile?.roles])

  const isAdminOrDirector = useMemo(() => {
    const role = (profile?.role ?? '').toLowerCase()
    const roles = (profile?.roles ?? []).map((entry) => entry.toLowerCase())
    const isDirector = role === 'operational_director' || roles.includes('operational_director')
    return isAdmin || isDirector
  }, [profile?.role, profile?.roles, isAdmin])

  const isProjectManager = useMemo(() => {
    const role = (profile?.role ?? '').toLowerCase()
    const roles = (profile?.roles ?? []).map((entry) => entry.toLowerCase())
    return role === 'project_manager' || roles.includes('project_manager')
  }, [profile?.role, profile?.roles])

  const isFinancialDirector = useMemo(() => {
    const role = (profile?.role ?? '').toLowerCase()
    const roles = (profile?.roles ?? []).map((entry) => entry.toLowerCase())
    return role === 'financial_director' || roles.includes('financial_director')
  }, [profile?.role, profile?.roles])

  const canViewUsers = isAdminOrDirector || isFinancialDirector
  const canViewDepartments = isAdminOrDirector || isProjectManager
  const isContractor = useMemo(() => {
    const role = (profile?.role ?? '').toLowerCase()
    const roles = (profile?.roles ?? []).map((entry) => entry.toLowerCase())
    return (role === 'contractor' || roles.includes('contractor')) && !isAdmin && !isAdminOrDirector && !isProjectManager
  }, [profile?.role, profile?.roles, isAdmin, isAdminOrDirector, isProjectManager])

  const navigationItems = useMemo(
    () =>
      workspaceNavigation.filter((item) => {
        if (item.key === 'users') return canViewUsers
        if (item.key === 'contractors') return isAdminOrDirector || isFinancialDirector || isProjectManager
        if (item.key === 'departments') return canViewDepartments
        // Diaries of all sites and the base check list: operational director (and admin)
        if (item.key === 'sites') return isAdminOrDirector
        if (isContractor && item.key === 'works') return false
        return true
      }),
    [canViewUsers, isAdminOrDirector, isFinancialDirector, isProjectManager, canViewDepartments, isContractor],
  )

  const profileName = useMemo(
    () => [profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || t('workspace.userFallback'),
    [profile?.firstName, profile?.lastName, t],
  )

  const SidebarContent = (
    <>
      <div className="shrink-0 h-14 border-b border-[var(--sidebar-border)] px-4 py-2.5">
        <p className="text-xs font-medium uppercase tracking-widest text-[var(--muted-foreground)]">ERP</p>
        <h1 className="text-lg font-semibold leading-tight">{t('workspace.brand')}</h1>
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto custom-scrollbar p-2.5">
        {navigationItems.map(({ key, label, icon: Icon }) => {
          return (
            <NavLink
              key={key}
              to={`/${key}`}
              onClick={() => setIsMobileSidebarOpen(false)}
              className={({ isActive }) =>
                [
                  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors',
                  isActive || (key === 'projects' && activeSection === 'projects')
                    ? 'bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)]'
                    : 'text-[var(--sidebar-foreground)] hover:bg-[var(--sidebar-accent)] hover:text-[var(--sidebar-accent-foreground)]',
                ].join(' ')
              }
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          )
        })}
      </nav>

      <div className="shrink-0 border-t border-[var(--sidebar-border)] p-3 relative" ref={profileMenuRef}>
        {isProfileMenuOpen && (
          <div className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-2 shadow-lg animate-in fade-in zoom-in-95 duration-100 z-50">
            <div className="flex flex-col gap-1 mb-2 px-2 pb-2 border-b border-[var(--border)]">
              <p className="text-sm font-semibold text-[var(--foreground)]">{profileName}</p>
              <p className="text-xs text-[var(--muted-foreground)]">{profile?.email}</p>
              {isContractor && profile?.contractor_name && (
                <div className="flex items-center gap-1.5 mt-1 text-xs font-medium text-amber-500 bg-amber-500/10 px-2 py-1 rounded-md w-fit">
                  <Building2 size={12} />
                  <span>{profile.contractor_name}</span>
                </div>
              )}
            </div>
            <button
              onClick={() => {
                setIsMobileSidebarOpen(false)
                setIsProfileMenuOpen(false)
                onLogout()
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
            >
              <LogOut size={16} />
              <span>{t('workspace.logout')}</span>
            </button>
          </div>
        )}
        
        <button
          onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
          className="flex w-full items-center justify-between gap-2 rounded-xl p-1.5 transition-colors hover:bg-[var(--sidebar-accent)]/50 group text-left"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--sidebar-primary)] text-[var(--sidebar-primary-foreground)] shadow-sm">
              <CircleUserRound size={16} />
            </div>
            <div className="min-w-0 leading-tight flex-1">
              <p className="truncate text-sm font-bold text-[var(--sidebar-foreground)]">{profileName}</p>
              {isContractor && profile?.contractor_name ? (
                <p className="truncate text-xs font-medium text-amber-500">{profile.contractor_name}</p>
              ) : (
                <p className="truncate text-xs text-[var(--muted-foreground)]">{t('workspace.viewProfile', 'Mój profil')}</p>
              )}
            </div>
          </div>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted-foreground)] group-hover:text-[var(--foreground)] transition-colors">
            <MoreVertical size={16} />
          </div>
        </button>
      </div>
    </>
  )

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <div className="mx-auto grid min-h-screen w-full max-w-[1600px] grid-cols-1 bg-[var(--background)] md:grid-cols-[250px_1fr] md:border-x md:border-[var(--border)] shadow-sm">
        {isMobileSidebarOpen ? (
          <div className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden" onClick={() => setIsMobileSidebarOpen(false)} />
        ) : null}

        <aside
          className={[
            'fixed inset-y-0 left-0 z-50 flex w-[88vw] max-w-[300px] flex-col overflow-hidden border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] shadow-xl transition-transform md:hidden',
            isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full',
          ].join(' ')}
        >
          <div className="flex h-14 items-center justify-end border-b border-[var(--sidebar-border)] px-4 py-2.5">
            <Button size="icon-sm" variant="outline" onClick={() => setIsMobileSidebarOpen(false)} aria-label={t('workspace.closeMenu')}>
              <X size={16} />
            </Button>
          </div>
          {SidebarContent}
        </aside>

        <aside className="hidden h-screen border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] md:sticky md:top-0 md:flex md:flex-col">
          {SidebarContent}
        </aside>

        <main className="flex min-h-screen flex-col min-w-0">
          <header className="sticky top-0 z-10 flex shrink-0 h-14 items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-3 backdrop-blur md:px-4">
            <div className="flex items-center gap-3">
              <Button size="icon-sm" variant="outline" className="md:hidden" onClick={() => setIsMobileSidebarOpen(true)}>
                <Menu size={16} />
              </Button>
              <h2 className="text-base font-semibold truncate">{titleForSection(activeSection)}</h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t('workspace.language.switchToPolish')}
                title={t('workspace.language.switchToPolish')}
                onClick={() => {
                  void i18n.changeLanguage('pl')
                }}
                className="group inline-flex h-8 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--background)]/70 px-2.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--sidebar-primary)] hover:bg-[var(--sidebar-accent)]"
              >
                <span className="relative inline-block h-3.5 w-5 overflow-hidden rounded-[3px] border border-black/10 shadow-sm">
                  <span className="absolute inset-x-0 top-0 h-1/2 bg-white" />
                  <span className="absolute inset-x-0 bottom-0 h-1/2 bg-[#dc143c]" />
                </span>
                <span className="leading-none">PL</span>
              </button>

              <Button variant="outline" size="icon-sm" aria-label={t('workspace.notifications')}>
                <Bell size={16} />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t('workspace.toggleTheme')}
                onClick={onToggleTheme}
                title={theme === 'dark' ? t('workspace.switchToLight') : t('workspace.switchToDark')}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              </Button>
            </div>
          </header>

          <WorkspaceContent
            isAdmin={isAdmin}
            profile={profile}
            theme={theme}
            themePreset={themePreset}
            onThemePresetChange={onThemePresetChange}
          />
        </main>
      </div>
      <BugReporter profile={profile} />
    </div>
  )
}
