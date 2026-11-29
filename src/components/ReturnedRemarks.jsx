export function ReturnedRemarks({ remarks, status = 'returned' }) {
  const defaultMessage =
    status === 'rejected'
      ? 'Rejected — please review and resubmit.'
      : 'Returned for revision.'

  return (
    <div className="mt-2 rounded-lg border border-error-border bg-error-tint border-s-[3px] border-s-error px-3 py-2 text-xs leading-[1.5]">
      <p className="font-semibold text-error">Supervisor note</p>
      <p className="mt-0.5 text-ink">
        {remarks?.trim() ? remarks : defaultMessage}
      </p>
    </div>
  )
}
