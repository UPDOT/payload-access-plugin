import type { RelationshipField } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { canManageRoles } from '../access/manage.js'
import { noUsersYet } from '../hooks/guardrails.js'
import { asCollection } from '../slug.js'

export const userRolesField = (opts: NormalizedOptions): RelationshipField => ({
  name: 'roles',
  type: 'relationship',
  access: {
    // The first user of a fresh install may be given a super-admin role.
    create: async ({ req }) => (await canManageRoles(req, opts)) || (await noUsersYet(req, opts)),
    update: ({ req }) => canManageRoles(req, opts),
  },
  hasMany: true,
  relationTo: asCollection(opts.rolesSlug),
  saveToJWT: false,
})
