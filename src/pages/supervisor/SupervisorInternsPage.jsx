import { AlertMessage } from '../../components/AlertMessage'
import { useAuth } from '../../context/useAuth'
import {
  formatDecimalHours,
  formatDurationMinutes,
} from '../../lib/attendanceUtils'
import { getUserInitials } from '../../lib/roleRoutes'
import {
  formatInternshipTypeLabel,
  resolveHostOrganizationName,
} from '../../lib/schemaCompat'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useSupervisorData } from '../../lib/useSupervisorData'

export function SupervisorInternsPage() {
  useDocumentTitle('My Interns')

  const { profile } = useAuth()
  const supervisorId = profile?.id
  const { loading, loadError, internProgressRows, reload } =
    useSupervisorData(supervisorId)

  return (
    <div className="max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            id="main-content"
            tabIndex={-1}
            className="ledger-title text-[clamp(1.375rem,1.2rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
          >
            My Interns
          </h1>
          <p className="mt-1 max-w-[60ch] text-sm leading-[1.55] text-ink-muted">
            Approved break-adjusted attendance hours and overall internship
            completion progress.
          </p>
        </div>
        {!loading ? (
          <span className="text-xs font-medium tabular-nums text-ink-muted">
            {internProgressRows.length}{' '}
            {internProgressRows.length === 1 ? 'intern' : 'interns'}
          </span>
        ) : null}
      </header>

      {loadError ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <AlertMessage message={loadError} variant="error" />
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
            aria-label="Loading assigned interns"
            className="loading-spinner"
          />
          <span>Loading assigned interns and pending submissions…</span>
        </div>
      ) : internProgressRows.length === 0 ? (
        <div className="intern-card px-5 py-10 text-sm text-ink-muted">
          No interns assigned to you yet.
        </div>
      ) : (
        <section aria-labelledby="my-interns-heading">
          <h2 id="my-interns-heading" className="visually-hidden">
            Assigned Interns Roster
          </h2>

          {/* Mobile Hairline Roster (< md) */}
          <div className="divide-y divide-rule border-y border-rule md:hidden">
            {internProgressRows.map((intern) => {
              const hostOrg = resolveHostOrganizationName(intern)
              const placementSubline = [
                intern.student_id_no,
                intern.department_office?.trim() || hostOrg,
                formatInternshipTypeLabel(intern.internship_type),
              ]
                .filter(Boolean)
                .join(' · ')

              return (
                <article key={intern.id} className="space-y-3 py-4">
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-tint text-xs font-semibold text-accent"
                    >
                      {getUserInitials(intern.full_name)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-ink">
                          {intern.full_name}
                        </p>
                        <span
                          className={`shrink-0 text-xs font-semibold tabular-nums ${
                            intern.isComplete ? 'text-success' : 'text-ink'
                          }`}
                        >
                          {intern.progressPercent.toFixed(1)}%
                        </span>
                      </div>
                      {placementSubline ? (
                        <p className="mt-0.5 truncate text-xs text-ink-muted">
                          {placementSubline}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <progress
                    value={intern.approvedHours}
                    max={intern.requiredHours}
                    aria-label={`Internship progress for ${intern.full_name}`}
                    className={`internship-progress${intern.isComplete ? ' is-complete' : ''}`}
                  />

                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs tabular-nums">
                    <span className="text-ink-muted">
                      <strong className="font-medium text-ink">
                        {formatDecimalHours(intern.approvedMinutes)}
                      </strong>{' '}
                      of {intern.requiredHours} hrs (
                      {formatDurationMinutes(intern.approvedMinutes)})
                    </span>
                    {intern.isComplete ? (
                      <span className="font-medium text-success">
                        Completed
                      </span>
                    ) : null}
                  </div>
                </article>
              )
            })}
          </div>

          {/* Laptop / Desktop Table (md+) */}
          <div className="intern-card hidden overflow-hidden md:block">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="my-interns-heading"
              className="table-wrapper"
            >
              <table className="submission-table">
                <caption className="visually-hidden">
                  Assigned interns and approved internship hours progress
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Intern</th>
                    <th scope="col" className="w-36">
                      Student ID
                    </th>
                    <th scope="col" className="w-56">
                      Host Organization / Office
                    </th>
                    <th scope="col" className="w-36">
                      Approved hours
                    </th>
                    <th scope="col" className="w-28">
                      Required
                    </th>
                    <th scope="col" className="w-48">
                      Progress
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {internProgressRows.map((intern) => {
                    const academicMeta = [
                      [intern.course, intern.year_level]
                        .filter(Boolean)
                        .join(' – '),
                      intern.school_name,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    const hostOrg = resolveHostOrganizationName(intern)
                    const placementSubline = [
                      intern.department_office?.trim(),
                      formatInternshipTypeLabel(intern.internship_type),
                    ]
                      .filter(Boolean)
                      .join(' · ')

                    return (
                      <tr key={intern.id}>
                        <td data-label="Intern">
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              aria-hidden="true"
                              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-tint text-xs font-semibold text-accent"
                            >
                              {getUserInitials(intern.full_name)}
                            </span>
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {intern.full_name}
                              </p>
                              {academicMeta ? (
                                <p className="mt-0.5 text-xs text-ink-muted">
                                  {academicMeta}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        <td
                          data-label="Student ID"
                          className="whitespace-nowrap text-sm tabular-nums text-ink-muted"
                        >
                          {intern.student_id_no || '—'}
                        </td>
                        <td
                          data-label="Host Organization / Office"
                          className="text-sm text-ink-muted"
                        >
                          <div className="min-w-0">
                            <p className="text-ink">{hostOrg || '—'}</p>
                            {placementSubline ? (
                              <p className="mt-0.5 text-xs text-ink-muted">
                                {placementSubline}
                              </p>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label="Approved hours"
                          className="whitespace-nowrap"
                        >
                          <div className="flex flex-col">
                            <span className="text-sm font-medium tabular-nums text-ink">
                              {formatDecimalHours(intern.approvedMinutes)}
                            </span>
                            <span className="mt-0.5 text-xs tabular-nums text-ink-muted">
                              {formatDurationMinutes(intern.approvedMinutes)}
                            </span>
                          </div>
                        </td>
                        <td
                          data-label="Required"
                          className="whitespace-nowrap text-sm tabular-nums text-ink-muted"
                        >
                          {intern.requiredHours} hrs
                        </td>
                        <td data-label="Progress">
                          <div className="min-w-[8.5rem] space-y-1.5">
                            <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                              <span
                                className={`font-semibold ${
                                  intern.isComplete
                                    ? 'text-success'
                                    : 'text-ink'
                                }`}
                              >
                                {intern.progressPercent.toFixed(1)}%
                              </span>
                              {intern.isComplete ? (
                                <span className="font-medium text-success">
                                  Complete
                                </span>
                              ) : null}
                            </div>
                            <progress
                              value={intern.approvedHours}
                              max={intern.requiredHours}
                              aria-label={`Internship progress for ${intern.full_name}`}
                              className={`internship-progress${intern.isComplete ? ' is-complete' : ''}`}
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
