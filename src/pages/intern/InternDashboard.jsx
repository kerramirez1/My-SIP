import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertMessage } from '../../components/AlertMessage'
import { ChevronRightIcon, PlusIcon } from '../../components/Icons'
import { ReturnedRemarks } from '../../components/ReturnedRemarks'
import { StatusBadge } from '../../components/StatusBadge'
import { useAuth } from '../../context/useAuth'
import {
  formatDecimalHours,
  formatDurationMinutes,
} from '../../lib/attendanceUtils'
import {
  buildInternDashboardMetrics,
  getRequiredInternshipHours,
} from '../../lib/internDashboardUtils'
import { getUserInitials } from '../../lib/roleRoutes'
import {
  resolveHostOrganizationName,
  runWithSchemaFallback,
} from '../../lib/schemaCompat'
import { hasReviewerFeedbackStatus } from '../../lib/submissionHelpers'
import { supabase } from '../../lib/supabaseClient'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { formatCalendarDate, getTodayIsoDate } from '../../lib/weekUtils'

const EMPTY_DASHBOARD_STATE = {
  loadedKey: '',
  attendance: [],
  accomplishments: [],
  tasks: [],
  error: '',
}

const DEADLINE_TONE_CLASSES = {
  overdue: 'text-error font-medium',
  today: 'text-accent font-medium',
  upcoming: 'text-ink-muted',
}

function getDayStatusMeta(status) {
  if (status === 'approved') {
    return {
      label: 'Approved',
      dotClass: 'bg-success-border',
      textClass: 'text-success',
    }
  }
  if (status === 'rejected') {
    return {
      label: 'Rejected',
      dotClass: 'bg-rejected-bg',
      textClass: 'text-error',
    }
  }
  if (status === 'returned') {
    return {
      label: 'Returned',
      dotClass: 'bg-error-border',
      textClass: 'text-error',
    }
  }
  return {
    label: 'Pending',
    dotClass: 'bg-ink-muted',
    textClass: 'text-ink-muted',
  }
}

export function InternDashboard() {
  useDocumentTitle('Intern Dashboard')

  const { profile } = useAuth()
  const internId = profile?.id
  const todayIso = getTodayIsoDate()
  const requiredHours = getRequiredInternshipHours(
    profile?.required_hours,
    import.meta.env.VITE_REQUIRED_INTERNSHIP_HOURS,
  )

  const [reloadCounter, setReloadCounter] = useState(0)
  const [dashboardState, setDashboardState] = useState(EMPTY_DASHBOARD_STATE)

  const currentQueryKey = internId ? `${internId}:${reloadCounter}` : ''

  useEffect(() => {
    if (!supabase || !currentQueryKey) return undefined

    let active = true

    Promise.all([
      supabase
        .from('weekly_attendance')
        .select(
          'id, attendance_date, time_in, time_out, break_minutes, week_of, status, reviewer_remarks, reviewed_at, created_at, updated_at',
        )
        .eq('intern_id', internId)
        .order('attendance_date', { ascending: false }),
      runWithSchemaFallback(
        () =>
          supabase
            .from('accomplishments')
            .select(
              'id, week_of, entry_date, title, submitted_at, status, reviewer_remarks, reviewed_at, created_at, updated_at',
            )
            .eq('intern_id', internId)
            .order('created_at', { ascending: false }),
        () =>
          supabase
            .from('accomplishments')
            .select(
              'id, week_of, title, status, reviewer_remarks, reviewed_at, created_at, updated_at',
            )
            .eq('intern_id', internId)
            .order('created_at', { ascending: false }),
      ),
      supabase
        .from('tasks')
        .select(
          'id, title, task_date, deadline, priority, submitted_at, status, reviewer_remarks, reviewed_at, created_at, updated_at',
        )
        .eq('intern_id', internId)
        .order('deadline', { ascending: true, nullsFirst: false }),
    ]).then(([attendanceRes, accomplishmentsRes, tasksRes]) => {
      if (!active) return

      const errors = [
        attendanceRes.error?.message,
        accomplishmentsRes.error?.message,
        tasksRes.error?.message,
      ].filter(Boolean)

      setDashboardState({
        loadedKey: currentQueryKey,
        attendance: attendanceRes.error ? [] : (attendanceRes.data ?? []),
        accomplishments: accomplishmentsRes.error
          ? []
          : (accomplishmentsRes.data ?? []),
        tasks: tasksRes.error ? [] : (tasksRes.data ?? []),
        error: errors.length > 0 ? errors[0] : '',
      })
    })

    return () => {
      active = false
    }
  }, [currentQueryKey, internId])

  const loading = Boolean(
    supabase && currentQueryKey && dashboardState.loadedKey !== currentQueryKey,
  )
  const hasLoaded = dashboardState.loadedKey === currentQueryKey
  const loadError = hasLoaded ? dashboardState.error : ''

  const metrics = useMemo(
    () =>
      buildInternDashboardMetrics({
        attendance: hasLoaded ? dashboardState.attendance : [],
        accomplishments: hasLoaded ? dashboardState.accomplishments : [],
        tasks: hasLoaded ? dashboardState.tasks : [],
        todayIso,
        requiredHours,
      }),
    [
      dashboardState.accomplishments,
      dashboardState.attendance,
      dashboardState.tasks,
      hasLoaded,
      requiredHours,
      todayIso,
    ],
  )

  const displayName = profile?.full_name?.trim() || 'Intern'
  const initials = getUserInitials(displayName)
  const profileDetails = [
    resolveHostOrganizationName(profile),
    profile?.department_office?.trim(),
  ].filter(Boolean)
  const approvedNumericText = formatDecimalHours(
    metrics.approvedAttendanceMinutes,
  ).replace(/\s*hrs?$/i, '')

  return (
    <div className="max-w-5xl space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1
            id="main-content"
            tabIndex={-1}
            className="ledger-title text-[clamp(1.25rem,1.1rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
          >
            Welcome back, {displayName}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
            <span className="tabular-nums">{metrics.currentWeekLabel}</span>
            {profileDetails.length > 0 ? ` · ${profileDetails.join(' · ')}` : ''}
          </p>
        </div>

        <Link
          to="/intern/profile"
          aria-label="Open profile"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-accent/25 bg-accent-tint text-xs font-semibold text-accent md:hidden"
        >
          {initials}
        </Link>

        <div className="hidden shrink-0 items-center gap-2 md:flex">
          <Link
            to="/intern/attendance"
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[10px] bg-accent-solid px-4 py-2 text-sm font-medium text-on-accent hover:bg-accent-solid-hover"
          >
            <PlusIcon className="size-4" />
            <span>Log attendance</span>
          </Link>
          <Link
            to="/intern/accomplishments"
            className="inline-flex min-h-10 items-center justify-center rounded-[10px] border border-input-border bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-subtle"
          >
            Add daily log
          </Link>
        </div>
      </header>

      {loadError ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <AlertMessage
              message={`Could not load all internship records: ${loadError}`}
              variant="error"
            />
          </div>
          <button
            type="button"
            onClick={() => setReloadCounter((count) => count + 1)}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-[10px] border border-input-border bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle"
          >
            Retry
          </button>
        </div>
      ) : null}

      {loading ? (
        <section
          aria-label="Loading internship overview"
          className="flex items-center gap-3 rounded-2xl border border-rule bg-surface-subtle px-5 py-12 text-sm text-ink-muted"
        >
          <progress
            aria-label="Loading intern dashboard"
            className="loading-spinner"
          />
          <span>Loading your internship progress and submissions…</span>
        </section>
      ) : (
        <>
          {/* Minimalist Approved Internship Hours Summary */}
          <section
            aria-labelledby="internship-progress-label"
            className="rounded-2xl border border-rule bg-surface-subtle p-4 sm:p-5"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id="internship-progress-label"
                className="text-xs font-medium text-ink-muted sm:text-sm"
              >
                Approved internship hours
              </h2>
              <span className="text-xs font-semibold tabular-nums text-accent sm:text-sm">
                {metrics.progressPercent.toFixed(1)}%
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-baseline gap-2">
              <span className="text-[clamp(1.875rem,1.6rem+1vw,2.375rem)] font-semibold leading-none tracking-[-0.025em] tabular-nums text-ink">
                {approvedNumericText}
              </span>
              <span className="text-sm tabular-nums text-ink-muted">
                of {metrics.requiredHours} hrs
              </span>
            </div>

            <div
              aria-hidden="true"
              className="mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-rule"
            >
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${
                  metrics.isGoalComplete
                    ? 'bg-success-border'
                    : 'bg-accent-solid'
                }`}
                style={{ width: `${Math.min(100, metrics.progressPercent)}%` }}
              />
            </div>

            <progress
              value={metrics.approvedAttendanceHours}
              max={metrics.requiredHours}
              aria-labelledby="internship-progress-label"
              className="visually-hidden"
            />

            <dl
              aria-label="Key internship metrics"
              className="mt-4 grid grid-cols-3 gap-2 border-t border-rule pt-3.5"
            >
              <div className="min-w-0">
                <dd className="text-sm font-semibold tabular-nums text-ink sm:text-base">
                  {formatDecimalHours(metrics.remainingMinutes).replace(
                    /\s*hrs?$/i,
                    'h',
                  )}
                </dd>
                <dt className="text-xs text-ink-muted">Remaining</dt>
              </div>
              <div className="min-w-0">
                <dd
                  className={`text-sm font-semibold tabular-nums sm:text-base ${
                    metrics.needsRevisionCount > 0 ? 'text-error' : 'text-ink'
                  }`}
                >
                  {metrics.pendingSubmissionsCount}
                </dd>
                <dt className="text-xs text-ink-muted">
                  {metrics.needsRevisionCount > 0
                    ? `${metrics.needsRevisionCount} returned`
                    : 'Pending'}
                </dt>
              </div>
              <div className="min-w-0">
                <dd className="text-sm font-semibold tabular-nums text-ink sm:text-base">
                  {metrics.completedTasksCount} / {metrics.totalTasksCount}
                </dd>
                <dt className="text-xs text-ink-muted">Tasks done</dt>
              </div>
            </dl>
          </section>

          {/* Mobile Quick Actions (stacks safely on <= 339px, 2-col on 340px+) */}
          <div className="grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2 md:hidden">
            <Link
              to="/intern/attendance"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] bg-accent-solid px-3 text-sm font-medium text-on-accent hover:bg-accent-solid-hover"
            >
              <PlusIcon className="size-4 shrink-0" />
              <span>Log attendance</span>
            </Link>
            <Link
              to="/intern/accomplishments"
              className="inline-flex min-h-11 items-center justify-center rounded-[10px] border border-input-border bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-subtle"
            >
              Add daily log
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* This Week Mon-Sat Strip */}
            <section
              aria-labelledby="weekly-attendance-heading"
              className="space-y-3 md:rounded-2xl md:border md:border-rule md:bg-surface md:p-5 xl:col-span-7"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2
                  id="weekly-attendance-heading"
                  className="text-sm font-semibold text-ink"
                >
                  This week
                </h2>
                <Link
                  to="/intern/attendance"
                  className="text-xs font-medium tabular-nums text-accent hover:text-accent-hover hover:underline hover:underline-offset-4"
                >
                  {formatDurationMinutes(metrics.weekTotalMinutes)} logged · Open
                </Link>
              </div>

              <ol className="grid grid-cols-6 gap-1.5 sm:gap-2.5">
                {metrics.weekDays.map((day) => {
                  const statusMeta = day.entry
                    ? getDayStatusMeta(day.entry.status)
                    : null

                  return (
                    <li
                      key={day.isoDate}
                      className={`flex flex-col items-center justify-between gap-1.5 rounded-[10px] border px-1 py-2.5 text-center sm:items-stretch sm:p-3 sm:text-start ${
                        day.isToday
                          ? 'border-accent bg-accent-tint/70'
                          : 'border-rule bg-surface-subtle'
                      }`}
                    >
                      <div className="flex flex-col items-center sm:flex-row sm:items-baseline sm:justify-between sm:gap-1">
                        <span
                          className={`text-xs font-medium ${
                            day.isToday ? 'text-accent' : 'text-ink-muted'
                          }`}
                        >
                          <span aria-hidden="true" className="sm:hidden">
                            {day.dayName.slice(0, 1)}
                          </span>
                          <span className="hidden sm:inline">{day.dayName}</span>
                        </span>
                        <span className="hidden text-[0.6875rem] tabular-nums text-ink-muted sm:inline">
                          {day.shortDate}
                        </span>
                      </div>

                      <div className="flex flex-col items-center gap-1 sm:mt-1 sm:items-start">
                        {day.entry && day.minutes !== null ? (
                          <>
                            <span className="text-xs font-semibold tabular-nums text-ink">
                              <span className="sm:hidden">
                                {(day.minutes / 60).toFixed(
                                  day.minutes % 60 === 0 ? 0 : 1,
                                )}
                                h
                              </span>
                              <span className="hidden sm:inline">
                                {formatDurationMinutes(day.minutes)}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[0.6875rem] font-medium">
                              <span
                                aria-hidden="true"
                                className={`size-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
                              />
                              <span
                                className={`hidden sm:inline ${statusMeta.textClass}`}
                              >
                                {statusMeta.label}
                              </span>
                              <span className="visually-hidden sm:hidden">
                                {day.dayName}: {statusMeta.label}
                              </span>
                            </span>
                          </>
                        ) : day.entry ? (
                          <>
                            <span className="text-xs font-semibold tabular-nums text-ink">
                              <span className="sm:hidden">In</span>
                              <span className="hidden sm:inline">Timed in</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[0.6875rem] font-medium">
                              <span
                                aria-hidden="true"
                                className={`size-1.5 shrink-0 rounded-full ${statusMeta.dotClass}`}
                              />
                              <span className="hidden text-ink-muted sm:inline">
                                Needs out
                              </span>
                              <span className="visually-hidden sm:hidden">
                                {day.dayName}: Timed in, missing time out
                              </span>
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-xs text-ink-muted">
                              <span aria-hidden="true" className="sm:hidden">
                                —
                              </span>
                              <span className="hidden sm:inline">
                                {day.isToday ? 'Today' : 'No entry'}
                              </span>
                            </span>
                            <span
                              aria-hidden="true"
                              className="size-1.5 rounded-full bg-transparent sm:hidden"
                            />
                          </>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ol>

              <p className="text-xs tabular-nums text-ink-muted">
                {metrics.currentWeekEntriesCount} of 6 days logged ·{' '}
                {formatDurationMinutes(metrics.weekApprovedMinutes)} approved
                this week
              </p>
            </section>

            {/* Needs Attention / Upcoming Tasks (clean hairline list) */}
            <section
              aria-labelledby="upcoming-tasks-heading"
              className="md:rounded-2xl md:border md:border-rule md:bg-surface md:p-5 xl:col-span-5"
            >
              <div className="flex items-baseline justify-between gap-2 pb-2.5">
                <h2
                  id="upcoming-tasks-heading"
                  className="text-sm font-semibold text-ink"
                >
                  Needs attention
                </h2>
                <Link
                  to="/intern/tasks"
                  className="text-xs font-medium text-accent hover:text-accent-hover hover:underline hover:underline-offset-4"
                >
                  View tasks
                </Link>
              </div>

              {metrics.upcomingTasks.length === 0 &&
              metrics.draftAccomplishmentsCount === 0 ? (
                <div className="border-t border-rule py-5 text-sm text-ink-muted">
                  <p className="font-medium text-ink">All caught up</p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {metrics.totalTasksCount > 0
                      ? 'All assigned tasks have been approved by your supervisor.'
                      : 'Open task deadlines and draft reminders will appear here.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-rule border-t border-rule">
                  {metrics.draftAccomplishmentsCount > 0 ? (
                    <li>
                      <Link
                        to="/intern/accomplishments"
                        className="flex min-h-12 items-center justify-between gap-3 py-3 hover:opacity-85"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">
                            Weekly report drafts (
                            {metrics.draftAccomplishmentsCount})
                          </p>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            Saved entries ready for weekly submission
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <StatusBadge status="saved_draft" />
                          <ChevronRightIcon className="size-3.5 text-ink-muted" />
                        </div>
                      </Link>
                    </li>
                  ) : null}

                  {metrics.upcomingTasks.map((task) => (
                    <li key={task.id} className="py-3">
                      <Link
                        to="/intern/tasks"
                        className="flex items-start justify-between gap-3 hover:opacity-85"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink break-words">
                            {task.title}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs tabular-nums">
                            <span
                              className={
                                DEADLINE_TONE_CLASSES[task.deadlineBadge.tone]
                              }
                            >
                              {task.deadlineBadge.label}
                            </span>
                            <span aria-hidden="true" className="text-ink-muted">
                              ·
                            </span>
                            <time
                              dateTime={task.effectiveDeadline}
                              className="text-ink-muted"
                            >
                              {formatCalendarDate(task.effectiveDeadline)}
                            </time>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                          <StatusBadge status={task.status} />
                          <ChevronRightIcon className="size-3.5 text-ink-muted" />
                        </div>
                      </Link>

                      {hasReviewerFeedbackStatus(task.status) ? (
                        <ReturnedRemarks
                          remarks={task.reviewer_remarks}
                          status={task.status}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Recent Submission Activity */}
          <section
            aria-labelledby="recent-activity-heading"
            className="md:intern-card md:overflow-hidden"
          >
            <div className="flex items-baseline justify-between gap-2 pb-2.5 md:border-b md:border-rule md:px-5 md:py-3.5">
              <div>
                <h2
                  id="recent-activity-heading"
                  className="text-sm font-semibold text-ink"
                >
                  Recent activity
                </h2>
              </div>
              <span className="text-xs tabular-nums text-ink-muted">
                {metrics.totalSubmissionsCount}{' '}
                {metrics.totalSubmissionsCount === 1 ? 'record' : 'records'}
              </span>
            </div>

            {metrics.recentActivity.length === 0 ? (
              <div className="border-t border-rule py-6 text-sm text-ink-muted md:border-t-0 md:px-5">
                <p className="font-medium text-ink">
                  No submissions recorded yet
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  Start by logging daily attendance, adding an accomplishment, or
                  reviewing assigned tasks.
                </p>
              </div>
            ) : (
              <>
                <ul className="divide-y divide-rule border-t border-rule md:hidden">
                  {metrics.recentActivity.map((item) => (
                    <li key={item.key} className="space-y-1.5 py-3">
                      <Link
                        to={item.route}
                        className="flex items-start justify-between gap-3 hover:opacity-85"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink break-words">
                            {item.title}
                          </p>
                          <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                            {item.type} · {item.periodLabel}
                          </p>
                        </div>
                        <StatusBadge status={item.status} />
                      </Link>
                      {hasReviewerFeedbackStatus(item.status) ? (
                        <ReturnedRemarks
                          remarks={item.reviewerRemarks}
                          status={item.status}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>

                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="recent-activity-heading"
                  className="table-wrapper hidden md:block"
                >
                  <table className="submission-table">
                    <caption className="visually-hidden">
                      Recent intern submissions and approval statuses
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="w-36">
                          Module
                        </th>
                        <th scope="col">Entry</th>
                        <th scope="col" className="w-44">
                          Date / Week
                        </th>
                        <th scope="col" className="w-36">
                          Status
                        </th>
                        <th scope="col" className="col-action w-24">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.recentActivity.map((item) => (
                        <tr key={item.key}>
                          <td
                            data-label="Module"
                            className="whitespace-nowrap text-xs font-medium text-ink-muted"
                          >
                            {item.type}
                          </td>

                          <td data-label="Entry">
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-ink">
                                {item.title}
                              </p>
                              {hasReviewerFeedbackStatus(item.status) ? (
                                <ReturnedRemarks
                                  remarks={item.reviewerRemarks}
                                  status={item.status}
                                />
                              ) : null}
                            </div>
                          </td>

                          <td
                            data-label="Date / Week"
                            className="whitespace-nowrap text-sm tabular-nums text-ink-muted"
                          >
                            {item.periodLabel}
                          </td>

                          <td data-label="Status">
                            <StatusBadge status={item.status} />
                          </td>

                          <td data-label="Action" className="col-action">
                            <Link
                              to={item.route}
                              className="inline-flex min-h-8 items-center text-xs font-medium text-accent underline underline-offset-4 hover:text-accent-hover"
                            >
                              Open
                              <span className="visually-hidden">
                                {' '}
                                {item.type}
                              </span>
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </div>
  )
}
