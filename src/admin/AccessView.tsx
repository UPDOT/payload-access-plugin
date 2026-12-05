import type { AdminViewServerProps } from 'payload'

import { Gutter } from '@payloadcms/ui'

import { canManageRoles } from '../access/manage.js'
import { optionsOf } from '../access/resolve.js'
import { buildSchema } from '../endpoints/schema.js'
import { translations } from '../i18n.js'
import { asCollection } from '../slug.js'
import { Matrix } from './Matrix.js'
import styles from './styles.module.css'

/** The access matrix screen: every role side by side. Only for users who may manage roles. */
export const AccessView = async ({ initPageResult }: AdminViewServerProps) => {
  const { req } = initPageResult
  const opts = optionsOf(req)
  const labels = translations(opts.i18n)

  if (!req.user || !(await canManageRoles(req, opts))) {
    return (
      <Gutter>
        <div className={styles.page}>
          <p role="alert">{labels.noAccess}</p>
        </div>
      </Gutter>
    )
  }

  const { docs } = await req.payload.find({
    collection: asCollection(opts.rolesSlug),
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    sort: 'createdAt',
  })
  const roles = docs.map((doc) => {
    const role = doc as unknown as {
      id: number | string
      locked?: boolean
      name?: string
      permissions?: unknown
      slug?: string
      updatedAt?: string
    }
    return {
      id: role.id,
      name: role.name ?? '',
      slug: role.slug ?? '',
      locked: Boolean(role.locked),
      permissions:
        typeof role.permissions === 'object' && role.permissions !== null
          ? (role.permissions as Record<string, never>)
          : {},
      updatedAt: role.updatedAt ?? '',
    }
  })

  return (
    <Gutter>
      <div className={styles.page} data-access-screen>
        <h1>{opts.admin.label ?? labels.title}</h1>
        <p className={styles.subtitle}>{labels.subtitle}</p>
        <Matrix labels={labels} roles={roles} schema={buildSchema(opts)} />
      </div>
    </Gutter>
  )
}
