import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertMessage } from '../../components/AlertMessage'
import { FormField } from '../../components/FormField'
import { EditIcon, LogoutIcon } from '../../components/Icons'
import { SubmissionDialog } from '../../components/SubmissionDialog'
import { useAuth } from '../../context/useAuth'
import {
  DEFAULT_BREAK_MINUTES,
  computeElapsedMinutes,
  formatDecimalHours,
} from '../../lib/attendanceUtils'
import { getRequiredInternshipHours } from '../../lib/internDashboardUtils'
import { getUserInitials } from '../../lib/roleRoutes'
import {
  formatInternshipPeriod,
  formatInternshipTypeLabel,
  resolveHostOrganizationName,
  runWithSchemaFallback,
} from '../../lib/schemaCompat'
import { isDraftAccomplishment } from '../../lib/submissionHelpers'
import { supabase } from '../../lib/supabaseClient'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useFormValidationSync } from '../../lib/useFormValidationSync'
import { formatCalendarDate } from '../../lib/weekUtils'

const EMPTY_PROFILE_DATA = {
  loadedKey: '',
  supervisor: null,
  attendance: [],
  accomplishments: [],
  tasks: [],
  error: '',
}

function setFieldInvalidFallback(input, invalid) {
  if (!input) return
  input.classList.toggle('user-invalid-fallback', invalid)
  input.setAttribute('aria-invalid', invalid ? 'true' : 'false')
  input.closest('.field-group')?.classList.toggle('has-error-fallback', invalid)
}

function EditNameForm({ internId, currentName, onClose, onSaved }) {
  const [fullName, setFullName] = useState(currentName || '')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const formRef = useRef(null)
  const nameInputRef = useRef(null)

  useFormValidationSync(formRef)

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      nameInputRef.current?.focus()
    })
    return () => window.cancelAnimationFrame(frameId)
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()

    if (!supabase || !internId) {
      setFormError('Unable to verify your intern profile session.')
      return
    }

    const trimmedName = fullName.trim()
    if (!trimmedName) {
      setFormError('Full name is required.')
      setFieldInvalidFallback(nameInputRef.current, true)
      nameInputRef.current?.focus()
      return
    }

    setSaving(true)
    setFormError('')

    const { error } = await supabase
      .from('profiles')
      .update({ full_name: trimmedName })
      .eq('id', internId)
      .select('id')
      .single()

    if (error) {
      setFormError(`Could not update your name: ${error.message}`)
      setSaving(false)
      return
    }

    setSaving(false)
    onSaved('Your display name has been updated.')
    onClose()
  }

  return (
    <>
      <div className={formError ? 'mb-4' : ''}>
        <AlertMessage message={formError} variant="error" />
      </div>

      <form
        ref={formRef}
        aria-label="Edit full name"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        <FormField
          inputRef={nameInputRef}
          id="edit-profile-full-name"
          name="full_name"
          label="Full name"
          type="text"
          autoComplete="name"
          required
          maxLength={120}
          placeholder="Enter your full name"
          validationMessage="Enter your full name."
          value={fullName}
          onChange={(event) => {
            setFullName(event.target.value)
            setFieldInvalidFallback(nameInputRef.current, false)
            if (formError) setFormError('')
          }}
        />

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-rule pt-4">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="inline-flex min-h-10 items-center justify-center rounded-[5px] border border-rule bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-subtle disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-10 items-center justify-center rounded-[5px] bg-accent-solid px-4 text-sm font-medium text-on-accent hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-65"
          >
            {saving ? 'Saving…' : 'Save name'}
          </button>
        </div>
      </form>
    </>
  )
}

export function InternProfilePage() {
  useDocumentTitle('Profile')

  const { user, profile, refreshProfile, logout } = useAuth()
  const internId = profile?.id
  const supervisorId = profile?.supervisor_id ?? null

  const requiredHours = getRequiredInternshipHours(
    profile?.required_hours,
    import.meta.env.VITE_REQUIRED_INTERNSHIP_HOURS,
  )

  const [reloadCounter, setReloadCounter] = useState(0)
  const [dataState, setDataState] = useState(EMPTY_PROFILE_DATA)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [nameSuccess, setNameSuccess] = useState('')
  const [loggingOut, setLoggingOut] = useState(false)

  // Change password form state
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordSuccess, setPasswordSuccess] = useState('')

  const passwordFormRef = useRef(null)
  const newPasswordRef = useRef(null)
  const confirmPasswordRef = useRef(null)

  useFormValidationSync(passwordFormRef)

  const currentQueryKey = internId
    ? `${internId}:${supervisorId ?? 'none'}:${reloadCounter}`
    : ''

  useEffect(() => {
    if (!supabase || !currentQueryKey) return undefined

    let active = true

    const supervisorPromise = supervisorId
      ? runWithSchemaFallback(
          () =>
            supabase
              .from('profiles')
              .select('id, full_name, company_name, department_office')
              .eq('id', supervisorId)
              .maybeSingle(),
          () =>
            supabase
              .from('profiles')
              .select('id, full_name, company_name')
              .eq('id', supervisorId)
              .maybeSingle(),
        )
      : Promise.resolve({ data: null, error: null })

    Promise.all([
      supervisorPromise,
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
            .select('id, status, submitted_at')
            .eq('intern_id', internId),
        () =>
          supabase
            .from('accomplishments')
            .select('id, status')
            .eq('intern_id', internId),
      ),
      supabase
        .from('tasks')
        .select('id, status, submitted_at')
        .eq('intern_id', internId),
    ]).then(([supervisorRes, attendanceRes, accomplishmentsRes, tasksRes]) => {
      if (!active) return

      const errors = [
        supervisorRes.error?.message,
        attendanceRes.error?.message,
        accomplishmentsRes.error?.message,
        tasksRes.error?.message,
      ].filter(Boolean)

      setDataState({
        loadedKey: currentQueryKey,
        supervisor: supervisorRes.error ? null : (supervisorRes.data ?? null),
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
  }, [currentQueryKey, internId, supervisorId])

  const loading = Boolean(
    supabase && currentQueryKey && dataState.loadedKey !== currentQueryKey,
  )
  const hasLoaded = dataState.loadedKey === currentQueryKey
  const loadError = hasLoaded ? dataState.error : ''

  const progress = useMemo(() => {
    const attendance = hasLoaded ? dataState.attendance : []
    const accomplishments = hasLoaded ? dataState.accomplishments : []
    const tasks = hasLoaded ? dataState.tasks : []

    const requiredMinutes = Math.max(1, Math.round(requiredHours * 60))

    let approvedAttendanceMinutes = 0
    let pendingAttendanceCount = 0
    let returnedCount = 0

    for (const row of attendance) {
      if (row.status === 'approved') {
        const minutes = computeElapsedMinutes(
          row.time_in,
          row.time_out,
          row.break_minutes ?? DEFAULT_BREAK_MINUTES,
        )
        if (minutes !== null && minutes > 0) {
          approvedAttendanceMinutes += minutes
        }
      } else if (row.status === 'pending') {
        pendingAttendanceCount += 1
      } else if (row.status === 'returned') {
        returnedCount += 1
      }
    }

    let pendingAccomplishmentsCount = 0
    for (const row of accomplishments) {
      if (row.status === 'pending' && !isDraftAccomplishment(row)) {
        pendingAccomplishmentsCount += 1
      } else if (row.status === 'returned') {
        returnedCount += 1
      }
    }

    let pendingSubmittedTasksCount = 0
    let unsubmittedTasksCount = 0
    for (const row of tasks) {
      if (row.status === 'pending') {
        if (row.submitted_at) pendingSubmittedTasksCount += 1
        else unsubmittedTasksCount += 1
      } else if (row.status === 'returned') {
        returnedCount += 1
      }
    }

    const remainingMinutes = Math.max(
      0,
      requiredMinutes - approvedAttendanceMinutes,
    )
    const progressRatio = Math.min(
      1,
      approvedAttendanceMinutes / requiredMinutes,
    )
    const progressPercent = Number((progressRatio * 100).toFixed(1))

    return {
      approvedAttendanceMinutes,
      approvedAttendanceHours: approvedAttendanceMinutes / 60,
      remainingMinutes,
      progressPercent,
      isGoalComplete: approvedAttendanceMinutes >= requiredMinutes,
      pendingSubmissionsCount:
        pendingAttendanceCount +
        pendingAccomplishmentsCount +
        pendingSubmittedTasksCount,
      unsubmittedTasksCount,
      returnedSubmissionsCount: returnedCount,
    }
  }, [
    dataState.accomplishments,
    dataState.attendance,
    dataState.tasks,
    hasLoaded,
    requiredHours,
  ])

  const closeEditDialog = useCallback(() => {
    setEditDialogOpen(false)
  }, [])

  const handleNameSaved = useCallback(
    (message) => {
      setNameSuccess(message)
      refreshProfile()
    },
    [refreshProfile],
  )

  async function handlePasswordSubmit(event) {
    event.preventDefault()

    if (!supabase) {
      setPasswordError('Unable to reach the authentication service.')
      return
    }

    setPasswordSuccess('')

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.')
      setFieldInvalidFallback(newPasswordRef.current, true)
      newPasswordRef.current?.focus()
      return
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match. Please re-enter both fields.')
      setFieldInvalidFallback(confirmPasswordRef.current, true)
      confirmPasswordRef.current?.focus()
      return
    }

    setPasswordSaving(true)
    setPasswordError('')

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    })

    if (error) {
      setPasswordError(`Could not change password: ${error.message}`)
      setPasswordSaving(false)
      return
    }

    setPasswordSaving(false)
    setNewPassword('')
    setConfirmPassword('')
    setShowNewPassword(false)
    setShowConfirmPassword(false)
    setPasswordSuccess(
      'Your password has been changed. Use it the next time you sign in.',
    )
  }

  const supervisorRecord = hasLoaded ? dataState.supervisor : null
  const supervisorDisplayName = supervisorRecord?.full_name?.trim() || ''
  const displayFullName = profile?.full_name?.trim() || 'Intern'
  const initials = getUserInitials(displayFullName)
  const supervisorInitials = getUserInitials(supervisorDisplayName)
  const internshipTypeLabel = formatInternshipTypeLabel(
    profile?.internship_type,
  )

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  const profileRows = [
    { label: 'School', value: profile?.school_name?.trim() || '—' },
    {
      label: 'Course / Program',
      value: [profile?.course?.trim(), profile?.year_level?.trim()]
        .filter(Boolean)
        .join(' · ') || '—',
    },
    {
      label: 'Host Organization / Institution',
      value: resolveHostOrganizationName(profile) || '—',
    },
    {
      label: 'Office / Department',
      value: profile?.department_office?.trim() || '—',
    },
    {
      label: 'Internship period',
      value:
        formatInternshipPeriod(
          profile?.internship_start_date,
          profile?.internship_end_date,
          formatCalendarDate,
        ) || '—',
    },
    { label: 'Required internship hours', value: `${requiredHours} hrs` },
  ]

  const identityMeta = [
    'Intern',
    profile?.student_id_no?.trim() ? `ID ${profile.student_id_no.trim()}` : '',
    profile?.year_level?.trim(),
  ].filter(Boolean)

  return (
    <div className="max-w-5xl space-y-6">
      <header>
        <h1
          id="main-content"
          tabIndex={-1}
          className="ledger-title text-[clamp(1.25rem,1.1rem+0.6vw,1.625rem)] font-semibold leading-[1.2] tracking-[-0.02em] text-ink outline-none"
        >
          Profile
        </h1>
      </header>

      <div className={nameSuccess || loadError ? 'space-y-3' : ''}>
        <AlertMessage message={nameSuccess} variant="success" />
        {loadError ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <AlertMessage
                message={`Could not load profile details: ${loadError}`}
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
      </div>

      {/* Minimal Identity Header (no gradient card bloat) */}
      <section
        aria-label="Intern identity"
        className="flex items-center gap-3.5 md:rounded-2xl md:border md:border-rule md:bg-surface md:p-5"
      >
        <span
          aria-hidden="true"
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-full border border-accent/25 bg-accent-tint text-sm font-semibold text-accent"
        >
          {initials}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-snug text-ink break-words sm:text-lg">
            {displayFullName}
          </h2>
          <p className="mt-0.5 truncate text-xs text-ink-muted sm:text-sm">
            {user?.email || '—'}
          </p>
          <p className="mt-0.5 text-xs font-medium tabular-nums text-ink-muted">
            {identityMeta.join(' · ')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setNameSuccess('')
            setEditDialogOpen(true)
          }}
          className="inline-flex min-h-10 shrink-0 items-center gap-1 px-2 text-xs font-semibold text-accent hover:text-accent-hover"
        >
          <EditIcon className="size-3.5" />
          <span>Edit</span>
        </button>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        {/* Placement Hairline Key-Value List */}
        <section className="md:rounded-2xl md:border md:border-rule md:bg-surface md:p-5">
          <div className="flex items-baseline justify-between gap-2 pb-2.5">
            <h2 className="text-sm font-semibold text-ink">Placement</h2>
            {internshipTypeLabel ? (
              <span className="text-xs font-medium text-accent">
                {internshipTypeLabel}
              </span>
            ) : null}
          </div>

          <dl className="divide-y divide-rule border-y border-rule">
            {profileRows.map((item) => (
              <div
                key={item.label}
                className="flex flex-col gap-0.5 py-2.5 text-xs min-[360px]:flex-row min-[360px]:items-baseline min-[360px]:justify-between min-[360px]:gap-4 sm:text-sm"
              >
                <dt className="shrink-0 text-ink-muted">{item.label}</dt>
                <dd className="font-medium text-ink break-words tabular-nums min-[360px]:text-end">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>

          <p className="mt-2.5 text-xs leading-relaxed text-ink-muted">
            Managed by your SIP Coordinator for official accomplishment reports.
          </p>
        </section>

        <div className="space-y-6">
          {/* Assigned Supervisor */}
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-ink">
              Assigned supervisor
            </h2>

            <div className="rounded-xl border border-rule bg-surface-subtle p-4">
              {loading ? (
                <div className="flex items-center gap-2.5 text-xs text-ink-muted">
                  <progress
                    aria-label="Loading assigned supervisor"
                    className="loading-spinner"
                  />
                  <span>Loading supervisor…</span>
                </div>
              ) : supervisorDisplayName ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-rule bg-surface text-xs font-semibold text-ink"
                      >
                        {supervisorInitials}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">
                          {supervisorDisplayName}
                        </p>
                        <p className="truncate text-xs text-ink-muted">
                          {supervisorRecord?.department_office?.trim() ||
                            supervisorRecord?.company_name?.trim() ||
                            'Host Supervisor'}
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-success">
                      <span
                        aria-hidden="true"
                        className="size-1.5 rounded-full bg-success-border"
                      />
                      <span>Active</span>
                    </span>
                  </div>

                  {supervisorRecord?.company_name?.trim() ? (
                    <p className="border-t border-rule pt-2.5 text-xs text-ink-muted">
                      {supervisorRecord.company_name.trim()}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-ink-muted">
                  {supervisorId
                    ? 'Not yet assigned'
                    : 'You have not been assigned a supervisor yet.'}
                </p>
              )}
            </div>
          </section>

          {/* Account & Password */}
          <section className="space-y-3 md:rounded-2xl md:border md:border-rule md:bg-surface md:p-5">
            <div>
              <h2 className="text-sm font-semibold text-ink">Account</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Change your password or sign out on this device.
              </p>
            </div>

            <div className={passwordSuccess || passwordError ? 'space-y-2' : ''}>
              <AlertMessage message={passwordSuccess} variant="success" />
              <AlertMessage message={passwordError} variant="error" />
            </div>

            <form
              ref={passwordFormRef}
              aria-label="Change password"
              onSubmit={handlePasswordSubmit}
              noValidate
              className="space-y-3.5"
            >
              <FormField
                inputRef={newPasswordRef}
                id="profile-new-password"
                name="new_password"
                label="New password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                placeholder="Minimum 8 characters"
                hint="At least 8 characters."
                validationMessage="Enter a new password of at least 8 characters."
                inputClassName="rounded-[10px]"
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value)
                  setFieldInvalidFallback(newPasswordRef.current, false)
                  if (passwordError) setPasswordError('')
                }}
                trailingAction={
                  <button
                    type="button"
                    aria-pressed={showNewPassword}
                    aria-label={
                      showNewPassword
                        ? 'Hide new password'
                        : 'Show new password'
                    }
                    onClick={() => setShowNewPassword((prev) => !prev)}
                    className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-medium text-ink-muted hover:text-ink"
                  >
                    {showNewPassword ? 'Hide' : 'Show'}
                  </button>
                }
              />

              <FormField
                inputRef={confirmPasswordRef}
                id="profile-confirm-password"
                name="confirm_password"
                label="Confirm new password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                placeholder="Re-enter new password"
                validationMessage="Confirm your new password."
                inputClassName="rounded-[10px]"
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value)
                  setFieldInvalidFallback(confirmPasswordRef.current, false)
                  if (passwordError) setPasswordError('')
                }}
                trailingAction={
                  <button
                    type="button"
                    aria-pressed={showConfirmPassword}
                    aria-label={
                      showConfirmPassword
                        ? 'Hide confirm password'
                        : 'Show confirm password'
                    }
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-medium text-ink-muted hover:text-ink"
                  >
                    {showConfirmPassword ? 'Hide' : 'Show'}
                  </button>
                }
              />

              <button
                type="submit"
                disabled={passwordSaving}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-[10px] bg-accent-solid px-4 text-sm font-medium text-on-accent hover:bg-accent-solid-hover disabled:cursor-not-allowed disabled:opacity-65"
              >
                {passwordSaving ? 'Updating password…' : 'Update password'}
              </button>
            </form>

            <div className="border-t border-rule pt-3">
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-error hover:underline disabled:opacity-60"
              >
                <LogoutIcon className="size-4" />
                <span>{loggingOut ? 'Signing out…' : 'Sign out'}</span>
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* OJT Progress Summary */}
      <section className="rounded-xl border border-rule bg-surface-subtle p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2
              id="profile-progress-heading"
              className="text-sm font-semibold text-ink"
            >
              Internship progress
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
              {formatDecimalHours(progress.approvedAttendanceMinutes)} approved
              of {requiredHours} hrs required
            </p>
          </div>
          <span className="text-sm font-semibold tabular-nums text-accent">
            {progress.progressPercent.toFixed(1)}%
          </span>
        </div>

        {loading ? (
          <div className="mt-4 flex items-center gap-3 text-sm text-ink-muted">
            <progress
              aria-label="Loading internship progress"
              className="loading-spinner"
            />
            <span>Loading progress summary…</span>
          </div>
        ) : (
          <>
            <div className="mt-3">
              <progress
                value={progress.approvedAttendanceHours}
                max={requiredHours}
                aria-labelledby="profile-progress-heading"
                className={`internship-progress${progress.isGoalComplete ? ' is-complete' : ''}`}
              />
            </div>

            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-rule pt-4 sm:grid-cols-3 lg:grid-cols-6">
              <div>
                <dt className="text-xs text-ink-muted">Approved</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {formatDecimalHours(progress.approvedAttendanceMinutes)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Required</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {requiredHours} hrs
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Remaining</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {formatDecimalHours(progress.remainingMinutes)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Pending</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {progress.pendingSubmissionsCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Tasks to submit</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {progress.unsubmittedTasksCount}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-muted">Returned</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
                  {progress.returnedSubmissionsCount}
                </dd>
              </div>
            </dl>
          </>
        )}
      </section>

      <SubmissionDialog
        open={editDialogOpen}
        title="Edit name"
        description="Update the display name shown on your portal workspace."
        onClose={closeEditDialog}
      >
        {editDialogOpen ? (
          <EditNameForm
            internId={internId}
            currentName={profile?.full_name ?? ''}
            onClose={closeEditDialog}
            onSaved={handleNameSaved}
          />
        ) : null}
      </SubmissionDialog>
    </div>
  )
}
