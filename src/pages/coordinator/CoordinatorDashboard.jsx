import { Link } from 'react-router-dom'
import { AlertMessage } from '../../components/AlertMessage'
import { ChevronRightIcon } from '../../components/Icons'
import { useAuth } from '../../context/useAuth'
import { formatDecimalHours } from '../../lib/attendanceUtils'
import { useCoordinatorData } from '../../lib/useCoordinatorData'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

const ALERT_DOT_STYLES = {
  high: {
    dot: 'bg-error',
    text: 'text-error',
    card: 'border-error-border bg-error-tint',
  },
  medium: {
    dot: 'bg-accent',
    text: 'text-accent',
    card: 'border-rule bg-surface-subtle',
  },
  info: {
    dot: 'bg-ink-muted',
    text: 'text-ink-muted',
    card: 'border-rule bg-surface-subtle',
  },
}

export function CoordinatorDashboard() {
  useDocumentTitle('Coordinator Dashboard')

  const { profile } = useAuth()
  const {
    loading,
    loadError,
    totals,
    attentionAlerts,
    attendanceAnalytics,
    taskAnalytics,
    reportTotals,
    reload,
  } = useCoordinatorData()

  const coordinatorName = profile?.full_name?.trim() || 'SIP Coordinator'
  const topAlerts = attentionAlerts.slice(0, 3)

  const workspaceCards = [
    {
      to: '/coordinator/accounts',
      title: 'Account Management',
      description:
        'Create intern and supervisor accounts, configure required hours, and manage supervisor assignments.',
      meta: `${totals.totalInterns} ${totals.totalInterns === 1 ? 'intern' : 'interns'} · ${totals.totalSupervisors} ${totals.totalSupervisors === 1 ? 'supervisor' : 'supervisors'}`,
    },
    {
      to: '/coordinator/monitoring',
      title: 'Monitoring',
      description:
        'Operational overview of priority alerts, saved daily drafts, intern hours progress, and supervisor workload.',
      meta: `${totals.activeAlertsCount} active ${totals.activeAlertsCount === 1 ? 'alert' : 'alerts'} · ${totals.internsNeedingAttention} needing attention`,
    },
    {
      to: '/coordinator/submissions',
      title: 'Submissions & Reviews',
      description:
        'Search, filter, and inspect weekly attendance, accomplishments, drafts, and task records across all interns.',
      meta: `${reportTotals.total} total ${reportTotals.total === 1 ? 'record' : 'records'} · ${totals.totalPendingApprovals} pending review`,
    },
    {
      to: '/coordinator/reports',
      title: 'Reports & Analytics',
      description:
        'Analyze internship progress, compliance trends, task completion, and export filtered Excel or PDF reports.',
      meta:
        attendanceAnalytics.complianceRatePct !== null
          ? `${attendanceAnalytics.complianceRatePct.toFixed(1)}% weekly attendance compliance`
          : 'Charts & filtered exports',
    },
  ]

  return (
    <div className="max-w-5xl space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1
            id="main-content"
            tabIndex={-1}
            className="ledger-title text-[clamp(1.375rem,1.2rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
          >
            Welcome back, {coordinatorName}
          </h1>
          <p className="mt-1 max-w-[62ch] text-sm leading-[1.55] text-ink-muted">
            Oversee the Student Internship Program across accounts, daily
            monitoring, submission records, and program-wide analytics.
          </p>
        </div>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <Link
            to="/coordinator/monitoring"
            className="inline-flex min-h-10 items-center justify-center rounded-[10px] border border-input-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle"
          >
            Open Monitoring
          </Link>
          <Link
            to="/coordinator/accounts"
            className="inline-flex min-h-10 items-center justify-center rounded-[10px] bg-accent-solid px-4 text-sm font-medium text-on-accent hover:bg-accent-solid-hover"
          >
            Manage Accounts
          </Link>
        </div>
      </header>

      {loadError ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <AlertMessage
              message={`Could not load program summary: ${loadError}`}
              variant="error"
            />
          </div>
          <button
            type="button"
            onClick={reload}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-[10px] border border-rule bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="intern-card flex items-center gap-3 px-5 py-14 text-sm text-ink-muted">
          <progress
            aria-label="Loading coordinator overview"
            className="loading-spinner"
          />
          <span>Loading program overview…</span>
        </div>
      ) : (
        <>
          {/* Mobile Summary + Direct Actions + Hairline Modules (< md) */}
          <div className="space-y-5 md:hidden">
            <section
              aria-label="Program overview"
              className="rounded-[12px] border border-rule bg-surface-subtle p-4 space-y-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">
                  Program overview
                </span>
                <Link
                  to="/coordinator/monitoring"
                  className="text-xs font-medium text-accent hover:text-accent-hover"
                >
                  Open Monitor →
                </Link>
              </div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight tabular-nums text-ink">
                  {formatDecimalHours(totals.totalApprovedMinutes)}
                </span>
                <span className="text-xs tabular-nums text-ink-muted">
                  approved · {totals.avgProgressPct.toFixed(1)}% avg
                </span>
              </div>
              <dl className="grid grid-cols-3 gap-2 border-t border-rule pt-3">
                <div>
                  <dt className="text-xs text-ink-muted">Interns</dt>
                  <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                    {totals.totalInterns}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Pending</dt>
                  <dd className="mt-0.5 text-sm font-semibold tabular-nums text-accent">
                    {totals.totalPendingApprovals}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-ink-muted">Alerts</dt>
                  <dd
                    className={`mt-0.5 text-sm font-semibold tabular-nums ${
                      totals.activeAlertsCount > 0 ? 'text-error' : 'text-ink'
                    }`}
                  >
                    {totals.activeAlertsCount}
                  </dd>
                </div>
              </dl>
            </section>

            <div className="grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2">
              <Link
                to="/coordinator/monitoring"
                className="inline-flex min-h-11 items-center justify-center rounded-[10px] bg-accent-solid px-4 text-sm font-medium text-on-accent hover:bg-accent-solid-hover"
              >
                Monitoring ({totals.activeAlertsCount})
              </Link>
              <Link
                to="/coordinator/accounts"
                className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-input-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle"
              >
                Manage accounts
              </Link>
            </div>

            <section aria-labelledby="mobile-alerts-heading" className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  id="mobile-alerts-heading"
                  className="text-sm font-semibold text-ink"
                >
                  Priority alerts
                </h2>
                <Link
                  to="/coordinator/monitoring"
                  className="text-xs font-medium text-accent"
                >
                  View all →
                </Link>
              </div>
              {topAlerts.length === 0 ? (
                <p className="rounded-[10px] border border-rule bg-surface-subtle px-4 py-4 text-xs text-ink-muted">
                  No urgent alerts right now. All active interns are on track.
                </p>
              ) : (
                <div className="space-y-2">
                  {topAlerts.map((alert) => {
                    const style =
                      ALERT_DOT_STYLES[alert.severity] ?? ALERT_DOT_STYLES.info
                    return (
                      <article
                        key={alert.id}
                        className={`rounded-[10px] border p-3 space-y-1 ${style.card}`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-semibold ${style.text}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`size-1.5 shrink-0 rounded-full ${style.dot}`}
                            />
                            <span>{alert.categoryLabel}</span>
                          </span>
                          <span className="text-xs tabular-nums text-ink-muted">
                            {alert.relevantDate}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-ink">
                          {alert.internName}
                        </p>
                        <p className="text-xs leading-relaxed text-ink-muted">
                          {alert.reason}
                        </p>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            <section aria-label="Coordinator modules" className="space-y-1.5">
              <h2 className="text-sm font-semibold text-ink">
                Coordinator modules
              </h2>
              <div className="divide-y divide-rule border-y border-rule">
                {workspaceCards.map((card) => (
                  <Link
                    key={card.to}
                    to={card.to}
                    className="flex min-h-12 items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">
                        {card.title}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">
                        {card.meta}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-accent">
                      <span>Open</span>
                      <ChevronRightIcon className="size-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          </div>

          {/* Desktop Metrics Strip + 2x2 Workspace Cards + Priority Alerts (md+) */}
          <div className="hidden space-y-6 md:block">
            <section
              aria-label="Program key metrics"
              className="dashboard-metric-wrap intern-card overflow-hidden"
            >
              <dl className="dashboard-metric-grid">
                <div className="dashboard-metric-cell">
                  <dt className="text-xs font-medium text-ink-muted">
                    Total Active Interns
                  </dt>
                  <dd className="text-xl font-semibold tabular-nums text-ink">
                    {totals.totalInterns}
                  </dd>
                  <dd className="text-xs tabular-nums text-ink-muted">
                    {totals.totalSupervisors}{' '}
                    {totals.totalSupervisors === 1
                      ? 'supervisor'
                      : 'supervisors'}{' '}
                    registered
                  </dd>
                </div>
                <div className="dashboard-metric-cell">
                  <dt className="text-xs font-medium text-ink-muted">
                    Pending Supervisor Reviews
                  </dt>
                  <dd className="text-xl font-semibold tabular-nums text-accent">
                    {totals.totalPendingApprovals}
                  </dd>
                  <dd className="text-xs text-ink-muted">
                    Submitted records awaiting review
                  </dd>
                </div>
                <div className="dashboard-metric-cell">
                  <dt className="text-xs font-medium text-ink-muted">
                    Interns Needing Attention
                  </dt>
                  <dd
                    className={`text-xl font-semibold tabular-nums ${
                      totals.internsNeedingAttention > 0
                        ? 'text-error'
                        : 'text-ink'
                    }`}
                  >
                    {totals.internsNeedingAttention}
                  </dd>
                  <dd className="text-xs tabular-nums text-ink-muted">
                    {totals.activeAlertsCount} active{' '}
                    {totals.activeAlertsCount === 1 ? 'alert' : 'alerts'}
                  </dd>
                </div>
                <div className="dashboard-metric-cell">
                  <dt className="text-xs font-medium text-ink-muted">
                    Total Approved Hours
                  </dt>
                  <dd className="text-xl font-semibold tabular-nums text-ink">
                    {formatDecimalHours(totals.totalApprovedMinutes)}
                  </dd>
                  <dd className="text-xs tabular-nums text-ink-muted">
                    {totals.avgProgressPct.toFixed(1)}% avg completion
                  </dd>
                </div>
              </dl>
            </section>

            <section
              aria-labelledby="coordinator-modules-heading"
              className="space-y-3"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  id="coordinator-modules-heading"
                  className="text-sm font-semibold text-ink"
                >
                  Coordinator Workspace
                </h2>
                <span className="text-xs text-ink-muted">
                  Organized by responsibility
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4">
                {workspaceCards.map((card) => (
                  <Link
                    key={card.to}
                    to={card.to}
                    className="intern-card group flex flex-col justify-between gap-3 p-5 transition-colors hover:border-accent/45 hover:bg-surface-subtle/50"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink group-hover:text-accent">
                          {card.title}
                        </span>
                        <span
                          aria-hidden="true"
                          className="text-xs font-medium text-accent"
                        >
                          Open →
                        </span>
                      </div>
                      <p className="text-xs leading-[1.6] text-ink-muted">
                        {card.description}
                      </p>
                    </div>
                    <p className="border-t border-rule pt-3 text-xs font-medium tabular-nums text-ink">
                      {card.meta}
                    </p>
                  </Link>
                ))}
              </div>
            </section>

            <section
              aria-labelledby="dashboard-attention-heading"
              className="intern-card overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div>
                  <h2
                    id="dashboard-attention-heading"
                    className="text-sm font-semibold text-ink"
                  >
                    Priority Alerts Snapshot
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Most urgent program exceptions requiring follow-up
                  </p>
                </div>
                <Link
                  to="/coordinator/monitoring"
                  className="text-xs font-medium text-accent underline-offset-4 hover:underline"
                >
                  View all in Monitoring →
                </Link>
              </div>

              {topAlerts.length === 0 ? (
                <div className="px-5 py-6 text-sm text-ink-muted">
                  No urgent alerts right now. All active interns are on track
                  with their submissions and assignments.
                </div>
              ) : (
                <ul className="divide-y divide-rule">
                  {topAlerts.map((alert) => {
                    const style =
                      ALERT_DOT_STYLES[alert.severity] ?? ALERT_DOT_STYLES.info
                    return (
                      <li
                        key={alert.id}
                        className="flex items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${style.text}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`size-1.5 shrink-0 rounded-full ${style.dot}`}
                              />
                              <span>{alert.categoryLabel}</span>
                            </span>
                            <span aria-hidden="true" className="text-ink-muted">
                              ·
                            </span>
                            <span className="text-sm font-medium text-ink">
                              {alert.internName}
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted">
                            {alert.reason}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs tabular-nums text-ink-muted">
                          {alert.relevantDate}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule bg-surface-subtle/60 px-5 py-3 text-xs tabular-nums text-ink-muted">
                <span>
                  Task completion rate:{' '}
                  <strong className="font-semibold text-ink">
                    {taskAnalytics.completionRatePct !== null
                      ? `${taskAnalytics.completionRatePct.toFixed(1)}%`
                      : '—'}
                  </strong>
                </span>
                <span>
                  Average supervisor review time:{' '}
                  <strong className="font-semibold text-ink">
                    {totals.overallAvgTurnaroundLabel}
                  </strong>
                </span>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
