import { useState } from 'react'
import { AccomplishmentDocumentDialog } from '../../components/AccomplishmentDocumentDialog'
import { AlertMessage } from '../../components/AlertMessage'
import { StatusBadge } from '../../components/StatusBadge'
import { useAuth } from '../../context/useAuth'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import {
  extractIsoDatePart,
  useSupervisorData,
} from '../../lib/useSupervisorData'
import { formatCalendarDate } from '../../lib/weekUtils'

export function SupervisorHistoryPage() {
  useDocumentTitle('Review History')

  const { profile } = useAuth()
  const supervisorId = profile?.id
  const { loading, loadError, reviewHistory, reload } =
    useSupervisorData(supervisorId)
  const [documentItem, setDocumentItem] = useState(null)

  return (
    <div className="max-w-5xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1
            id="main-content"
            tabIndex={-1}
            className="ledger-title text-[clamp(1.375rem,1.2rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
          >
            Review History
          </h1>
          <p className="mt-1 max-w-[60ch] text-sm leading-[1.55] text-ink-muted">
            Your latest 10 reviewed submissions, decisions, and feedback remarks
            across assigned interns.
          </p>
        </div>
        {!loading ? (
          <span className="text-xs font-medium tabular-nums text-ink-muted">
            {reviewHistory.length}{' '}
            {reviewHistory.length === 1 ? 'review' : 'reviews'}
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
            aria-label="Loading review history"
            className="loading-spinner"
          />
          <span>Loading assigned interns and pending submissions…</span>
        </div>
      ) : reviewHistory.length === 0 ? (
        <div className="intern-card px-5 py-10 text-sm text-ink-muted">
          No reviews completed yet.
        </div>
      ) : (
        <section aria-labelledby="recent-reviews-heading">
          <h2 id="recent-reviews-heading" className="visually-hidden">
            Recent Reviews
          </h2>

          {/* Mobile Hairline History List (< md) */}
          <div className="divide-y divide-rule border-y border-rule md:hidden">
            {reviewHistory.map((item) => {
              const reviewedDateIso = extractIsoDatePart(item.reviewedAt)
              const hasAttentionRemark =
                item.status === 'returned' || item.status === 'rejected'

              return (
                <article key={item.key} className="space-y-2 py-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-ink">
                      {item.internName}
                    </p>
                    <span className="text-xs tabular-nums text-ink-muted">
                      {reviewedDateIso ? (
                        <time dateTime={reviewedDateIso}>
                          {formatCalendarDate(reviewedDateIso)}
                        </time>
                      ) : (
                        '—'
                      )}
                    </span>
                  </div>

                  <p className="text-sm leading-snug text-ink">
                    <span className="text-ink-muted">{item.typeLabel} · </span>
                    {item.summaryLabel}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <StatusBadge status={item.status} />
                    {item.type === 'accomplishments' && item.row ? (
                      <button
                        type="button"
                        onClick={() => setDocumentItem(item)}
                        className="inline-flex min-h-8 items-center justify-center rounded-[7px] border border-input-border bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-subtle"
                      >
                        View document
                      </button>
                    ) : null}
                  </div>

                  {item.remarks?.trim() ? (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs leading-relaxed break-words whitespace-pre-line ${
                        hasAttentionRemark
                          ? 'border-error-border border-s-[3px] border-s-error bg-error-tint text-ink'
                          : 'border-rule border-s-[3px] border-s-input-border bg-surface-subtle text-ink-muted'
                      }`}
                    >
                      {item.remarks}
                    </div>
                  ) : null}
                </article>
              )
            })}
          </div>

          {/* Laptop / Desktop Table (md+) */}
          <div className="intern-card hidden overflow-hidden md:block">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="recent-reviews-heading"
              className="table-wrapper"
            >
              <table className="submission-table">
                <caption className="visually-hidden">
                  Recent submission review decisions made by this supervisor
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-40">
                      Intern
                    </th>
                    <th scope="col" className="w-36">
                      Type
                    </th>
                    <th scope="col">Submission</th>
                    <th scope="col" className="w-32">
                      Decision
                    </th>
                    <th scope="col">Remarks</th>
                    <th scope="col" className="w-36">
                      Reviewed
                    </th>
                    <th scope="col" className="col-action w-36">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {reviewHistory.map((item) => {
                    const reviewedDateIso = extractIsoDatePart(item.reviewedAt)
                    return (
                      <tr key={item.key}>
                        <td
                          data-label="Intern"
                          className="whitespace-nowrap text-sm font-medium text-ink"
                        >
                          {item.internName}
                        </td>
                        <td
                          data-label="Type"
                          className="whitespace-nowrap text-xs font-medium text-ink-muted"
                        >
                          {item.typeLabel}
                        </td>
                        <td
                          data-label="Submission"
                          className="text-sm text-ink"
                        >
                          {item.summaryLabel}
                        </td>
                        <td data-label="Decision">
                          <StatusBadge status={item.status} />
                        </td>
                        <td
                          data-label="Remarks"
                          className="max-w-[36ch] whitespace-pre-line text-xs text-ink-muted break-words"
                        >
                          {item.remarks?.trim() ? item.remarks : '—'}
                        </td>
                        <td
                          data-label="Reviewed"
                          className="whitespace-nowrap text-sm tabular-nums text-ink-muted"
                        >
                          {reviewedDateIso ? (
                            <time dateTime={reviewedDateIso}>
                              {formatCalendarDate(reviewedDateIso)}
                            </time>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td data-label="Action" className="col-action">
                          {item.type === 'accomplishments' && item.row ? (
                            <button
                              type="button"
                              onClick={() => setDocumentItem(item)}
                              className="inline-flex min-h-8 items-center justify-center whitespace-nowrap rounded-[8px] border border-input-border bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-subtle"
                            >
                              View document
                            </button>
                          ) : (
                            <span className="text-xs text-ink-muted">—</span>
                          )}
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

      <AccomplishmentDocumentDialog
        open={Boolean(documentItem)}
        onClose={() => setDocumentItem(null)}
        rows={
          documentItem?.weekRows ??
          (documentItem?.row ? [documentItem.row] : null)
        }
        row={documentItem?.row ?? null}
        weekOf={documentItem?.row?.week_of ?? ''}
        weeklyReflection={documentItem?.weeklyReflection ?? null}
        internName={documentItem?.internName}
        studentIdNo={documentItem?.studentIdNo}
        course={documentItem?.course}
        yearLevel={documentItem?.yearLevel}
        schoolName={documentItem?.schoolName}
        internshipType={documentItem?.internshipType}
        hostOrganization={documentItem?.hostOrganization}
        companyName={documentItem?.companyName}
        departmentOffice={documentItem?.departmentOffice}
        supervisorName={profile?.full_name}
        reviewerName={profile?.full_name}
        requiredHours={documentItem?.requiredHours}
        internshipStartDate={documentItem?.internshipStartDate}
        internshipEndDate={documentItem?.internshipEndDate}
      />
    </div>
  )
}
