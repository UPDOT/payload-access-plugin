import type { ServerProps } from 'payload'

import { canManageRoles } from '../access/manage.js'
import { optionsOf } from '../access/resolve.js'
import { translations } from '../i18n.js'
import { NavLinkClient } from './NavLinkClient.js'

/** The nav link to the access screen. Renders only for users who may manage roles. */
export const NavLink = async ({ payload, user }: ServerProps) => {
  const req = { context: {}, payload, user } as Parameters<typeof canManageRoles>[0]
  const opts = optionsOf(req)
  if (!user || !(await canManageRoles(req, opts))) {
    return null
  }
  return (
    <NavLinkClient
      group={opts.admin.group}
      href={`${payload.config.routes.admin}${opts.admin.path}`}
      label={opts.admin.label ?? translations(opts.i18n).title}
    />
  )
}
