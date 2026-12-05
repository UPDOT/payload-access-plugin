import type { PayloadRequest } from 'payload'

import { describe, expect, it } from 'vitest'

import type { NormalizedOptions } from '../options.js'

import { clearRoleCache, getPermissions } from './resolve.js'

const opts = {
  cacheTtlMs: 60_000,
  locks: [],
  rolesSlug: 'roles',
  superAdmin: () => false,
  targets: { collections: { posts: ['read'] }, fields: {}, globals: {} },
} as unknown as NormalizedOptions

const reqWith = (find: () => Promise<unknown>) =>
  ({ context: {}, payload: { find }, user: { id: 1, roles: [7] } }) as unknown as PayloadRequest

const role = (scope: string) => ({
  docs: [{ id: 7, slug: 'r', permissions: { collections: { posts: { read: scope } } } }],
})

describe('role cache', () => {
  it('does not keep a role that was loaded before a clear', async () => {
    clearRoleCache()
    // The first load returns the old role, and the role changes while it is in flight.
    const stale = await getPermissions(
      reqWith(() => {
        const result = role('all')
        clearRoleCache()
        return Promise.resolve(result)
      }),
      opts,
    )
    expect(stale.scopes.get('collection:posts:read')).toBe('all')

    const fresh = await getPermissions(
      reqWith(() => Promise.resolve(role('none'))),
      opts,
    )
    expect(fresh.scopes.get('collection:posts:read')).toBe('none')
  })

  it('serves a cached role until it is cleared', async () => {
    clearRoleCache()
    await getPermissions(
      reqWith(() => Promise.resolve(role('all'))),
      opts,
    )
    const cached = await getPermissions(
      reqWith(() => Promise.resolve(role('none'))),
      opts,
    )
    expect(cached.scopes.get('collection:posts:read')).toBe('all')
    clearRoleCache()
    const next = await getPermissions(
      reqWith(() => Promise.resolve(role('none'))),
      opts,
    )
    expect(next.scopes.get('collection:posts:read')).toBe('none')
  })
})
