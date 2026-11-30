import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertMessage } from '../../components/AlertMessage'
import { FormField } from '../../components/FormField'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  EditIcon,
  NavIcon,
  PlusIcon,
} from '../../components/Icons'
import { ReturnedRemarks } from '../../components/ReturnedRemarks'
import { StatusBadge } from '../../components/StatusBadge'
import { SubmissionDialog } from '../../components/SubmissionDialog'
import { useAuth } from '../../context/useAuth'
import {
  DEFAULT_BREAK_MINUTES,
  computeElapsedMinutes,
  formatDecimalHours,
  formatDurationMinutes,
  formatWallClockTime,
  toTimeInputValue,
} from '../../lib/attendanceUtils'
import {
  getReviewResetPayload,
  hasReviewerFeedbackStatus,
  isEditableSubmissionStatus,
} from '../../lib/submissionHelpers'
import { supabase } from '../../lib/supabaseClient'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useFormValidationSync } from '../../lib/useFormValidationSync'
import {
  formatCalendarDate,
  formatWeekRange,
  getMondayOfWeek,
  getTodayIsoDate,
  shiftIsoDate,
} from '../../lib/weekUtils'

const EMPTY_LIST_STATE = {
  loadedKey: '',
  items: [],
  error: '',
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

function getWeekdayLabel(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate ?? '').trim())
  if (!match) return ''
  if (typeof globalThis.Temporal?.PlainDate?.from === 'function') {
    try {
      const plain = globalThis.Temporal.PlainDate.from(isoDate)
      return WEEKDAY_NAMES[plain.dayOfWeek % 7] ?? ''
    } catch {
      return ''
    }
  }
  const utc = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  )
  return WEEKDAY_NAMES[utc.getUTCDay()] ?? ''
}

function clearFormValidationClasses(form) {
  if (!form) return
  for (const field of form.querySelectorAll('.form-control')) {
    field.classList.remove('user-invalid-fallback')
    field.setAttribute('aria-invalid', 'false')
    field.closest('.field-group')?.classList.remove('has-error-fallback')
  }
}

function setFieldInvalidFallback(input, invalid) {
  if (!input) return
  input.classList.toggle('user-invalid-fallback', invalid)
  input.setAttribute('aria-invalid', invalid ? 'true' : 'false')
  input.closest('.field-group')?.classList.toggle('has-error-fallback', invalid)
}

function parseBreakMinutesInput(rawValue) {
  const text = String(rawValue ?? '').trim()
  if (text === '' || !/^-?\d+$/.test(text)) {
    return { valid: false, value: null }
  }
  const parsed = Number(text)
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 240) {
    return { valid: false, value: parsed }
  }
  return { valid: true, value: parsed }
}

function LockIcon({ className = 'size-3.5 shrink-0' }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
    >
      <rect x="4.5" y="9" width="11" height="7.5" />
      <path d="M7 9V6.75a3 3 0 0 1 6 0V9" strokeLinecap="square" />
    </svg>
  )
}

function formatBreakLabel(breakMinutes) {
  const safeBreak = breakMinutes ?? DEFAULT_BREAK_MINUTES
  return safeBreak === 0 ? 'No break' : `Break: ${safeBreak} min`
}

export function WeeklyAttendancePage() {
  useDocumentTitle('Weekly Attendance')

  const { profile } = useAuth()
  const internId = profile?.id

  const initialToday = getTodayIsoDate()
  const [filterDate, setFilterDate] = useState(initialToday)
  const selectedWeekOf =
    getMondayOfWeek(filterDate) || getMondayOfWeek(initialToday)

  const [listState, setListState] = useState(EMPTY_LIST_STATE)
  const [reloadCounter, setReloadCounter] = useState(0)

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingRow, setEditingRow] = useState(null)
  const [attendanceDate, setAttendanceDate] = useState(initialToday)
  const [timeIn, setTimeIn] = useState('08:00')
  const [timeOut, setTimeOut] = useState('')
  const [breakMinutes, setBreakMinutes] = useState(String(DEFAULT_BREAK_MINUTES))
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [pageSuccess, setPageSuccess] = useState('')

  const formRef = useRef(null)
  const dateInputRef = useRef(null)
  const timeInInputRef = useRef(null)
  const timeOutInputRef = useRef(null)
  const breakInputRef = useRef(null)

  useFormValidationSync(formRef)

  const formWeekOf = getMondayOfWeek(attendanceDate)
  const parsedBreak = parseBreakMinutesInput(breakMinutes)
  const rawPreviewMinutes = computeElapsedMinutes(timeIn, timeOut, 0)
  const isTimeRangeInvalid =
    Boolean(timeIn && timeOut) &&
    rawPreviewMinutes !== null &&
    rawPreviewMinutes < 0
  const isBreakTooLong =
    !isTimeRangeInvalid &&
    parsedBreak.valid &&
    rawPreviewMinutes !== null &&
    ((rawPreviewMinutes > 0 && parsedBreak.value >= rawPreviewMinutes) ||
      (rawPreviewMinutes === 0 && parsedBreak.value > 0))
  const previewMinutes =
    parsedBreak.valid && !isTimeRangeInvalid && !isBreakTooLong
      ? computeElapsedMinutes(timeIn, timeOut, parsedBreak.value)
      : null

  const currentQueryKey =
    internId && selectedWeekOf
      ? `${internId}:${selectedWeekOf}:${reloadCounter}`
      : ''

  useEffect(() => {
    if (!supabase || !currentQueryKey) return undefined

    let active = true

    supabase
      .from('weekly_attendance')
      .select(
        'id, intern_id, attendance_date, time_in, time_out, break_minutes, week_of, status, reviewed_by, reviewer_remarks, reviewed_at, created_at',
      )
      .eq('intern_id', internId)
      .eq('week_of', selectedWeekOf)
      .order('attendance_date', { ascending: true })
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (!active) return
        setListState({
          loadedKey: currentQueryKey,
          items: error ? [] : (data ?? []),
          error: error ? error.message : '',
        })
      })

    return () => {
      active = false
    }
  }, [currentQueryKey, internId, selectedWeekOf])

  const loadingList = Boolean(
    supabase && currentQueryKey && listState.loadedKey !== currentQueryKey,
  )
  const items = listState.loadedKey === currentQueryKey ? listState.items : []
  const listError = listState.loadedKey === currentQueryKey ? listState.error : ''

  const summary = items.reduce(
    (acc, row) => {
      const elapsed = computeElapsedMinutes(
        row.time_in,
        row.time_out,
        row.break_minutes ?? DEFAULT_BREAK_MINUTES,
      )
      if (row.status === 'approved' && elapsed !== null && elapsed > 0) {
        acc.totalMinutes += elapsed
      }
      if (row.status === 'approved') acc.approved += 1
      else if (row.status === 'rejected') acc.rejected += 1
      else if (row.status === 'returned') acc.returned += 1
      else acc.pending += 1
      if (!row.time_out) acc.open += 1
      return acc
    },
    {
      totalMinutes: 0,
      pending: 0,
      returned: 0,
      rejected: 0,
      approved: 0,
      open: 0,
    },
  )

  function resetForm(targetDate = filterDate) {
    setEditingRow(null)
    setAttendanceDate(targetDate)
    setTimeIn('08:00')
    setTimeOut('')
    setBreakMinutes(String(DEFAULT_BREAK_MINUTES))
    setFormError('')
    clearFormValidationClasses(formRef.current)
  }

  function openCreateDialog() {
    resetForm(filterDate || getTodayIsoDate())
    setDialogOpen(true)
    window.requestAnimationFrame(() => dateInputRef.current?.focus())
  }

  function openEditDialog(row) {
    if (!isEditableSubmissionStatus(row.status)) return
    setEditingRow(row)
    setAttendanceDate(row.attendance_date)
    setTimeIn(toTimeInputValue(row.time_in))
    setTimeOut(toTimeInputValue(row.time_out))
    setBreakMinutes(String(row.break_minutes ?? DEFAULT_BREAK_MINUTES))
    setFormError('')
    clearFormValidationClasses(formRef.current)
    setDialogOpen(true)
    window.requestAnimationFrame(() => {
      const targetRef = row.time_out ? dateInputRef : timeOutInputRef
      targetRef.current?.focus()
    })
  }

  const handleCloseDialog = useCallback(() => {
    setDialogOpen(false)
    setFormError('')
  }, [])

  function handleWeekShift(deltaDays) {
    const baseMonday = selectedWeekOf || getMondayOfWeek(getTodayIsoDate())
    setPageSuccess('')
    setFilterDate(shiftIsoDate(baseMonday, deltaDays))
  }

  async function handleSubmit(event) {
    event.preventDefault()

    if (!supabase || !internId) {
      setFormError('Unable to verify your intern profile session.')
      return
    }

    if (!attendanceDate || !formWeekOf) {
      setFormError('Please select a valid attendance date.')
      dateInputRef.current?.focus()
      return
    }

    if (!timeIn) {
      setFormError('Please enter your time in.')
      setFieldInvalidFallback(timeInInputRef.current, true)
      timeInInputRef.current?.focus()
      return
    }

    if (computeElapsedMinutes(timeIn, timeIn, 0) === null) {
      setFormError('Please enter a valid wall-clock time for time in.')
      setFieldInvalidFallback(timeInInputRef.current, true)
      timeInInputRef.current?.focus()
      return
    }

    const hasTimeOut = Boolean(timeOut)
    let elapsedMinutes = null

    if (hasTimeOut) {
      elapsedMinutes = computeElapsedMinutes(timeIn, timeOut, 0)
      if (elapsedMinutes === null) {
        setFormError('Please enter a valid wall-clock time for time out.')
        setFieldInvalidFallback(timeOutInputRef.current, true)
        timeOutInputRef.current?.focus()
        return
      }

      if (elapsedMinutes < 0) {
        setFormError('Time out cannot be earlier than time in.')
        setFieldInvalidFallback(timeOutInputRef.current, true)
        timeOutInputRef.current?.focus()
        return
      }
    }

    const breakCheck = parseBreakMinutesInput(breakMinutes)
    if (!breakCheck.valid) {
      setFormError('Lunch break must be a whole number from 0 to 240 minutes.')
      setFieldInvalidFallback(breakInputRef.current, true)
      breakInputRef.current?.focus()
      return
    }

    if (
      hasTimeOut &&
      elapsedMinutes !== null &&
      ((elapsedMinutes > 0 && breakCheck.value >= elapsedMinutes) ||
        (elapsedMinutes === 0 && breakCheck.value > 0))
    ) {
      setFormError(
        'Lunch break cannot be longer than the time between time in and time out.',
      )
      setFieldInvalidFallback(breakInputRef.current, true)
      breakInputRef.current?.focus()
      return
    }

    if (editingRow && !isEditableSubmissionStatus(editingRow.status)) {
      setFormError('Approved attendance entries cannot be edited.')
      return
    }

    setSaving(true)
    setFormError('')
    setPageSuccess('')

    const storedTimeOut = hasTimeOut ? timeOut : null

    if (editingRow) {
      const wasReviewedBack = hasReviewerFeedbackStatus(editingRow.status)
      const completedMissingOut = !editingRow.time_out && hasTimeOut
      const { error: updateError } = await supabase
        .from('weekly_attendance')
        .update({
          attendance_date: attendanceDate,
          time_in: timeIn,
          time_out: storedTimeOut,
          break_minutes: breakCheck.value,
          week_of: formWeekOf,
          ...getReviewResetPayload(editingRow.status),
        })
        .eq('id', editingRow.id)
        .eq('intern_id', internId)
        .in('status', ['pending', 'returned', 'rejected'])

      if (updateError) {
        setFormError(
          updateError.code === '23505'
            ? 'An attendance entry already exists for this date.'
            : `Could not update attendance entry: ${updateError.message}`,
        )
        setSaving(false)
        return
      }

      setPageSuccess(
        wasReviewedBack
          ? 'Attendance entry updated and resubmitted as pending.'
          : completedMissingOut
            ? 'Time out recorded. Entry is now ready for supervisor review.'
            : 'Attendance entry updated.',
      )
    } else {
      const { error: insertError } = await supabase
        .from('weekly_attendance')
        .insert({
          intern_id: internId,
          attendance_date: attendanceDate,
          time_in: timeIn,
          time_out: storedTimeOut,
          break_minutes: breakCheck.value,
          week_of: formWeekOf,
          status: 'pending',
        })

      if (insertError) {
        setFormError(
          insertError.code === '23505'
            ? 'An attendance entry already exists for this date. Edit the existing entry instead.'
            : `Could not save attendance entry: ${insertError.message}`,
        )
        setSaving(false)
        return
      }

      setPageSuccess(
        hasTimeOut
          ? 'Attendance entry added.'
          : 'Time in logged. Add your time out at the end of your shift.',
      )
    }

    const savedWeekOf = formWeekOf
    resetForm(savedWeekOf)
    setSaving(false)
    setDialogOpen(false)

    if (savedWeekOf !== selectedWeekOf) {
      setFilterDate(savedWeekOf)
    } else {
      setReloadCounter((count) => count + 1)
    }
  }

  const weekSpanLabel = formatWeekRange(selectedWeekOf, 5)

  return (
    <div className="max-w-5xl space-y-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1
            id="main-content"
            tabIndex={-1}
            className="ledger-title text-[clamp(1.25rem,1.1rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
          >
            Attendance
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
            Monday–Saturday daily time log
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateDialog}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-[10px] bg-accent-solid px-3.5 py-2 text-xs font-medium text-on-accent hover:bg-accent-solid-hover sm:px-4 sm:text-sm"
        >
          <PlusIcon className="size-4" />
          <span>Log time</span>
        </button>
      </header>

      <div className={pageSuccess || listError ? 'space-y-3' : ''}>
        <AlertMessage message={pageSuccess} variant="success" />
        <AlertMessage message={listError} variant="error" />
      </div>

      <section aria-labelledby="attendance-list-heading" className="space-y-4">
        {/* Minimal Week Switcher */}
        <div className="flex flex-col gap-2.5 rounded-[12px] border border-rule bg-surface-subtle p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <button
              type="button"
              onClick={() => handleWeekShift(-7)}
              aria-label="Previous week"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-ink hover:bg-surface"
            >
              <ChevronLeftIcon className="size-4" />
            </button>
            <div className="min-w-0 text-center sm:text-start">
              <h2
                id="attendance-list-heading"
                className="text-sm font-semibold tabular-nums text-ink"
              >
                {weekSpanLabel}
              </h2>
              <p className="text-xs tabular-nums text-ink-muted">
                Week of {selectedWeekOf}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleWeekShift(7)}
              aria-label="Next week"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-ink hover:bg-surface"
            >
              <ChevronRightIcon className="size-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2.5 sm:border-t-0 sm:pt-0">
            <button
              type="button"
              onClick={() => {
                setPageSuccess('')
                setFilterDate(getTodayIsoDate())
              }}
              className="inline-flex min-h-9 items-center rounded-lg border border-rule bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle"
            >
              This week
            </button>

            <label
              htmlFor="attendance-week-selector"
              className="visually-hidden"
            >
              Select date within week
            </label>
            <input
              id="attendance-week-selector"
              type="date"
              value={filterDate}
              onChange={(event) => {
                if (event.target.value) {
                  setPageSuccess('')
                  setFilterDate(event.target.value)
                }
              }}
              className="form-control min-h-9 min-w-0 flex-1 rounded-lg border border-input-border bg-surface px-2.5 py-1 text-xs tabular-nums text-ink sm:flex-initial"
            />
          </div>
        </div>

        {/* Quiet Cobalt-Tinted Summary Strip */}
        <dl
          aria-label="Weekly summary"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent-tint px-4 py-3"
        >
          <div className="min-w-0">
            <dt className="text-xs font-medium text-ink">Rendered this week</dt>
            <dd className="mt-0.5 text-xs tabular-nums text-ink-muted">
              {loadingList
                ? 'Loading…'
                : items.length === 0
                  ? 'No entries logged'
                  : `${items.length} ${items.length === 1 ? 'entry' : 'entries'} · ${summary.approved} approved · ${summary.pending} pending${
                      summary.open > 0
                        ? ` (${summary.open} missing time out)`
                        : ''
                    }${
                      summary.returned + summary.rejected > 0
                        ? ` · ${summary.returned + summary.rejected} returned`
                        : ''
                    }`}
            </dd>
          </div>

          <dd className="text-xl font-semibold tabular-nums text-accent sm:text-2xl">
            {loadingList ? '—' : formatDurationMinutes(summary.totalMinutes)}
          </dd>
        </dl>

        {loadingList ? (
          <div className="flex items-center gap-3 rounded-2xl border border-rule bg-surface-subtle px-5 py-10 text-sm text-ink-muted">
            <progress
              aria-label="Loading weekly attendance"
              className="loading-spinner"
            />
            <span>Loading attendance entries…</span>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-rule bg-surface-subtle px-5 py-10 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-rule bg-surface text-ink-muted">
                <NavIcon name="attendance" className="size-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink">
                  No attendance logged for this week
                </p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Record your daily time in and time out for {weekSpanLabel}.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={openCreateDialog}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-[10px] bg-accent-solid px-4 text-xs font-medium text-on-accent hover:bg-accent-solid-hover"
            >
              <PlusIcon className="size-4" />
              <span>Log time</span>
            </button>
          </div>
        ) : (
          <>
            {/* Minimal Hairline-Divided Mobile DTR List (< md) */}
            <div className="divide-y divide-rule border-t border-rule md:hidden">
              {items.map((row) => {
                const editable = isEditableSubmissionStatus(row.status)
                const missingTimeOut = !row.time_out
                const elapsed = computeElapsedMinutes(
                  row.time_in,
                  row.time_out,
                  row.break_minutes ?? DEFAULT_BREAK_MINUTES,
                )
                const weekday = getWeekdayLabel(row.attendance_date)
                const needsRevision = hasReviewerFeedbackStatus(row.status)

                return (
                  <article key={row.id} className="space-y-2 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold tabular-nums text-ink">
                          {weekday ? `${weekday.slice(0, 3)}, ` : ''}
                          <time dateTime={row.attendance_date}>
                            {formatCalendarDate(row.attendance_date)}
                          </time>
                        </h3>
                        <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                          {formatWallClockTime(row.time_in)} –{' '}
                          {formatWallClockTime(row.time_out)} ·{' '}
                          {formatBreakLabel(row.break_minutes)}
                        </p>
                      </div>

                      <div className="shrink-0 text-end">
                        <p
                          className={`text-sm tabular-nums ${
                            elapsed !== null && elapsed >= 0
                              ? 'font-semibold text-ink'
                              : 'font-medium text-ink-muted'
                          }`}
                        >
                          {elapsed !== null && elapsed >= 0
                            ? formatDurationMinutes(elapsed)
                            : missingTimeOut
                              ? 'In progress'
                              : '—'}
                        </p>
                        <div className="mt-0.5 flex justify-end">
                          <StatusBadge status={row.status} />
                        </div>
                      </div>
                    </div>

                    {needsRevision ? (
                      <ReturnedRemarks
                        remarks={row.reviewer_remarks}
                        status={row.status}
                      />
                    ) : null}

                    <div className="flex items-center justify-between gap-2 pt-0.5 text-xs">
                      {editable ? (
                        <>
                          <span className="text-ink-muted">
                            {needsRevision
                              ? 'Revision needed'
                              : missingTimeOut
                                ? 'Clocked in · add time out at shift end'
                                : 'Awaiting review'}
                          </span>
                          <button
                            type="button"
                            onClick={() => openEditDialog(row)}
                            className="inline-flex min-h-9 items-center gap-1 font-semibold text-accent hover:text-accent-hover"
                          >
                            <EditIcon className="size-3.5" />
                            <span>
                              {missingTimeOut
                                ? 'Add time out'
                                : needsRevision
                                  ? 'Edit and resubmit'
                                  : 'Edit'}
                            </span>
                          </button>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-ink-muted">
                          <LockIcon className="size-3.5" />
                          <span>Locked after approval</span>
                        </span>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>

            {/* Desktop Attendance Table (>= md) */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="attendance-list-heading"
              className="intern-card table-wrapper hidden overflow-hidden md:block"
            >
              <table className="submission-table">
                <caption className="visually-hidden">
                  Weekly attendance entries for {weekSpanLabel}
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-44">
                      Date
                    </th>
                    <th scope="col" className="w-32">
                      Time In
                    </th>
                    <th scope="col" className="w-32">
                      Time Out
                    </th>
                    <th scope="col" className="w-36">
                      Hours
                    </th>
                    <th scope="col">Status</th>
                    <th scope="col" className="col-action w-32">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => {
                    const editable = isEditableSubmissionStatus(row.status)
                    const missingTimeOut = !row.time_out
                    const elapsed = computeElapsedMinutes(
                      row.time_in,
                      row.time_out,
                      row.break_minutes ?? DEFAULT_BREAK_MINUTES,
                    )
                    const weekday = getWeekdayLabel(row.attendance_date)

                    return (
                      <tr key={row.id}>
                        <td data-label="Date" className="whitespace-nowrap">
                          <div className="flex flex-col">
                            <time
                              dateTime={row.attendance_date}
                              className="text-sm font-medium tabular-nums text-ink"
                            >
                              {formatCalendarDate(row.attendance_date)}
                            </time>
                            {weekday ? (
                              <span className="mt-0.5 text-xs text-ink-muted">
                                {weekday}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td
                          data-label="Time In"
                          className="whitespace-nowrap text-sm tabular-nums text-ink"
                        >
                          {formatWallClockTime(row.time_in)}
                        </td>

                        <td data-label="Time Out" className="whitespace-nowrap">
                          <div className="flex flex-col">
                            <span className="text-sm tabular-nums text-ink">
                              {formatWallClockTime(row.time_out)}
                            </span>
                            <span className="mt-0.5 text-xs tabular-nums text-ink-muted">
                              {formatBreakLabel(row.break_minutes)}
                            </span>
                          </div>
                        </td>

                        <td data-label="Hours" className="whitespace-nowrap">
                          {elapsed !== null && elapsed >= 0 ? (
                            <div className="flex flex-col">
                              <span className="text-sm font-medium tabular-nums text-ink">
                                {formatDurationMinutes(elapsed)}
                              </span>
                              <span className="mt-0.5 text-xs tabular-nums text-ink-muted">
                                {formatDecimalHours(elapsed)}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-ink-muted">
                              {missingTimeOut ? 'In progress' : '—'}
                            </span>
                          )}
                        </td>

                        <td data-label="Status">
                          <div className="min-w-0">
                            <StatusBadge status={row.status} />
                            {missingTimeOut &&
                            editable &&
                            !hasReviewerFeedbackStatus(row.status) ? (
                              <p className="mt-1 text-xs text-ink-muted">
                                Add time out at shift end
                              </p>
                            ) : null}
                            {hasReviewerFeedbackStatus(row.status) ? (
                              <ReturnedRemarks
                                remarks={row.reviewer_remarks}
                                status={row.status}
                              />
                            ) : null}
                          </div>
                        </td>

                        <td data-label="Action" className="col-action">
                          {editable ? (
                            <button
                              type="button"
                              onClick={() => openEditDialog(row)}
                              className={`inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-medium ${
                                missingTimeOut
                                  ? 'border-accent/40 bg-accent-tint text-accent hover:bg-accent-solid hover:text-on-accent'
                                  : 'border-rule bg-surface text-ink hover:bg-surface-subtle'
                              }`}
                            >
                              <EditIcon className="size-3.5" />
                              <span>
                                {missingTimeOut ? 'Add time out' : 'Edit'}
                              </span>
                              <span className="visually-hidden">
                                {' '}
                                attendance for{' '}
                                {formatCalendarDate(row.attendance_date)}
                              </span>
                            </button>
                          ) : (
                            <span className="text-xs text-ink-muted">Locked</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <SubmissionDialog
        open={dialogOpen}
        title={
          editingRow
            ? !editingRow.time_out
              ? 'Add time out'
              : 'Edit entry'
            : 'Add entry'
        }
        description={
          hasReviewerFeedbackStatus(editingRow?.status)
            ? 'Saving changes resets this entry to Pending for supervisor re-review.'
            : 'Leave Time out blank when clocking in, then update it at the end of your shift.'
        }
        onClose={handleCloseDialog}
      >
        <div className={formError ? 'mb-4' : ''}>
          <AlertMessage message={formError} variant="error" />
        </div>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="space-y-4"
        >
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[11.5rem_1fr]">
            <FormField
              inputRef={dateInputRef}
              id="attendance-date"
              name="attendance_date"
              label="Date"
              type="date"
              autoFocus
              required
              validationMessage="Select an attendance date."
              value={attendanceDate}
              onChange={(event) => {
                setAttendanceDate(event.target.value)
                if (formError) setFormError('')
              }}
            />

            <div className="flex min-h-11 flex-col justify-center rounded-[5px] border border-rule bg-surface-subtle px-3.5 py-2">
              <span className="text-xs text-ink-muted">Assigned week</span>
              <span className="text-xs font-medium tabular-nums text-ink">
                {formWeekOf
                  ? `${formatWeekRange(formWeekOf, 5)} (${formWeekOf})`
                  : 'Select a date'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              inputRef={timeInInputRef}
              id="attendance-time-in"
              name="time_in"
              label="Time in"
              type="time"
              required
              validationMessage="Enter your time in."
              value={timeIn}
              onChange={(event) => {
                setTimeIn(event.target.value)
                setFieldInvalidFallback(timeInInputRef.current, false)
                setFieldInvalidFallback(timeOutInputRef.current, false)
                setFieldInvalidFallback(breakInputRef.current, false)
                if (formError) setFormError('')
              }}
            />

            <FormField
              inputRef={timeOutInputRef}
              id="attendance-time-out"
              name="time_out"
              label="Time out (optional)"
              type="time"
              min={timeIn || undefined}
              validationMessage={
                isTimeRangeInvalid
                  ? 'Time out cannot be earlier than time in.'
                  : undefined
              }
              value={timeOut}
              onChange={(event) => {
                setTimeOut(event.target.value)
                setFieldInvalidFallback(timeOutInputRef.current, false)
                setFieldInvalidFallback(breakInputRef.current, false)
                if (formError) setFormError('')
              }}
            />
          </div>

          <FormField
            inputRef={breakInputRef}
            id="attendance-break-minutes"
            name="break_minutes"
            label="Lunch break (minutes)"
            type="number"
            inputMode="numeric"
            min={0}
            max={240}
            step={5}
            required
            hint="Enter 0 if you took no break. The usual lunch break is 60."
            validationMessage={
              isBreakTooLong
                ? 'Lunch break cannot be longer than the time between time in and time out.'
                : 'Lunch break must be a whole number from 0 to 240 minutes.'
            }
            value={breakMinutes}
            onChange={(event) => {
              setBreakMinutes(event.target.value)
              setFieldInvalidFallback(breakInputRef.current, false)
              if (formError) setFormError('')
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-rule bg-surface-subtle px-3.5 py-2.5 text-xs">
            <span className="font-medium text-ink-muted">
              {parsedBreak.valid
                ? `Rendered hours (${parsedBreak.value} min break deducted)`
                : 'Rendered hours'}
            </span>
            {isTimeRangeInvalid ? (
              <span className="font-medium text-error">
                Time out cannot be earlier than time in
              </span>
            ) : !parsedBreak.valid ? (
              <span className="font-medium text-error">
                Enter a whole number from 0 to 240 minutes
              </span>
            ) : isBreakTooLong ? (
              <span className="font-medium text-error">
                Break cannot be longer than shift duration
              </span>
            ) : !timeIn ? (
              <span className="text-ink-muted">Enter time in</span>
            ) : !timeOut ? (
              <span className="font-medium text-ink-muted">
                In progress — add time out at shift end
              </span>
            ) : previewMinutes !== null ? (
              <span className="font-semibold tabular-nums text-ink">
                {formatDurationMinutes(previewMinutes)} (
                {formatDecimalHours(previewMinutes)})
              </span>
            ) : (
              <span className="text-ink-muted">Enter valid times</span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-rule pt-4">
            <button
              type="button"
              onClick={handleCloseDialog}
              className="inline-flex min-h-10 items-center justify-center rounded-[5px] border border-rule bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-10 items-center justify-center rounded-[5px] bg-accent-solid px-4 text-sm font-medium text-on-accent hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-65"
            >
              {saving
                ? 'Saving…'
                : editingRow
                  ? 'Save changes'
                  : 'Add entry'}
            </button>
          </div>
        </form>
      </SubmissionDialog>
    </div>
  )
}
