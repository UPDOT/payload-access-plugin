import type { Payload } from 'payload'

import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { createRequest } from './helpers/createRequest.js'
import { stopTestDb } from './payload.config.js'

let payload: Payload
let counter = 0

const unique = (prefix: string) => `${prefix}-${Date.now()}-${(counter += 1)}`

const roleId = async (slug: string) => {
  const { docs } = await payload.find({
    collection: 'roles',
    limit: 1,
    where: { slug: { equals: slug } },
  })
  return docs[0].id
}

const asUser = async (roles: number[]) => {
  const created = await payload.create({
    collection: 'users',
    data: { email: `${unique('u')}@example.com`, password: 'test-password', roles },
  })
  const user = await payload.findByID({ id: created.id, collection: 'users', depth: 1 })
  return { ...user, collection: 'users' as const }
}

/** Calls the endpoint registered at the path, as the given user (none for signed out). */
const call = async (path: string, user?: Awaited<ReturnType<typeof asUser>>) => {
  const sanitized = payload.config
  const endpoint = sanitized.endpoints.find((e) => e.path === path && e.method === 'get')
  expect(endpoint).toBeDefined()
  const req = await createRequest(sanitized, `http://localhost:3000/api${path}`)
  req.user = user ?? null
  const response = await endpoint!.handler(req)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { body: (await response.json()) as Record<string, any>, status: response.status }
}

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  try {
    await payload?.destroy()
  } finally {
    await stopTestDb()
  }
})

describe('GET /access-plugin/me', () => {
  test('refuses a signed-out request with 401', async () => {
    const { body, status } = await call('/access-plugin/me')
    expect(status).toBe(401)
    expect(body.errors[0].message).toEqual(expect.any(String))
  })

  test('a super admin sees all on every target and no field rules', async () => {
    const admin = await asUser([await roleId('admin')])
    const { body, status } = await call('/access-plugin/me', admin)
    expect(status).toBe(200)
    expect(body.superAdmin).toBe(true)
    expect(body.roles).toEqual(['admin'])
    expect(body.collections.posts).toEqual({
      create: 'all',
      delete: 'all',
      publish: 'all',
      read: 'all',
      readVersions: 'all',
      update: 'all',
    })
    expect(
      Object.values(body.collections).every((a) =>
        Object.values(a as object).every((s) => s === 'all'),
      ),
    ).toBe(true)
    expect(Object.keys(body.globals).length).toBeGreaterThan(0)
    expect(body.fields).toEqual({})
    expect(body.custom).toEqual([])
  })

  test('an author sees own scopes, none elsewhere, and field rules', async () => {
    const role = await payload.create({
      collection: 'roles',
      data: {
        name: unique('Role'),
        slug: unique('role'),
        permissions: {
          collections: { posts: { create: 'all', read: 'own', update: 'own' } },
          custom: ['export'],
          fields: { posts: { secretNote: 'hidden' } },
        },
      },
    })
    const user = await asUser([role.id])
    const { body, status } = await call('/access-plugin/me', user)
    expect(status).toBe(200)
    expect(body.superAdmin).toBe(false)
    expect(body.roles).toEqual([role.slug])
    expect(body.collections.posts.read).toBe('own')
    expect(body.collections.posts.update).toBe('own')
    expect(body.collections.posts.create).toBe('all')
    expect(body.collections.posts.delete).toBe('none')
    expect(body.collections.pages.read).toBe('none')
    expect(body.fields).toEqual({ posts: { secretNote: 'hidden' } })
    expect(body.custom).toEqual(['export'])
  })
})

describe('a user whose roles are ids (auth depth 0)', () => {
  test('a super admin manager gets the schema and can update a role', async () => {
    const created = await payload.create({
      collection: 'users',
      data: {
        email: `${unique('u')}@example.com`,
        password: 'test-password',
        roles: [await roleId('admin')],
      },
    })
    const raw = await payload.findByID({ id: created.id, collection: 'users', depth: 0 })
    const user = { ...raw, collection: 'users' as const }
    expect(typeof (user.roles as unknown[])[0]).not.toBe('object')

    const { status } = await call('/access-plugin/schema', user as never)
    expect(status).toBe(200)

    const role = await payload.create({
      collection: 'roles',
      data: { name: unique('Role'), slug: unique('role'), permissions: {} },
    })
    const updated = await payload.update({
      id: role.id,
      collection: 'roles',
      data: { description: 'edited by a depth 0 manager' },
      overrideAccess: false,
      user,
    })
    expect(updated.description).toBe('edited by a depth 0 manager')
  })
})

describe('GET /access-plugin/schema', () => {
  test('refuses a signed-out request with 401', async () => {
    const { body, status } = await call('/access-plugin/schema')
    expect(status).toBe(401)
    expect(body.errors[0].message).toEqual(expect.any(String))
  })

  test('refuses a user who cannot manage roles with 403', async () => {
    const user = await asUser([await roleId('editor')])
    const { body, status } = await call('/access-plugin/schema', user)
    expect(status).toBe(403)
    expect(body.errors[0].message).toEqual(expect.any(String))
  })

  test('describes the governed schema for a manager', async () => {
    const admin = await asUser([await roleId('admin')])
    const { body, status } = await call('/access-plugin/schema', admin)
    expect(status).toBe(200)
    expect(body.rolesSlug).toBe('roles')
    expect(body.targets.posts.kind).toBe('collection')
    expect(body.targets.posts.actions.map((a: { name: string }) => a.name)).toContain('read')
    expect(body.targets.posts.fields.length).toBeGreaterThan(0)
    expect(body.locks).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: 'publish' })]),
    )
    expect(body.ownership).toContain('posts')
    expect(body.ownership).not.toContain('roles')
    expect(body.customActions).toEqual([])
  })
})
