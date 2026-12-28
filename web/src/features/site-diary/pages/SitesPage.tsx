import { SitesOverviewPanel } from '@/features/site-diary/components/SitesOverviewPanel'

/** Menu «Budowy» of the operational director: how all running sites are doing */
export function SitesPage() {
  return (
    <section className="p-3">
      <div className="mb-3 animate-fade-in">
        <h2 className="mt-1 text-xl font-extrabold tracking-tight bg-gradient-to-r from-[var(--foreground)] to-[var(--muted-foreground)] bg-clip-text text-transparent">
          Budowy
        </h2>
      </div>
      <SitesOverviewPanel />
    </section>
  )
}
