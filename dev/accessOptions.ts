import type { AccessPluginOptions } from 'payload-access-plugin'

import { hasRoleSlug } from './helpers/roles.js'

const everything = { create: 'all', delete: 'all', publish: 'all', read: 'all', update: 'all' }

export const devRoleSeeds: NonNullable<NonNullable<AccessPluginOptions['roles']>['seed']> = [
  { name: 'Admin', slug: 'admin', locked: true, permissions: {} },
  {
    name: 'Editor',
    slug: 'editor',
    permissions: {
      collections: {
        pages: everything as Record<string, 'all'>,
        posts: everything as Record<string, 'all'>,
      },
    },
  },
  {
    name: 'Author',
    slug: 'author',
    permissions: {
      collections: {
        posts: { create: 'all', read: 'own', update: 'own' },
      },
    },
  },
]

export const accessOptions: AccessPluginOptions = {
  admin: { group: 'Security' },
  defaultRoles: ['author'],
  enabled: true,
  locks: [
    { action: 'publish', roles: '*', target: '*', value: 'deny' },
    { action: 'publish', roles: ['admin', 'editor'], target: '*', value: 'allow' },
    { action: 'publish', roles: ['reviewer'], target: 'posts', value: 'own' },
  ],
  manageRoles: (user) => hasRoleSlug(user, 'admin') || hasRoleSlug(user, 'manager'),
  ownership: { field: 'createdBy' },
  roles: { seed: devRoleSeeds },
  superAdmin: (user) => hasRoleSlug(user, 'admin'),
}
