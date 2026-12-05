'use client'
import { Link, NavGroup } from '@payloadcms/ui'
import { usePathname } from 'next/navigation.js'

type Props = {
  /** A nav group label. Without it the link sits ungrouped. */
  group?: string
  href: string
  label: string
}

/** The nav entry, built like Payload's own: client navigation, active marker, optional group. */
export const NavLinkClient = ({ group, href, label }: Props) => {
  const pathname = usePathname()
  const active = pathname === href || pathname.startsWith(`${href}/`)
  const content = (
    <>
      {active && <div className="nav__link-indicator" />}
      <span className="nav__link-label">{label}</span>
    </>
  )
  const link = active ? (
    <div className="nav__link" id="nav-access-plugin">
      {content}
    </div>
  ) : (
    <Link className="nav__link" href={href} id="nav-access-plugin" prefetch={false}>
      {content}
    </Link>
  )
  return group ? <NavGroup label={group}>{link}</NavGroup> : link
}
