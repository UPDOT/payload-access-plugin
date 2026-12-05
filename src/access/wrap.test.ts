import type { CollectionConfig, PayloadRequest } from 'payload'

import { describe, expect, it } from 'vitest'

import type { NormalizedOptions } from '../options.js'

import { clearRoleCache } from './resolve.js'
import { wrapCollectionAccess } from './wrap.js'

const opts = {
  cacheTtlMs: 60_000,
  locks: [],
  ownership: { posts: 'createdBy' },
  rolesSlug: 'roles',
  superAdmin: () => false,
  targets: {
    collections: { posts: ['read', 'create', 'update', 'delete', 'readVersions'] },
    fields: {},
    globals: {},
  },
  usersSlugs: ['users'],
} as unknown as NormalizedOptions

const reqFor = (collection: string): PayloadRequest =>
  ({
    context: {},
    payload: {
      find: () =>
        Promise.resolve({
          docs: [
            {
              id: 7,
              slug: 'r',
              permissions: { collections: { posts: { read: 'own', readVersions: 'own' } } },
            },
          ],
        }),
    },
    user: { id: 1, collection, roles: [7] },
  }) as unknown as PayloadRequest

const posts = (read?: CollectionConfig['access']): CollectionConfig =>
  ({ slug: 'posts', access: read, fields: [] }) as unknown as CollectionConfig

const run = (config: CollectionConfig, action: 'read' | 'readVersions', req: PayloadRequest) =>
  (config.access?.[action] as (args: unknown) => Promise<unknown>)({ req })

describe('wrapCollectionAccess', () => {
  it('limits own to the owner field, prefixed for versions', async () => {
    clearRoleCache()
    const wrapped = wrapCollectionAccess(posts(), opts)
    const req = reqFor('users')
    expect(await run(wrapped, 'read', req)).toEqual({ createdBy: { equals: 1 } })
    expect(await run(wrapped, 'readVersions', req)).toEqual({
      'version.createdBy': { equals: 1 },
    })
  })

  it('refuses own to a user from another collection', async () => {
    clearRoleCache()
    const wrapped = wrapCollectionAccess(posts(), opts)
    expect(await run(wrapped, 'read', reqFor('admins'))).toBe(false)
    expect(await run(wrapped, 'readVersions', reqFor('admins'))).toBe(false)
  })

  it("joins the app's where and the own where", async () => {
    clearRoleCache()
    const app = { title: { not_equals: 'hidden' } }
    const wrapped = wrapCollectionAccess(posts({ read: () => app }), opts)
    expect(await run(wrapped, 'read', reqFor('users'))).toEqual({
      and: [app, { createdBy: { equals: 1 } }],
    })
  })

  it('treats a falsy app result as a refusal', async () => {
    clearRoleCache()
    const wrapped = wrapCollectionAccess(posts({ read: () => null as never }), opts)
    expect(await run(wrapped, 'read', reqFor('users'))).toBe(false)
  })
})
