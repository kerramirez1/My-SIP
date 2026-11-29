import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertMessage } from '../../components/AlertMessage'
import { SubmissionDialog } from '../../components/SubmissionDialog'
import { useAuth } from '../../context/useAuth'
import { formatDecimalHours } from '../../lib/attendanceUtils'
import { logSubmissionDeletion } from '../../lib/submissionDeletionLog'
import { supabase } from '../../lib/supabaseClient'
import { useCoordinatorData } from '../../lib/useCoordinatorData'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { formatCalendarDate, getTodayIsoDate } from '../../lib/weekUtils'
import {
  CoordinatorStatusPill,
  DeleteRecordDialog,
  InternDetailDialog,
  SubmissionDetailDialog,
  SupervisorDetailDialog,
} from './CoordinatorMonitoringDialogs'

const SEVERITY_DOT_META = {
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

const WEEKLY_PROGRESS_DOT_META = {
  approved: {
    label: 'Approved',
    dot: 'bg-success',
    text: 'text-success',
  },
  submitted: {
    label: 'Submitted · Pending review',
    dot: 'bg-accent',
    text: 'text-accent',
  },
  in_progress_draft: {
    label: 'Saved – Not Yet Submitted',
    dot: 'bg-accent',
    text: 'text-accent',
  },
  returned: {
    label: 'Needs revision',
    dot: 'bg-error',
    text: 'text-error',
  },
  not_started: {
    label: 'No entries yet',
    dot: 'bg-ink-muted',
    text: 'text-ink-muted',
  },
}

const MAX_OVERVIEW_ALERTS = 5
const MAX_RECENT_SUBMISSIONS = 5

function WeeklyProgressStatus({ stateKey }) {
  const meta =
    WEEKLY_PROGRESS_DOT_META[stateKey] ?? WEEKLY_PROGRESS_DOT_META.not_started
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium ${meta.text}`}
    >
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${meta.dot}`} />
      <span>{meta.label}</span>
    </span>
  )
}

export function CoordinatorMonitoringPage() {
  useDocumentTitle('Monitoring')

  const { profile } = useAuth()
  const navigate = useNavigate()
  const todayIso = getTodayIsoDate()

  const {
    loading,
    loadError,
    internProgressRows,
    attentionAlerts,
    supervisorWorkload,
    allSubmissions,
    savedDailyActivityItems,
    weeklyAccomplishmentProgress,
    totals,
    reload,
  } = useCoordinatorData()

  const [mobileTab, setMobileTab] = useState('alerts')
  const [selectedIntern, setSelectedIntern] = useState(null)
  const [selectedSupervisor, setSelectedSupervisor] = useState(null)
  const [selectedSubmission, setSelectedSubmission] = useState(null)
  const [allAlertsOpen, setAllAlertsOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [actionBanner, setActionBanner] = useState('')

  const priorityAlerts = useMemo(
    () => attentionAlerts.slice(0, MAX_OVERVIEW_ALERTS),
    [attentionAlerts],
  )

  const recentSubmissions = useMemo(
    () => allSubmissions.slice(0, MAX_RECENT_SUBMISSIONS),
    [allSubmissions],
  )

  function handleAlertAction(alert) {
    if (alert.actionType === 'view-record' && alert.recordItem) {
      setAllAlertsOpen(false)
      setSelectedSubmission(alert.recordItem)
      return
    }
    const foundIntern = internProgressRows.find((i) => i.id === alert.internId)
    if (foundIntern) {
      setAllAlertsOpen(false)
      setSelectedIntern(foundIntern)
    }
  }

  function handleFilterToIntern(internId) {
    navigate(`/coordinator/submissions?intern=${encodeURIComponent(internId)}`)
  }

  function handleFilterBySupervisor(supervisorId) {
    navigate(
      `/coordinator/submissions?supervisor=${encodeURIComponent(supervisorId)}`,
    )
  }

  async function handleConfirmDelete(adminReason) {
    if (
      !supabase ||
      !profile ||
      !deleteTarget ||
      deleteTarget.status === 'approved'
    )
      return

    setDeleting(true)
    setDeleteError('')

    const { error: logError } = await logSubmissionDeletion({
      supabase,
      coordinatorProfile: profile,
      deleteTarget,
      reason: adminReason,
    })

    if (logError) {
      setDeleting(false)
      setDeleteError(
        `Could not remove record: the removal was not recorded (${logError.message})`,
      )
      return
    }

    const { error } = await supabase
      .from(deleteTarget.tableName)
      .delete()
      .eq('id', deleteTarget.id)

    setDeleting(false)

    if (error) {
      setDeleteError(`Could not remove record: ${error.message}`)
      return
    }

    const attachmentPath =
      deleteTarget.tableName === 'accomplishments'
        ? deleteTarget.row?.attachment_url
        : deleteTarget.tableName === 'tasks'
          ? deleteTarget.row?.submission_attachment_url
          : null

    if (attachmentPath) {
      try {
        await supabase.storage.from('attachments').remove([attachmentPath])
      } catch {
        // Ignored — orphan cleanup is secondary to the successful delete.
      }
    }

    const removedLabel = `${deleteTarget.typeLabel} record for ${deleteTarget.internName}`
    setDeleteTarget(null)
    setSelectedSubmission(null)
    setActionBanner(
      `Removed ${removedLabel}. Administrative reason: ${adminReason}`,
    )
    reload()
  }

  const mobileSubTabs = [
    { key: 'alerts', label: `Alerts (${attentionAlerts.length})` },
    { key: 'weekly', label: `Weekly logs (${internProgressRows.length})` },
    { key: 'interns', label: `Interns (${internProgressRows.length})` },
    { key: 'supervisors', label: `Supervisors (${supervisorWorkload.length})` },
    { key: 'recent', label: `Recent (${recentSubmissions.length})` },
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
            Monitoring
          </h1>
          <p className="mt-1 max-w-[62ch] text-sm leading-[1.55] text-ink-muted">
            Operational overview of active interns, priority alerts, saved weekly
            drafts, and supervisor workload.
          </p>
        </div>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <Link
            to="/coordinator/submissions"
            className="inline-flex min-h-10 items-center justify-center rounded-[10px] border border-input-border bg-surface px-3.5 text-xs font-medium text-ink hover:bg-surface-subtle"
          >
            Submissions &amp; Reviews
          </Link>
          <Link
            to="/coordinator/reports"
            className="inline-flex min-h-10 items-center justify-center rounded-[10px] bg-accent-solid px-3.5 text-xs font-medium text-on-accent hover:bg-accent-solid-hover"
          >
            Reports &amp; Analytics
          </Link>
        </div>
      </header>

      {actionBanner ? (
        <AlertMessage message={actionBanner} variant="success" />
      ) : null}

      {loadError ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <AlertMessage
              message={`Could not load monitoring data: ${loadError}`}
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
            aria-label="Loading monitoring overview"
            className="loading-spinner"
          />
          <span>Loading monitoring overview…</span>
        </div>
      ) : (
        <>
          {/* MOBILE SUB-TABBED MONITORING VIEW (< md) */}
          <div className="space-y-4 md:hidden">
            <nav
              aria-label="Monitoring sections"
              className="-mx-1 flex items-center gap-4 overflow-x-auto border-b border-rule px-1"
            >
              {mobileSubTabs.map((tab) => {
                const active = mobileTab === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMobileTab(tab.key)}
                    className={`relative -mb-px inline-flex min-h-10 shrink-0 items-center whitespace-nowrap border-b-2 px-0.5 pb-2.5 text-xs transition-colors ${
                      active
                        ? 'border-accent font-semibold text-accent'
                        : 'border-transparent font-medium text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </nav>

            {mobileTab === 'alerts' ? (
              <div className="space-y-2.5">
                {attentionAlerts.length === 0 ? (
                  <p className="rounded-[12px] border border-rule bg-surface-subtle px-4 py-6 text-xs text-ink-muted">
                    All active interns are on track with weekly logs, assigned
                    tasks, and supervisor assignments.
                  </p>
                ) : (
                  attentionAlerts.map((alert) => {
                    const style =
                      SEVERITY_DOT_META[alert.severity] ??
                      SEVERITY_DOT_META.info
                    return (
                      <article
                        key={alert.id}
                        className={`rounded-[10px] border p-3.5 space-y-2 ${style.card}`}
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
                          {alert.studentIdNo ? ` (${alert.studentIdNo})` : ''}
                        </p>
                        <p className="text-xs leading-relaxed text-ink-muted">
                          {alert.reason}
                        </p>
                        <button
                          type="button"
                          onClick={() => handleAlertAction(alert)}
                          className="inline-flex min-h-9 w-full items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                        >
                          {alert.actionLabel}
                        </button>
                      </article>
                    )
                  })
                )}
              </div>
            ) : mobileTab === 'weekly' ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                  <span>
                    Week:{' '}
                    <strong className="font-medium text-ink">
                      {weeklyAccomplishmentProgress.currentWeekLabel || '—'}
                    </strong>
                  </span>
                  {savedDailyActivityItems.length > 0 ? (
                    <Link
                      to="/coordinator/submissions?tab=accomplishments&status=saved_not_submitted"
                      className="font-medium text-accent"
                    >
                      View saved drafts ({savedDailyActivityItems.length}) →
                    </Link>
                  ) : null}
                </div>
                {internProgressRows.length === 0 ? (
                  <p className="text-xs text-ink-muted">
                    No active intern records to track this week.
                  </p>
                ) : (
                  <div className="divide-y divide-rule border-y border-rule">
                    {internProgressRows.map((intern) => {
                      const focusRecord =
                        intern.latestSavedDraftItem ||
                        intern.latestCurrentWeekAccomplishment
                      return (
                        <article key={intern.id} className="space-y-2 py-3.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-sm font-semibold text-ink">
                              {intern.full_name}
                            </p>
                            <span className="text-xs text-ink-muted">
                              {intern.supervisorName}
                            </span>
                          </div>
                          <WeeklyProgressStatus
                            stateKey={intern.currentWeekAccomplishmentState}
                          />
                          <p className="text-xs text-ink-muted">
                            {intern.currentWeekDraftCount > 0
                              ? `${intern.currentWeekDraftCount} saved daily ${intern.currentWeekDraftCount === 1 ? 'entry' : 'entries'} (not yet submitted)`
                              : intern.currentWeekTotalAccomplishments > 0
                                ? `${intern.currentWeekTotalAccomplishments} daily ${intern.currentWeekTotalAccomplishments === 1 ? 'entry submitted' : 'entries submitted'}`
                                : 'No daily entries logged this week'}
                          </p>
                          <div className="pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                focusRecord
                                  ? setSelectedSubmission(focusRecord)
                                  : setSelectedIntern(intern)
                              }
                              className="text-xs font-medium text-accent"
                            >
                              {focusRecord ? 'Inspect record →' : 'View profile →'}
                            </button>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </div>
            ) : mobileTab === 'interns' ? (
              internProgressRows.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No intern accounts registered yet.
                </p>
              ) : (
                <div className="divide-y divide-rule border-y border-rule">
                  {internProgressRows.map((intern) => (
                    <article key={intern.id} className="space-y-2 py-3.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {intern.full_name}
                          </p>
                          <p className="truncate text-xs text-ink-muted">
                            {intern.company_name || '—'} ·{' '}
                            {intern.supervisorName}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">
                          {intern.progressPct.toFixed(1)}%
                        </span>
                      </div>
                      <progress
                        value={intern.approvedHours}
                        max={intern.requiredHours}
                        aria-label={`Progress for ${intern.full_name}`}
                        className={`internship-progress${intern.isComplete ? ' is-complete' : ''}`}
                      />
                      <div className="flex items-center justify-between text-xs tabular-nums">
                        <span className="text-ink-muted">
                          {formatDecimalHours(intern.approvedMinutes)} /{' '}
                          {intern.requiredHours} hrs · {intern.pendingCount}{' '}
                          pending
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedIntern(intern)}
                          className="font-medium text-accent"
                        >
                          Inspect →
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )
            ) : mobileTab === 'supervisors' ? (
              supervisorWorkload.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  No supervisors registered yet.
                </p>
              ) : (
                <div className="divide-y divide-rule border-y border-rule">
                  {supervisorWorkload.map((sup) => (
                    <article key={sup.id} className="space-y-1.5 py-3.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">
                            {sup.full_name}
                          </p>
                          {sup.company_name ? (
                            <p className="truncate text-xs text-ink-muted">
                              {sup.company_name}
                            </p>
                          ) : null}
                        </div>
                        <span
                          className={`shrink-0 text-xs font-medium tabular-nums ${
                            sup.pendingReviews > 0
                              ? 'text-accent'
                              : 'text-ink-muted'
                          }`}
                        >
                          {sup.pendingReviews} pending
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs tabular-nums text-ink-muted">
                        <span>
                          {sup.assignedInternsCount} interns ·{' '}
                          {sup.approvedSubmissions} approved · Avg{' '}
                          {sup.avgReviewTurnaroundLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedSupervisor(sup)}
                          className="shrink-0 font-medium text-accent"
                        >
                          View →
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )
            ) : recentSubmissions.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No submissions recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-rule border-y border-rule">
                {recentSubmissions.map((item) => (
                  <article key={item.key} className="space-y-1.5 py-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">
                        {item.internName}
                      </p>
                      <CoordinatorStatusPill
                        statusKey={item.displayStatusKey}
                        compact
                      />
                    </div>
                    <p className="text-xs font-medium text-ink">
                      {item.typeLabel} · {item.titleSummary}
                    </p>
                    <div className="flex items-center justify-between text-xs text-ink-muted">
                      <span>
                        {item.submissionDateIso
                          ? formatCalendarDate(item.submissionDateIso)
                          : 'Not submitted'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedSubmission(item)}
                        className="font-medium text-accent"
                      >
                        View →
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* DESKTOP MONITORING LEDGER (md+) */}
          <div className="hidden space-y-6 md:block">
            <section
              aria-label="Monitoring overview statistics"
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
                    {totals.avgProgressPct.toFixed(1)}% avg completion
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
                    {totals.activeAlertsCount} priority{' '}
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
                  <dd className="text-xs text-ink-muted">
                    Approved attendance logs only
                  </dd>
                </div>
              </dl>
            </section>

            {/* Needs Attention Center */}
            <section
              aria-labelledby="needs-attention-heading"
              className="intern-card overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div>
                  <h2
                    id="needs-attention-heading"
                    className="text-sm font-semibold text-ink"
                  >
                    Needs Attention Center
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Up to five highest-priority compliance and review alerts
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs tabular-nums text-ink-muted">
                    Showing {priorityAlerts.length} of {attentionAlerts.length}{' '}
                    {attentionAlerts.length === 1 ? 'alert' : 'alerts'}
                  </span>
                  {attentionAlerts.length > MAX_OVERVIEW_ALERTS ? (
                    <button
                      type="button"
                      onClick={() => setAllAlertsOpen(true)}
                      className="inline-flex min-h-8 items-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-accent hover:bg-surface-subtle"
                    >
                      View All ({attentionAlerts.length})
                    </button>
                  ) : attentionAlerts.length > 0 ? (
                    <Link
                      to="/coordinator/submissions"
                      className="text-xs font-medium text-accent underline-offset-4 hover:underline"
                    >
                      View All in Submissions →
                    </Link>
                  ) : null}
                </div>
              </div>

              {priorityAlerts.length === 0 ? (
                <div className="px-5 py-8 text-sm text-ink-muted">
                  All active interns are on track with weekly logs, assigned
                  tasks, and supervisor assignments.
                </div>
              ) : (
                <ul className="divide-y divide-rule">
                  {priorityAlerts.map((alert) => {
                    const style =
                      SEVERITY_DOT_META[alert.severity] ??
                      SEVERITY_DOT_META.info
                    return (
                      <li
                        key={alert.id}
                        className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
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
                            {alert.studentIdNo ? (
                              <span className="text-xs tabular-nums text-ink-muted">
                                ({alert.studentIdNo})
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-ink-muted">
                            {alert.reason}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-3">
                          <span className="text-xs tabular-nums text-ink-muted">
                            {alert.relevantDate}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAlertAction(alert)}
                            className="inline-flex min-h-8 items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                          >
                            {alert.actionLabel}
                          </button>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* Intern Progress Table */}
            <section
              aria-labelledby="intern-progress-heading"
              className="intern-card overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div>
                  <h2
                    id="intern-progress-heading"
                    className="text-sm font-semibold text-ink"
                  >
                    Intern Progress
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Essential hours progress and pending approvals per intern
                  </p>
                </div>
                <Link
                  to="/coordinator/reports"
                  className="text-xs font-medium text-accent underline-offset-4 hover:underline"
                >
                  Progress analytics &amp; exports →
                </Link>
              </div>

              {internProgressRows.length === 0 ? (
                <div className="px-5 py-10 text-sm text-ink-muted">
                  No intern accounts registered yet. Create intern accounts in{' '}
                  <Link
                    to="/coordinator/accounts"
                    className="font-medium text-accent underline underline-offset-4"
                  >
                    Account Management
                  </Link>
                  .
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="intern-progress-heading"
                  className="table-wrapper"
                >
                  <table className="submission-table is-compact">
                    <caption className="visually-hidden">
                      Simplified intern hours progress overview
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Intern</th>
                        <th scope="col">Host Organization / Institution</th>
                        <th scope="col">Supervisor</th>
                        <th scope="col" className="w-48">
                          Approved Hours &amp; Progress
                        </th>
                        <th scope="col" className="col-num w-24">
                          Pending
                        </th>
                        <th scope="col" className="col-action w-24">
                          Details
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {internProgressRows.map((intern) => (
                        <tr key={intern.id}>
                          <th scope="row">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {intern.full_name}
                              </p>
                              <p className="mt-0.5 text-xs font-normal tabular-nums text-ink-muted">
                                {intern.student_id_no || 'No student ID'}
                              </p>
                            </div>
                          </th>
                          <td
                            data-label="Host Organization / Institution"
                            className="text-xs text-ink-muted"
                          >
                            <div className="min-w-0">
                              <p className="text-ink">
                                {intern.company_name || '—'}
                              </p>
                              {intern.department_office ? (
                                <p className="mt-0.5 text-xs text-ink-muted">
                                  {intern.department_office}
                                </p>
                              ) : null}
                            </div>
                          </td>
                          <td
                            data-label="Supervisor"
                            className="text-xs text-ink-muted"
                          >
                            {intern.supervisorName}
                          </td>
                          <td data-label="Progress">
                            <div className="min-w-36 space-y-1">
                              <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                                <span className="font-medium text-ink">
                                  {formatDecimalHours(intern.approvedMinutes)} /{' '}
                                  {intern.requiredHours} hrs
                                </span>
                                <span className="font-semibold text-ink">
                                  {intern.progressPct.toFixed(1)}%
                                </span>
                              </div>
                              <progress
                                value={intern.approvedHours}
                                max={intern.requiredHours}
                                aria-label={`Progress for ${intern.full_name}: ${intern.progressPct.toFixed(1)}%`}
                                className={`internship-progress${intern.isComplete ? ' is-complete' : ''}`}
                              />
                            </div>
                          </td>
                          <td
                            data-label="Pending"
                            className="col-num whitespace-nowrap text-xs font-medium text-ink"
                          >
                            {intern.pendingCount}
                          </td>
                          <td data-label="Details" className="col-action">
                            <button
                              type="button"
                              onClick={() => setSelectedIntern(intern)}
                              className="inline-flex min-h-8 items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Weekly Accomplishment Progress & Saved Daily Activity */}
            <section
              aria-labelledby="weekly-accomplishment-progress-heading"
              className="intern-card overflow-hidden"
            >
              <div className="flex flex-col gap-3 border-b border-rule px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <h2
                    id="weekly-accomplishment-progress-heading"
                    className="text-sm font-semibold text-ink"
                  >
                    Weekly Accomplishment Progress &amp; Saved Daily Activity
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Current reporting week (
                    <span className="font-medium tabular-nums text-ink">
                      {weeklyAccomplishmentProgress.currentWeekLabel || '—'}
                    </span>
                    ) — tracks ongoing, incomplete, and unsubmitted weekly
                    reports separately from pending approvals.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs tabular-nums text-ink-muted">
                    <span className="font-medium text-ink">
                      {weeklyAccomplishmentProgress.inProgressDraftCount}
                    </span>{' '}
                    in progress ·{' '}
                    <span className="font-medium text-ink">
                      {weeklyAccomplishmentProgress.submittedOrApprovedCount}
                    </span>{' '}
                    submitted ·{' '}
                    <span className="font-medium text-ink">
                      {weeklyAccomplishmentProgress.notStartedCount}
                    </span>{' '}
                    no entries
                  </span>
                  {savedDailyActivityItems.length > 0 ? (
                    <Link
                      to="/coordinator/submissions?tab=accomplishments&status=saved_not_submitted"
                      className="text-xs font-medium text-accent underline-offset-4 hover:underline"
                    >
                      View all saved drafts ({savedDailyActivityItems.length}) →
                    </Link>
                  ) : null}
                </div>
              </div>

              {internProgressRows.length === 0 ? (
                <div className="px-5 py-8 text-sm text-ink-muted">
                  No active intern records to track for this week.
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="weekly-accomplishment-progress-heading"
                  className="table-wrapper"
                >
                  <table className="submission-table is-compact">
                    <caption className="visually-hidden">
                      Per-intern weekly accomplishment progress and saved daily
                      activity updates for the current reporting week
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Intern</th>
                        <th scope="col">Supervisor</th>
                        <th scope="col" className="w-56">
                          Current Week Status
                        </th>
                        <th scope="col">Saved Daily Activity Progress</th>
                        <th scope="col" className="col-action w-28">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {internProgressRows.map((intern) => {
                        const focusRecord =
                          intern.latestSavedDraftItem ||
                          intern.latestCurrentWeekAccomplishment

                        return (
                          <tr key={`weekly-prog-${intern.id}`}>
                            <th scope="row">
                              <div className="min-w-0">
                                <p className="font-medium text-ink">
                                  {intern.full_name}
                                </p>
                                <p className="mt-0.5 text-xs font-normal tabular-nums text-ink-muted">
                                  {intern.student_id_no || 'No student ID'}
                                </p>
                              </div>
                            </th>
                            <td
                              data-label="Supervisor"
                              className="text-xs text-ink-muted"
                            >
                              {intern.supervisorName}
                            </td>
                            <td data-label="Current Week Status">
                              <WeeklyProgressStatus
                                stateKey={intern.currentWeekAccomplishmentState}
                              />
                            </td>
                            <td
                              data-label="Saved Daily Activity Progress"
                              className="text-xs text-ink-muted"
                            >
                              {intern.currentWeekDraftCount > 0 ? (
                                <div className="min-w-0">
                                  <p className="font-medium tabular-nums text-ink">
                                    {intern.currentWeekDraftCount}{' '}
                                    {intern.currentWeekDraftCount === 1
                                      ? 'saved daily entry'
                                      : 'saved daily entries'}{' '}
                                    (not yet submitted)
                                    {intern.currentWeekSubmittedCount > 0
                                      ? ` · ${intern.currentWeekSubmittedCount} submitted`
                                      : ''}
                                  </p>
                                  {intern.latestSavedDraftItem ? (
                                    <p className="mt-0.5 truncate text-ink-muted">
                                      Latest:{' '}
                                      {intern.latestSavedDraftItem.titleSummary}{' '}
                                      —{' '}
                                      {intern.latestSavedDraftItem.row
                                        .description ||
                                        intern.latestSavedDraftItem.row.title}
                                    </p>
                                  ) : null}
                                </div>
                              ) : intern.currentWeekTotalAccomplishments > 0 ? (
                                <span className="tabular-nums">
                                  {intern.currentWeekTotalAccomplishments}{' '}
                                  {intern.currentWeekTotalAccomplishments === 1
                                    ? 'daily entry submitted'
                                    : 'daily entries submitted'}
                                </span>
                              ) : intern.savedDraftCount > 0 ? (
                                <span className="tabular-nums">
                                  No entries this week ({intern.savedDraftCount}{' '}
                                  unsubmitted{' '}
                                  {intern.savedDraftCount === 1
                                    ? 'draft'
                                    : 'drafts'}{' '}
                                  in prior weeks)
                                </span>
                              ) : (
                                <span className="italic">
                                  No daily entries logged this week
                                </span>
                              )}
                            </td>
                            <td data-label="Action" className="col-action">
                              {focusRecord ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedSubmission(focusRecord)
                                  }
                                  className="inline-flex min-h-8 items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                                >
                                  Inspect
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setSelectedIntern(intern)}
                                  className="inline-flex min-h-8 items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                                >
                                  Profile
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Supervisor Workload */}
            <section
              aria-labelledby="supervisor-workload-heading"
              className="intern-card overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div>
                  <h2
                    id="supervisor-workload-heading"
                    className="text-sm font-semibold text-ink"
                  >
                    Supervisor Workload
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Assigned interns, pending review queues, and average review
                    turnaround
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/coordinator/reports"
                    className="text-xs font-medium text-accent underline-offset-4 hover:underline"
                  >
                    Performance analytics →
                  </Link>
                  <Link
                    to="/coordinator/accounts"
                    className="text-xs font-medium text-ink-muted underline-offset-4 hover:text-ink hover:underline"
                  >
                    Manage assignments →
                  </Link>
                </div>
              </div>

              {supervisorWorkload.length === 0 ? (
                <div className="px-5 py-8 text-sm text-ink-muted">
                  No supervisors registered yet.
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="supervisor-workload-heading"
                  className="table-wrapper"
                >
                  <table className="submission-table is-compact">
                    <caption className="visually-hidden">
                      Supervisor review workload summary
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Supervisor</th>
                        <th scope="col" className="col-num w-32">
                          Assigned Interns
                        </th>
                        <th scope="col" className="col-num w-32">
                          Pending Reviews
                        </th>
                        <th scope="col" className="col-num w-28">
                          Approved
                        </th>
                        <th scope="col" className="col-num w-28">
                          Returned
                        </th>
                        <th scope="col" className="col-num w-36">
                          Avg Review Time
                        </th>
                        <th scope="col" className="col-action w-24">
                          Details
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {supervisorWorkload.map((sup) => (
                        <tr key={sup.id}>
                          <th scope="row">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {sup.full_name}
                              </p>
                              {sup.company_name ? (
                                <p className="mt-0.5 text-xs font-normal text-ink-muted">
                                  {sup.company_name}
                                </p>
                              ) : null}
                            </div>
                          </th>
                          <td
                            data-label="Assigned Interns"
                            className="col-num whitespace-nowrap text-xs font-medium text-ink"
                          >
                            {sup.assignedInternsCount}
                          </td>
                          <td
                            data-label="Pending Reviews"
                            className={`col-num whitespace-nowrap text-xs font-semibold ${
                              sup.pendingReviews > 0
                                ? 'text-accent'
                                : 'text-ink'
                            }`}
                          >
                            {sup.pendingReviews}
                          </td>
                          <td
                            data-label="Approved"
                            className="col-num whitespace-nowrap text-xs text-ink-muted"
                          >
                            {sup.approvedSubmissions}
                          </td>
                          <td
                            data-label="Returned"
                            className="col-num whitespace-nowrap text-xs text-ink-muted"
                          >
                            {sup.returnedSubmissions}
                          </td>
                          <td
                            data-label="Avg Review Time"
                            className="col-num whitespace-nowrap text-xs text-ink-muted"
                          >
                            {sup.avgReviewTurnaroundLabel}
                          </td>
                          <td data-label="Details" className="col-action">
                            <button
                              type="button"
                              onClick={() => setSelectedSupervisor(sup)}
                              className="inline-flex min-h-8 items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Recent Submissions */}
            <section
              aria-labelledby="recent-submissions-heading"
              className="intern-card overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule px-5 py-3.5">
                <div>
                  <h2
                    id="recent-submissions-heading"
                    className="text-sm font-semibold text-ink"
                  >
                    Recent Submissions
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Latest five attendance, accomplishment, and task records
                  </p>
                </div>
                <Link
                  to="/coordinator/submissions"
                  className="text-xs font-medium text-accent underline-offset-4 hover:underline"
                >
                  View all submissions ({allSubmissions.length}) →
                </Link>
              </div>

              {recentSubmissions.length === 0 ? (
                <div className="px-5 py-8 text-sm text-ink-muted">
                  No submissions have been recorded yet.
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="recent-submissions-heading"
                  className="table-wrapper"
                >
                  <table className="submission-table is-compact">
                    <caption className="visually-hidden">
                      Latest five intern submissions
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Intern</th>
                        <th scope="col" className="w-32">
                          Type
                        </th>
                        <th scope="col">Summary</th>
                        <th scope="col" className="w-32">
                          Date
                        </th>
                        <th scope="col" className="w-40">
                          Status
                        </th>
                        <th scope="col" className="col-action w-24">
                          Details
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentSubmissions.map((item) => (
                        <tr key={item.key}>
                          <th scope="row">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {item.internName}
                              </p>
                              <p className="mt-0.5 text-xs font-normal text-ink-muted">
                                {item.supervisorName}
                              </p>
                            </div>
                          </th>
                          <td
                            data-label="Type"
                            className="whitespace-nowrap text-xs font-medium text-ink-muted"
                          >
                            {item.typeLabel}
                          </td>
                          <td data-label="Summary">
                            <p className="text-xs font-medium text-ink">
                              {item.titleSummary}
                            </p>
                            {item.subtitleSummary ? (
                              <p className="mt-0.5 text-xs text-ink-muted">
                                {item.subtitleSummary}
                              </p>
                            ) : null}
                          </td>
                          <td
                            data-label="Date"
                            className="whitespace-nowrap text-xs tabular-nums text-ink-muted"
                          >
                            {item.submissionDateIso
                              ? formatCalendarDate(item.submissionDateIso)
                              : 'Not submitted'}
                          </td>
                          <td data-label="Status">
                            <CoordinatorStatusPill
                              statusKey={item.displayStatusKey}
                              compact
                            />
                          </td>
                          <td data-label="Details" className="col-action">
                            <button
                              type="button"
                              onClick={() => setSelectedSubmission(item)}
                              className="inline-flex min-h-8 items-center justify-center rounded-[8px] border border-input-border bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {/* All Priority Alerts Modal */}
      <SubmissionDialog
        open={allAlertsOpen}
        title={`All Priority Alerts (${attentionAlerts.length})`}
        description="Complete list of active compliance, assignment, and revision alerts across all interns."
        onClose={() => setAllAlertsOpen(false)}
      >
        <div className="space-y-4">
          <ul className="divide-y divide-rule rounded-[10px] border border-rule bg-surface">
            {attentionAlerts.map((alert) => {
              const style =
                SEVERITY_DOT_META[alert.severity] ?? SEVERITY_DOT_META.info
              return (
                <li
                  key={alert.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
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
                      <span className="text-xs font-semibold text-ink">
                        {alert.internName}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">{alert.reason}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-xs tabular-nums text-ink-muted">
                      {alert.relevantDate}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAlertAction(alert)}
                      className="inline-flex min-h-8 items-center rounded-[8px] border border-input-border bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-subtle"
                    >
                      {alert.actionLabel}
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>

          <div className="flex justify-end border-t border-rule pt-4">
            <button
              type="button"
              onClick={() => setAllAlertsOpen(false)}
              className="inline-flex min-h-10 items-center justify-center rounded-[10px] border border-rule bg-surface px-4 text-xs font-medium text-ink hover:bg-surface-subtle"
            >
              Close
            </button>
          </div>
        </div>
      </SubmissionDialog>

      <InternDetailDialog
        intern={selectedIntern}
        onClose={() => setSelectedIntern(null)}
        onSelectSubmission={(item) => setSelectedSubmission(item)}
        onFilterToIntern={handleFilterToIntern}
      />

      <SupervisorDetailDialog
        supervisor={selectedSupervisor}
        onClose={() => setSelectedSupervisor(null)}
        onFilterBySupervisor={handleFilterBySupervisor}
        onInspectIntern={(intern) => setSelectedIntern(intern)}
      />

      <SubmissionDetailDialog
        item={selectedSubmission}
        todayIso={todayIso}
        onClose={() => setSelectedSubmission(null)}
        onRequestDelete={(item) => {
          setDeleteError('')
          setDeleteTarget(item)
        }}
      />

      <DeleteRecordDialog
        target={deleteTarget}
        deleting={deleting}
        errorMessage={deleteError}
        onClose={() => {
          setDeleteTarget(null)
          setDeleteError('')
        }}
        onConfirm={(reason) => void handleConfirmDelete(reason)}
      />
    </div>
  )
}
