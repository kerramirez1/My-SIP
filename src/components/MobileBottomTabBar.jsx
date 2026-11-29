import { NavLink } from 'react-router-dom'
import { ROLE_CONFIG } from '../lib/roleRoutes'
import { NavIcon } from './Icons'

const MOBILE_LABELS = {
  '/intern': 'Home',
  '/intern/attendance': 'Attendance',
  '/intern/accomplishments': 'Logs',
  '/intern/tasks': 'Tasks',
  '/intern/profile': 'Profile',
  '/supervisor': 'Home',
  '/supervisor/reviews': 'Reviews',
  '/supervisor/interns': 'Interns',
  '/supervisor/history': 'History',
  '/coordinator': 'Home',
  '/coordinator/monitoring': 'Monitor',
  '/coordinator/submissions': 'Records',
  '/coordinator/accounts': 'Accounts',
  '/coordinator/reports': 'Reports',
}

/**
 * Fixed mobile bottom tab bar for Intern (5 tabs), Supervisor (4 tabs), and
 * Coordinator (5 primary workspace tabs, with Profile/Settings in top menu) (< md).
 * Honors safe-area insets and marks the active route via aria-current="page".
 */
export function MobileBottomTabBar({ role = 'intern' }) {
  const rawLinks = ROLE_CONFIG[role]?.navItems ?? []
  const links =
    role === 'supervisor'
      ? [
          rawLinks.find((i) => i.to === '/supervisor'),
          rawLinks.find((i) => i.to === '/supervisor/reviews'),
          rawLinks.find((i) => i.to === '/supervisor/interns'),
          rawLinks.find((i) => i.to === '/supervisor/history'),
        ].filter(Boolean)
      : role === 'coordinator'
        ? [
            rawLinks.find((i) => i.to === '/coordinator'),
            rawLinks.find((i) => i.to === '/coordinator/monitoring'),
            rawLinks.find((i) => i.to === '/coordinator/submissions'),
            rawLinks.find((i) => i.to === '/coordinator/accounts'),
            rawLinks.find((i) => i.to === '/coordinator/reports'),
          ].filter(Boolean)
        : rawLinks

  if (links.length === 0) return null

  return (
    <nav
      aria-label="Mobile workspace navigation"
      className="intern-bottom-nav md:hidden"
    >
      <ul
        className="intern-bottom-nav-list"
        style={{ '--bottom-nav-cols': links.length }}
      >
        {links.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.end}
              className="intern-bottom-nav-link"
            >
              <NavIcon name={item.icon} className="size-[1.125rem] shrink-0" />
              <span className="truncate">
                {MOBILE_LABELS[item.to] ?? item.label}
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
