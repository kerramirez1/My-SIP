import { getUserInitials } from '../lib/roleRoutes'
import { Breadcrumbs } from './Breadcrumbs'
import { MenuIcon } from './Icons'
import { ThemeToggleButton } from './ThemeToggleButton'

export function Topbar({
  breadcrumbs,
  userName,
  userRole,
  isMenuOpen,
  onOpenMenu,
  isIntern = false,
  compactChrome = false,
}) {
  const isMinimal = compactChrome || isIntern
  const displayName = userName || 'Signed-in user'
  const initials = getUserInitials(displayName)

  return (
    <div className="topbar-sticky-wrap shrink-0">
      <header className="topbar-shell flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-expanded={isMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={isMinimal ? 'Open workspace menu' : undefined}
            className={`inline-flex min-h-10 items-center gap-2 border border-rule bg-surface text-sm font-medium text-ink hover:bg-surface-subtle md:hidden ${
              isMinimal
                ? 'min-w-10 justify-center rounded-xl px-2.5'
                : 'rounded-[5px] px-3'
            }`}
          >
            <MenuIcon className="size-4 shrink-0" />
            {!isMinimal ? <span>Menu</span> : null}
          </button>

          <Breadcrumbs items={breadcrumbs} />
        </div>

        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          {isMinimal ? (
            <ThemeToggleButton compact className="rounded-xl md:hidden" />
          ) : null}

          <span
            aria-hidden="true"
            className={`inline-flex shrink-0 items-center justify-center border border-accent/25 bg-accent-tint text-xs font-semibold text-accent ${
              isMinimal ? 'size-8.5 rounded-full' : 'size-7 rounded-[5px]'
            }`}
          >
            {initials}
          </span>
          <div className="hidden min-w-0 flex-col leading-tight sm:flex sm:flex-row sm:items-center sm:gap-2">
            <span className="truncate text-sm font-medium text-ink">
              {displayName}
            </span>
            {userRole ? (
              <span
                className={`shrink-0 border border-rule bg-surface-subtle px-2 py-0.5 text-[0.6875rem] font-medium leading-none text-ink-muted ${
                  isMinimal ? 'rounded-full' : 'rounded-[4px]'
                }`}
              >
                {userRole}
              </span>
            ) : null}
          </div>
        </div>
      </header>
    </div>
  )
}
