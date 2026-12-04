import type { RelationshipField } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { asCollection } from '../slug.js'

export const userRolesField = (opts: NormalizedOptions): RelationshipField => ({
  name: 'roles',
  type: 'relationship',
  access: {
    create: ({ req }) => opts.manageRoles(req.user),
    update: ({ req }) => opts.manageRoles(req.user),
  },
  hasMany: true,
  relationTo: asCollection(opts.rolesSlug),
  saveToJWT: false,
})
