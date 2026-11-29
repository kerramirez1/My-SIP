import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertMessage } from '../../components/AlertMessage'
import { FormField } from '../../components/FormField'
import { EditIcon, NavIcon, PaperclipIcon } from '../../components/Icons'
import { ReturnedRemarks } from '../../components/ReturnedRemarks'
import { StatusBadge } from '../../components/StatusBadge'
import { SubmissionDialog } from '../../components/SubmissionDialog'
import { useAuth } from '../../context/useAuth'
import { getDeadlineBadge } from '../../lib/internDashboardUtils'
import {
  buildAttachmentFileName,
  getAttachmentDisplayName,
  getReviewResetPayload,
  hasReviewerFeedbackStatus,
  isEditableSubmissionStatus,
  splitFilenameForDisplay,
} from '../../lib/submissionHelpers'
import { supabase } from '../../lib/supabaseClient'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useFormValidationSync } from '../../lib/useFormValidationSync'
import { formatCalendarDate, getTodayIsoDate } from '../../lib/weekUtils'

const EMPTY_LIST_STATE = {
  loadedKey: '',
  items: [],
  assignerNames: {},
  error: '',
}

const DEADLINE_TONE_CLASSES = {
  overdue: 'text-error font-medium',
  today: 'text-accent font-medium',
  upcoming: 'text-ink-muted',
}

const PRIORITY_META = {
  high: {
    label: 'High',
    className: 'border-error-border/45 bg-error-tint text-error',
  },
  medium: {
    label: 'Medium',
    className: 'border-accent/35 bg-accent-tint text-accent',
  },
  low: {
    label: 'Low',
    className: 'border-rule bg-surface-subtle text-ink-muted',
  },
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

function PriorityBadge({ priority }) {
  const meta = PRIORITY_META[priority] ?? PRIORITY_META.medium
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${meta.className}`}
    >
      {meta.label}
    </span>
  )
}

function FileNameLabel({ objectPath }) {
  const displayName = getAttachmentDisplayName(objectPath)
  const { stem, extension } = splitFilenameForDisplay(displayName)
  return (
    <span className="filename-truncate text-xs text-ink-muted">
      <span>{stem}</span>
      {extension}
    </span>
  )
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

function getAssignerName(assignedBy, assignerNames) {
  if (assignedBy && assignerNames[assignedBy]) {
    return assignerNames[assignedBy]
  }
  return 'Your supervisor'
}

function extractIsoDatePart(timestamp) {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(timestamp ?? '').trim())
  return match ? match[1] : ''
}

function getTaskActionRank(row) {
  if (row.status === 'approved') return 3
  if (hasReviewerFeedbackStatus(row.status)) return 0
  if (!row.submitted_at) return 1
  return 2
}

export function TasksPage() {
  useDocumentTitle('Tasks')

  const { profile } = useAuth()
  const internId = profile?.id

  const [listState, setListState] = useState(EMPTY_LIST_STATE)
  const [reloadCounter, setReloadCounter] = useState(0)
  const [statusFilter, setStatusFilter] = useState('all')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [activeTask, setActiveTask] = useState(null)
  const [completionDescription, setCompletionDescription] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [removeExistingAttachment, setRemoveExistingAttachment] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [pageSuccess, setPageSuccess] = useState('')

  const [openingId, setOpeningId] = useState(null)
  const [attachmentError, setAttachmentError] = useState('')
  const [signedUrlsById, setSignedUrlsById] = useState({})

  const formRef = useRef(null)
  const completionInputRef = useRef(null)
  const fileInputRef = useRef(null)

  useFormValidationSync(formRef)

  const currentQueryKey = internId ? `${internId}:${reloadCounter}` : ''

  useEffect(() => {
    if (!supabase || !currentQueryKey) return undefined

    let active = true

    supabase
      .from('tasks')
      .select(
        'id, intern_id, assigned_by, title, description, task_date, deadline, priority, completion_description, submission_attachment_url, submitted_at, status, reviewed_by, reviewer_remarks, reviewed_at, created_at',
      )
      .eq('intern_id', internId)
      .order('deadline', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false })
      .then(async ({ data, error }) => {
        if (!active) return
        const rows = error ? [] : (data ?? [])
        const assignerIds = [
          ...new Set(rows.map((row) => row.assigned_by).filter(Boolean)),
        ]
        let assignerNames = {}

        if (!error && assignerIds.length > 0) {
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', assignerIds)

          if (!active) return
          if (Array.isArray(profilesData)) {
            assignerNames = Object.fromEntries(
              profilesData
                .filter((p) => p?.id && p?.full_name?.trim())
                .map((p) => [p.id, p.full_name.trim()]),
            )
          }
        }

        if (!active) return
        setListState({
          loadedKey: currentQueryKey,
          items: rows,
          assignerNames,
          error: error ? error.message : '',
        })
      })

    return () => {
      active = false
    }
  }, [currentQueryKey, internId])

  const loadingList = Boolean(
    supabase && currentQueryKey && listState.loadedKey !== currentQueryKey,
  )
  const hasLoaded = listState.loadedKey === currentQueryKey
  const assignerNames = hasLoaded ? listState.assignerNames : {}
  const listError = attachmentError || (hasLoaded ? listState.error : '')
  const todayIso = getTodayIsoDate()

  const { sortedItems, statusCounts, actionCounts } = useMemo(() => {
    const rawItems = hasLoaded ? listState.items : []

    const counts = { pending: 0, returned: 0, rejected: 0, approved: 0 }
    const summary = { toSubmit: 0, awaitingReview: 0 }

    for (const row of rawItems) {
      if (row.status === 'approved') {
        counts.approved += 1
      } else if (row.status === 'rejected') {
        counts.rejected += 1
        summary.toSubmit += 1
      } else if (row.status === 'returned') {
        counts.returned += 1
        summary.toSubmit += 1
      } else {
        counts.pending += 1
        if (row.submitted_at) summary.awaitingReview += 1
        else summary.toSubmit += 1
      }
    }

    const ordered = [...rawItems].sort((a, b) => {
      const rankDiff = getTaskActionRank(a) - getTaskActionRank(b)
      if (rankDiff !== 0) return rankDiff
      const dateA = a.deadline || a.task_date || '9999-12-31'
      const dateB = b.deadline || b.task_date || '9999-12-31'
      const deadlineDiff = String(dateA).localeCompare(String(dateB))
      if (deadlineDiff !== 0) return deadlineDiff
      return String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))
    })

    return { sortedItems: ordered, statusCounts: counts, actionCounts: summary }
  }, [hasLoaded, listState.items])

  const filteredItems = useMemo(() => {
    if (statusFilter === 'all') return sortedItems
    return sortedItems.filter((row) => row.status === statusFilter)
  }, [sortedItems, statusFilter])

  const filterButtons = [
    { key: 'all', label: 'All', count: sortedItems.length },
    { key: 'pending', label: 'Pending', count: statusCounts.pending },
    { key: 'returned', label: 'Returned', count: statusCounts.returned },
    ...(statusCounts.rejected > 0
      ? [{ key: 'rejected', label: 'Rejected', count: statusCounts.rejected }]
      : []),
    { key: 'approved', label: 'Approved', count: statusCounts.approved },
  ]

  function openSubmissionDialog(row) {
    if (!isEditableSubmissionStatus(row.status)) return
    setActiveTask(row)
    setCompletionDescription(row.completion_description ?? '')
    setSelectedFile(null)
    setRemoveExistingAttachment(false)
    setFormError('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    clearFormValidationClasses(formRef.current)
    setDialogOpen(true)
    window.requestAnimationFrame(() => completionInputRef.current?.focus())
  }

  const handleCloseDialog = useCallback(() => {
    setDialogOpen(false)
    setFormError('')
  }, [])

  async function handleSubmitCompletion(event) {
    event.preventDefault()

    if (!supabase || !internId || !activeTask) {
      setFormError('Unable to verify your intern profile session.')
      return
    }

    if (!isEditableSubmissionStatus(activeTask.status)) {
      setFormError('Approved tasks cannot be modified.')
      return
    }

    const trimmedCompletion = completionDescription.trim()
    if (!trimmedCompletion) {
      setFormError('Please describe your completed work before submitting.')
      setFieldInvalidFallback(completionInputRef.current, true)
      completionInputRef.current?.focus()
      return
    }

    setSaving(true)
    setFormError('')
    setPageSuccess('')

    let nextAttachmentPath = removeExistingAttachment
      ? null
      : (activeTask.submission_attachment_url ?? null)

    if (selectedFile) {
      const filePath = `${internId}/${buildAttachmentFileName(selectedFile.name)}`
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('attachments')
        .upload(filePath, selectedFile)

      if (uploadError) {
        setFormError(`Attachment upload failed: ${uploadError.message}`)
        setSaving(false)
        return
      }

      nextAttachmentPath = uploadData?.path ?? filePath
    }

    const wasReviewedBack = hasReviewerFeedbackStatus(activeTask.status)
    const previousAttachmentPath = activeTask.submission_attachment_url
    const { error: updateError } = await supabase
      .from('tasks')
      .update({
        completion_description: trimmedCompletion,
        submission_attachment_url: nextAttachmentPath,
        submitted_at: new Date().toISOString(),
        ...getReviewResetPayload(activeTask.status),
      })
      .eq('id', activeTask.id)
      .eq('intern_id', internId)
      .in('status', ['pending', 'returned', 'rejected'])

    if (updateError) {
      setFormError(`Could not submit task completion: ${updateError.message}`)
      setSaving(false)
      return
    }

    if (previousAttachmentPath && previousAttachmentPath !== nextAttachmentPath) {
      // Best-effort cleanup of the replaced/removed file: the submission
      // already succeeded, so a failed removal must never surface as a
      // failed submission.
      try {
        await supabase.storage
          .from('attachments')
          .remove([previousAttachmentPath])
      } catch {
        // Ignored — orphan cleanup is secondary to the successful save.
      }
    }

    setPageSuccess(
      wasReviewedBack
        ? 'Task completion resubmitted as pending for supervisor review.'
        : 'Task completion submitted.',
    )
    setSaving(false)
    setDialogOpen(false)
    setAttachmentError('')
    setReloadCounter((count) => count + 1)
  }

  async function handleOpenAttachment(row) {
    if (!supabase || !row.submission_attachment_url) return

    setOpeningId(row.id)
    setAttachmentError('')

    const { data, error } = await supabase.storage
      .from('attachments')
      .createSignedUrl(row.submission_attachment_url, 300)

    setOpeningId(null)

    if (error || !data?.signedUrl) {
      setAttachmentError(
        error?.message || 'Could not generate a signed download link.',
      )
      return
    }

    setSignedUrlsById((prev) => ({ ...prev, [row.id]: data.signedUrl }))

    const openedWindow = window.open(
      data.signedUrl,
      '_blank',
      'noopener,noreferrer',
    )
    if (!openedWindow) {
      setAttachmentError(
        'Pop-up blocked by your browser. Use the direct signed link shown next to the attachment.',
      )
    }
  }

  return (
    <div className="max-w-5xl space-y-5">
      <header>
        <h1
          id="main-content"
          tabIndex={-1}
          className="ledger-title text-[clamp(1.25rem,1.1rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
        >
          Tasks
        </h1>
        <p className="mt-1 text-xs leading-relaxed tabular-nums text-ink-muted sm:text-sm">
          {!loadingList && sortedItems.length > 0
            ? `${actionCounts.toSubmit} to submit · ${actionCounts.awaitingReview} awaiting review · ${statusCounts.approved} approved`
            : 'Review tasks assigned by your supervisor and submit your completion work.'}
        </p>
      </header>

      <div className={pageSuccess || listError ? 'space-y-3' : ''}>
        <AlertMessage message={pageSuccess} variant="success" />
        <AlertMessage message={listError} variant="error" />
      </div>

      <section aria-labelledby="tasks-list-heading" className="space-y-4">
        <h2 id="tasks-list-heading" className="visually-hidden">
          Tasks assigned to you
        </h2>

        {!loadingList && sortedItems.length > 0 ? (
          <search
            aria-label="Filter assigned tasks by status"
            className="flex items-center gap-4 overflow-x-auto border-b border-rule"
          >
            {filterButtons.map((btn) => {
              const active = statusFilter === btn.key
              return (
                <button
                  key={btn.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(btn.key)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1 border-b-2 pb-2 text-xs whitespace-nowrap transition-colors ${
                    active
                      ? 'border-accent font-semibold text-accent'
                      : 'border-transparent font-medium text-ink-muted hover:text-ink'
                  }`}
                >
                  <span>{btn.label}</span>
                  <span className="tabular-nums opacity-80">({btn.count})</span>
                </button>
              )
            })}
          </search>
        ) : null}

        {loadingList ? (
          <div className="flex items-center gap-3 rounded-2xl border border-rule bg-surface-subtle px-5 py-12 text-sm text-ink-muted">
            <progress aria-label="Loading tasks" className="loading-spinner" />
            <span>Loading assigned tasks…</span>
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="flex items-start gap-3 rounded-2xl border border-rule bg-surface-subtle px-5 py-10">
            <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-rule bg-surface text-ink-muted">
              <NavIcon name="tasks" className="size-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">
                No tasks assigned yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                Tasks assigned by your supervisor will appear here once posted.
              </p>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-8 text-sm text-ink-muted">
            No {statusFilter} tasks found.
          </div>
        ) : (
          <>
            {/* Minimal Hairline-Divided Mobile Task List (< md) */}
            <div className="divide-y divide-rule md:hidden">
              {filteredItems.map((row) => {
                const editable = isEditableSubmissionStatus(row.status)
                const effectiveDeadline = row.deadline || row.task_date
                const assignerName = getAssignerName(
                  row.assigned_by,
                  assignerNames,
                )
                const showDeadlineUrgency =
                  !row.submitted_at &&
                  row.status !== 'approved' &&
                  Boolean(effectiveDeadline)
                const deadlineBadge = showDeadlineUrgency
                  ? getDeadlineBadge(effectiveDeadline, todayIso)
                  : null
                const submittedDateIso = extractIsoDatePart(row.submitted_at)
                const signedUrl = signedUrlsById[row.id]
                const needsRevision = hasReviewerFeedbackStatus(row.status)
                const needsAction =
                  editable && (!row.submitted_at || needsRevision)
                const actionLabel = needsRevision
                  ? 'Resubmit work'
                  : row.submitted_at
                    ? 'Edit submission'
                    : 'Submit work'
                const attachmentName = getAttachmentDisplayName(
                  row.submission_attachment_url,
                )
                const priorityLabel =
                  PRIORITY_META[row.priority]?.label ?? PRIORITY_META.medium.label

                return (
                  <article key={row.id} className="space-y-2 py-4">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`tabular-nums ${
                          deadlineBadge
                            ? DEADLINE_TONE_CLASSES[deadlineBadge.tone]
                            : 'text-ink-muted'
                        }`}
                      >
                        {deadlineBadge
                          ? deadlineBadge.label
                          : effectiveDeadline
                            ? formatCalendarDate(effectiveDeadline)
                            : 'No deadline'}{' '}
                        · {priorityLabel}
                      </span>
                      <StatusBadge status={row.status} />
                    </div>

                    <div>
                      <h3 className="text-sm font-semibold leading-snug text-ink break-words">
                        {row.title}
                      </h3>
                      <p className="mt-0.5 text-xs text-ink-muted">
                        Assigned by {assignerName}
                      </p>
                    </div>

                    {row.description ? (
                      <p className="whitespace-pre-line text-xs leading-relaxed text-ink-muted break-words">
                        {row.description}
                      </p>
                    ) : null}

                    {row.completion_description ||
                    row.submission_attachment_url ||
                    row.submitted_at ? (
                      <div className="space-y-1 rounded-lg border border-rule bg-surface-subtle px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium text-ink">
                            Your submission
                          </span>
                          {submittedDateIso ? (
                            <time
                              dateTime={submittedDateIso}
                              className="tabular-nums text-ink-muted"
                            >
                              {formatCalendarDate(submittedDateIso)}
                            </time>
                          ) : null}
                        </div>
                        {row.completion_description ? (
                          <p className="whitespace-pre-line leading-relaxed text-ink-muted break-words">
                            {row.completion_description}
                          </p>
                        ) : null}
                        {row.submission_attachment_url ? (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              disabled={openingId === row.id}
                              onClick={() => handleOpenAttachment(row)}
                              className="inline-flex min-h-8 items-center gap-1 font-medium text-accent hover:underline hover:underline-offset-4 disabled:opacity-60"
                            >
                              <PaperclipIcon className="size-3.5" />
                              <span>
                                {openingId === row.id
                                  ? 'Generating link…'
                                  : attachmentName || 'View attachment'}
                              </span>
                            </button>
                            {signedUrl ? (
                              <a
                                href={signedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-ink underline underline-offset-2 hover:text-accent"
                              >
                                Direct link
                              </a>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {needsRevision ? (
                      <ReturnedRemarks
                        remarks={row.reviewer_remarks}
                        status={row.status}
                      />
                    ) : null}

                    <div className="pt-1">
                      {editable ? (
                        <button
                          type="button"
                          onClick={() => openSubmissionDialog(row)}
                          className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-[10px] px-4 text-xs font-medium ${
                            needsRevision
                              ? 'w-full bg-accent-solid text-on-accent hover:bg-accent-solid-hover'
                              : needsAction
                                ? 'bg-accent-solid text-on-accent hover:bg-accent-solid-hover'
                                : 'border border-input-border bg-surface text-ink hover:bg-surface-subtle'
                          }`}
                        >
                          <EditIcon className="size-3.5" />
                          <span>{actionLabel}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                          <LockIcon className="size-3.5" />
                          <span>Locked after approval</span>
                        </span>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>

            {/* Desktop Assigned Tasks Table (>= md) */}
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="tasks-list-heading"
              className="intern-card table-wrapper hidden overflow-hidden md:block"
            >
              <table className="submission-table is-compact intern-tasks-table">
                <caption className="visually-hidden">
                  Supervisor-assigned tasks and completion submission status
                </caption>
                <colgroup>
                  <col className="intern-tasks-col-main" />
                  <col className="intern-tasks-col-deadline" />
                  <col className="intern-tasks-col-priority" />
                  <col className="intern-tasks-col-status" />
                  <col className="intern-tasks-col-action" />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">Task & instructions</th>
                    <th scope="col" className="whitespace-nowrap">
                      Deadline
                    </th>
                    <th scope="col" className="whitespace-nowrap">
                      Priority
                    </th>
                    <th scope="col" className="whitespace-nowrap">
                      Status
                    </th>
                    <th scope="col" className="col-action whitespace-nowrap">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((row) => {
                    const editable = isEditableSubmissionStatus(row.status)
                    const effectiveDeadline = row.deadline || row.task_date
                    const assignerName = getAssignerName(
                      row.assigned_by,
                      assignerNames,
                    )
                    const showDeadlineUrgency =
                      !row.submitted_at &&
                      row.status !== 'approved' &&
                      Boolean(effectiveDeadline)
                    const deadlineBadge = showDeadlineUrgency
                      ? getDeadlineBadge(effectiveDeadline, todayIso)
                      : null
                    const submittedDateIso = extractIsoDatePart(row.submitted_at)
                    const signedUrl = signedUrlsById[row.id]
                    const needsAction =
                      editable &&
                      (!row.submitted_at || hasReviewerFeedbackStatus(row.status))
                    const actionLabel = hasReviewerFeedbackStatus(row.status)
                      ? 'Resubmit'
                      : row.submitted_at
                        ? 'Edit submission'
                        : 'Submit work'
                    const attachmentName = getAttachmentDisplayName(
                      row.submission_attachment_url,
                    )

                    return (
                      <tr key={row.id}>
                        <th
                          scope="row"
                          className="intern-task-primary-cell font-normal"
                        >
                          <div className="min-w-0 w-full">
                            <p className="text-sm font-semibold leading-snug text-ink break-words">
                              {row.title}
                            </p>
                            <p className="mt-0.5 text-xs font-normal text-ink-muted">
                              Assigned by {assignerName}
                            </p>

                            {row.description ? (
                              <p className="mt-2 whitespace-pre-line text-sm font-normal leading-[1.55] text-ink-muted text-pretty break-words">
                                {row.description}
                              </p>
                            ) : null}

                            {row.completion_description ||
                            row.submission_attachment_url ||
                            row.submitted_at ? (
                              <div className="mt-3 w-full rounded-lg border border-rule border-s-2 border-s-accent/55 bg-surface-subtle px-3.5 py-2.5 text-xs font-normal">
                                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                                  <p className="font-semibold text-ink">
                                    Your submission
                                  </p>
                                  {submittedDateIso ? (
                                    <p className="tabular-nums text-ink-muted">
                                      Submitted on{' '}
                                      <time dateTime={submittedDateIso}>
                                        {formatCalendarDate(submittedDateIso)}
                                      </time>
                                    </p>
                                  ) : null}
                                </div>
                                {row.completion_description ? (
                                  <p className="mt-1 whitespace-pre-line leading-[1.5] text-ink-muted text-pretty break-words">
                                    {row.completion_description}
                                  </p>
                                ) : null}
                                {row.submission_attachment_url ? (
                                  <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={openingId === row.id}
                                      onClick={() => handleOpenAttachment(row)}
                                      className="inline-flex min-h-7 items-center gap-1 font-medium text-accent underline underline-offset-4 hover:text-accent-hover disabled:opacity-60"
                                    >
                                      <PaperclipIcon className="size-3.5" />
                                      <span>
                                        {openingId === row.id
                                          ? 'Generating link…'
                                          : 'View attachment'}
                                        <span className="visually-hidden">
                                          {' '}
                                          {attachmentName} for {row.title}
                                        </span>
                                      </span>
                                    </button>
                                    <FileNameLabel
                                      objectPath={row.submission_attachment_url}
                                    />
                                    {signedUrl ? (
                                      <a
                                        href={signedUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-medium text-ink underline underline-offset-2 hover:text-accent"
                                      >
                                        Open signed link
                                        <span className="visually-hidden">
                                          {' '}
                                          for {row.title}
                                        </span>
                                      </a>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            ) : null}

                            {hasReviewerFeedbackStatus(row.status) ? (
                              <ReturnedRemarks
                                remarks={row.reviewer_remarks}
                                status={row.status}
                              />
                            ) : null}
                          </div>
                        </th>

                        <td data-label="Deadline" className="whitespace-nowrap">
                          <div className="flex flex-col">
                            <time
                              dateTime={effectiveDeadline}
                              className="text-sm font-medium tabular-nums text-ink"
                            >
                              {formatCalendarDate(effectiveDeadline)}
                            </time>
                            {deadlineBadge ? (
                              <span
                                className={`mt-0.5 text-xs tabular-nums ${DEADLINE_TONE_CLASSES[deadlineBadge.tone]}`}
                              >
                                {deadlineBadge.label}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td data-label="Priority" className="whitespace-nowrap">
                          <PriorityBadge priority={row.priority} />
                        </td>

                        <td data-label="Status" className="whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge status={row.status} />
                            {row.status === 'pending' ? (
                              <span className="text-xs text-ink-muted">
                                {row.submitted_at
                                  ? 'Awaiting review'
                                  : 'Not submitted'}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        <td
                          data-label="Action"
                          className="col-action whitespace-nowrap"
                        >
                          <div className="intern-task-action-wrap">
                            {editable ? (
                              <button
                                type="button"
                                onClick={() => openSubmissionDialog(row)}
                                className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 text-xs font-medium whitespace-nowrap transition-colors ${
                                  needsAction
                                    ? 'bg-accent-solid text-on-accent hover:bg-accent-solid-hover'
                                    : 'border border-rule bg-surface text-ink hover:bg-surface-subtle'
                                }`}
                              >
                                <EditIcon className="size-3.5" />
                                <span>{actionLabel}</span>
                                <span className="visually-hidden">
                                  {' '}
                                  for {row.title}
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-ink-muted">
                                <LockIcon className="size-3.5" />
                                <span>Locked</span>
                              </span>
                            )}
                          </div>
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
          hasReviewerFeedbackStatus(activeTask?.status)
            ? 'Resubmit task completion'
            : activeTask?.submitted_at
              ? 'Edit task submission'
              : 'Submit task completion'
        }
        description={
          hasReviewerFeedbackStatus(activeTask?.status)
            ? 'Submitting updates resets this task to Pending for supervisor re-review.'
            : 'Describe your completed work and attach an optional file for your supervisor.'
        }
        onClose={handleCloseDialog}
      >
        {activeTask ? (
          <div className="mb-4 rounded-[5px] border border-rule bg-surface-subtle px-3.5 py-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-ink">
                {activeTask.title}
              </p>
              <PriorityBadge priority={activeTask.priority} />
            </div>
            {activeTask.description ? (
              <p className="mt-1.5 whitespace-pre-line text-ink-muted text-pretty">
                {activeTask.description}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted">
              <p className="tabular-nums">
                Deadline:{' '}
                <span className="font-medium text-ink">
                  {formatCalendarDate(
                    activeTask.deadline || activeTask.task_date,
                  )}
                </span>
              </p>
              <span aria-hidden="true" className="h-3 w-px bg-rule" />
              <p>
                Assigned by{' '}
                <span className="font-medium text-ink">
                  {getAssignerName(activeTask.assigned_by, assignerNames)}
                </span>
              </p>
            </div>
          </div>
        ) : null}

        <div className={formError ? 'mb-4' : ''}>
          <AlertMessage message={formError} variant="error" />
        </div>

        <form
          ref={formRef}
          aria-label="Task completion"
          onSubmit={handleSubmitCompletion}
          noValidate
          className="space-y-4"
        >
          <FormField
            inputRef={completionInputRef}
            id="task-completion-description"
            name="completion_description"
            label="Completion description"
            multiline
            rows={4}
            autoFocus
            required
            placeholder="Summarize what you completed and any notes for your supervisor."
            validationMessage="Enter a completion description before submitting."
            value={completionDescription}
            onChange={(event) => {
              setCompletionDescription(event.target.value)
              setFieldInvalidFallback(completionInputRef.current, false)
              if (formError) setFormError('')
            }}
          />

          <div className="field-group flex flex-col gap-1.5">
            <label
              htmlFor="task-submission-attachment"
              className="text-sm font-medium leading-[1.4] text-ink"
            >
              Submission attachment (optional)
            </label>
            <span
              id="task-submission-attachment-hint"
              className="text-xs leading-[1.4] text-ink-muted"
            >
              Uploaded privately to your intern folder and opened via signed
              URLs.
            </span>

            {activeTask?.submission_attachment_url ? (
              <div className="my-1 flex flex-wrap items-center justify-between gap-2 rounded-[5px] border border-rule bg-surface-subtle px-3 py-2 text-xs text-ink">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="shrink-0">Current file:</span>
                  <FileNameLabel
                    objectPath={activeTask.submission_attachment_url}
                  />
                </div>
                <label className="branded-checkbox-label inline-flex items-center gap-2 font-medium text-ink-muted">
                  <input
                    type="checkbox"
                    checked={removeExistingAttachment}
                    disabled={Boolean(selectedFile)}
                    onChange={(event) =>
                      setRemoveExistingAttachment(event.target.checked)
                    }
                    className="branded-checkbox size-4"
                  />
                  <span>Remove current file</span>
                </label>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                id="task-submission-attachment"
                name="submission_attachment"
                type="file"
                aria-invalid="false"
                aria-describedby="task-submission-attachment-hint"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  setSelectedFile(file)
                  if (file) setRemoveExistingAttachment(false)
                  if (formError) setFormError('')
                }}
                className="form-control min-h-11 flex-1 rounded-[5px] border border-input-border bg-surface px-2.5 py-2 text-xs text-ink file:me-3 file:min-h-8 file:cursor-pointer file:rounded-[4px] file:border file:border-rule file:bg-surface-subtle file:px-3 file:py-1 file:text-xs file:font-medium file:text-ink hover:file:bg-canvas"
              />
              {selectedFile ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null)
                    if (fileInputRef.current) fileInputRef.current.value = ''
                  }}
                  className="inline-flex min-h-10 items-center justify-center rounded-[5px] border border-rule bg-surface px-3 text-xs font-medium text-ink-muted hover:bg-surface-subtle hover:text-ink"
                >
                  Clear file
                </button>
              ) : null}
            </div>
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
                ? 'Submitting…'
                : hasReviewerFeedbackStatus(activeTask?.status)
                  ? 'Resubmit completion'
                  : 'Submit completion'}
            </button>
          </div>
        </form>
      </SubmissionDialog>
    </div>
  )
}
