import type { Payload } from 'payload'

import config from '@payload-config'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import type { RolePermissions } from '../src/core/types.js'

import { fieldAccessCalls } from './helpers/fieldAccessSpy.js'
import { stopTestDb } from './payload.config.js'

let payload: Payload

const payloadVersion = (
  JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, '../node_modules/payload/package.json'), 'utf8'),
  ) as { version: string }
).version
const [major, minor] = payloadVersion.split('.').map(Number)
const sortOnHiddenFieldIsRejected = major > 3 || (major === 3 && minor >= 88)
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

const postsAll = { create: 'all', read: 'all', update: 'all' } as const

/** A user holding one new role with full access to posts plus the given field rules. */
const userWith = async (fields: NonNullable<RolePermissions['fields']>) => {
  const role = await payload.create({
    collection: 'roles',
    data: {
      name: unique('Role'),
      slug: unique('role'),
      permissions: { collections: { posts: postsAll }, fields },
    },
  })
  return actingAs((await makeUser([role.id])).id)
}

/** A user holding one role per entry of `fieldsPerRole`, each with full access to posts. */
const userWithRoles = async (fieldsPerRole: NonNullable<RolePermissions['fields']>[]) => {
  const ids: number[] = []
  for (const fields of fieldsPerRole) {
    const role = await payload.create({
      collection: 'roles',
      data: {
        name: unique('Role'),
        slug: unique('role'),
        permissions: { collections: { posts: postsAll }, fields },
      },
    })
    ids.push(role.id)
  }
  return actingAs((await makeUser(ids)).id)
}

const makeUser = async (roles: number[]) =>
  payload.create({
    collection: 'users',
    data: { email: `${unique('u')}@example.com`, password: 'test-password', roles },
  })

const actingAs = async (id: number | string) => {
  const user = await payload.findByID({ id, collection: 'users', depth: 1 })
  return { ...user, collection: 'users' as const }
}

const seedPost = () =>
  payload.create({
    collection: 'posts',
    data: {
      internalCode: 'code',
      secretNote: 'shh',
      seo: { metaTitle: 'meta' },
      title: 'hello',
    },
  })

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

describe('field permissions', () => {
  test('a hidden field is absent from reads and cannot be written', async () => {
    const user = await userWith({ posts: { secretNote: 'hidden' } })
    const post = await seedPost()
    const found = await payload.findByID({
      id: post.id,
      collection: 'posts',
      overrideAccess: false,
      user,
    })
    expect(found.title).toBe('hello')
    expect(found).not.toHaveProperty('secretNote')

    const updated = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { secretNote: 'changed', title: 'renamed' },
      overrideAccess: false,
      user,
    })
    expect(updated.title).toBe('renamed')
    const stored = await payload.findByID({ id: post.id, collection: 'posts' })
    expect(stored.secretNote).toBe('shh')
  })

  test('a readOnly field is readable but keeps its value on update', async () => {
    const user = await userWith({ posts: { secretNote: 'readOnly' } })
    const post = await seedPost()
    const updated = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { secretNote: 'changed' },
      overrideAccess: false,
      user,
    })
    expect(updated.secretNote).toBe('shh')
    const stored = await payload.findByID({ id: post.id, collection: 'posts' })
    expect(stored.secretNote).toBe('shh')
  })

  test('a readOnly field cannot be set on create', async () => {
    const user = await userWith({ posts: { secretNote: 'readOnly' } })
    const created = await payload.create({
      collection: 'posts',
      data: { secretNote: 'mine', title: 'new' },
      overrideAccess: false,
      user,
    })
    expect(created.secretNote ?? null).toBeNull()
  })

  test('a field the app already hides stays hidden when the role allows it', async () => {
    const user = await userWith({})
    const post = await seedPost()
    const found = await payload.findByID({
      id: post.id,
      collection: 'posts',
      overrideAccess: false,
      user,
    })
    expect(found.title).toBe('hello')
    expect(found).not.toHaveProperty('internalCode')
    expect(found.secretNote).toBe('shh')
  })

  test('a rule on a nested group field applies', async () => {
    const hidden = await userWith({ posts: { 'seo.metaTitle': 'hidden' } })
    const readOnly = await userWith({ posts: { 'seo.metaTitle': 'readOnly' } })
    const post = await seedPost()
    const seen = await payload.findByID({
      id: post.id,
      collection: 'posts',
      overrideAccess: false,
      user: hidden,
    })
    expect(seen.seo).not.toHaveProperty('metaTitle')
    const updated = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { seo: { metaTitle: 'changed' } },
      overrideAccess: false,
      user: readOnly,
    })
    expect(updated.seo?.metaTitle).toBe('meta')
  })

  test('super admins are not restricted', async () => {
    const admin = await actingAs((await makeUser([await roleId('admin')])).id)
    const post = await seedPost()
    const updated = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { secretNote: 'changed' },
      overrideAccess: false,
      user: admin,
    })
    expect(updated.secretNote).toBe('changed')
  })

  test('a global field rule applies', async () => {
    const role = await payload.create({
      collection: 'roles',
      data: {
        name: unique('Role'),
        slug: unique('role'),
        permissions: {
          fields: { settings: { apiKey: 'hidden' } },
          globals: { settings: { read: 'all', update: 'all' } },
        },
      },
    })
    const user = await actingAs((await makeUser([role.id])).id)
    const settings = await payload.findGlobal({ slug: 'settings', overrideAccess: false, user })
    expect(settings).not.toHaveProperty('apiKey')
  })

  test('the owner field and the users roles field are never wrapped by field rules', async () => {
    const user = await userWith({ posts: { createdBy: 'hidden' } })
    const created = await payload.create({
      collection: 'posts',
      data: { title: 'owned' },
      overrideAccess: false,
      user,
    })
    const found = await payload.findByID({
      id: created.id,
      collection: 'posts',
      depth: 0,
      overrideAccess: false,
      user,
    })
    expect((found as unknown as { createdBy: number }).createdBy).toBe(user.id)

    const role = await payload.create({
      collection: 'roles',
      data: {
        name: unique('Role'),
        slug: unique('role'),
        permissions: {
          collections: { users: { read: 'all' } },
          fields: { users: { roles: 'hidden' } },
        },
      },
    })
    const reader = await actingAs((await makeUser([role.id])).id)
    const self = await payload.findByID({
      id: reader.id,
      collection: 'users',
      depth: 0,
      overrideAccess: false,
      user: reader,
    })
    expect(self.roles).toEqual([role.id])
  })

  test('an async app field access that returns false wins and receives the original args', async () => {
    const user = await userWith({})
    const post = await payload.create({
      collection: 'posts',
      data: { appGuarded: 'original', title: 'guarded' },
    })
    fieldAccessCalls.length = 0
    const updated = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { appGuarded: 'changed', title: 'guarded 2' },
      overrideAccess: false,
      user,
    })
    expect(updated.title).toBe('guarded 2')
    expect(updated.appGuarded).toBe('original')
    const call = fieldAccessCalls.find(
      (c) => (c.doc as { id?: unknown } | undefined)?.id === post.id,
    )
    expect(call).toBeDefined()
    expect(call?.req).toBeDefined()
    expect(call?.doc).toMatchObject({ id: post.id, title: 'guarded' })
    expect(call?.data).toMatchObject({ title: 'guarded 2' })
    expect(call?.siblingData).toMatchObject({ title: 'guarded 2' })
  })

  test('fields in rows, collapsibles and named or unnamed tabs are governed under the right path', async () => {
    const post = await payload.create({
      collection: 'posts',
      data: {
        inCollapsible: 'c',
        inRow: 'r',
        inUnnamedTab: 'u',
        meta: { inNamedTab: 'n' },
        title: 'layout',
      },
    })
    const user = await userWith({
      posts: {
        inCollapsible: 'readOnly',
        inRow: 'hidden',
        inUnnamedTab: 'readOnly',
        'meta.inNamedTab': 'hidden',
      },
    })
    const found = await payload.findByID({
      id: post.id,
      collection: 'posts',
      overrideAccess: false,
      user,
    })
    expect(found).not.toHaveProperty('inRow')
    expect(found.meta ?? {}).not.toHaveProperty('inNamedTab')
    expect(found.inCollapsible).toBe('c')
    expect(found.inUnnamedTab).toBe('u')

    await payload.update({
      id: post.id,
      collection: 'posts',
      data: {
        inCollapsible: 'x',
        inRow: 'x',
        inUnnamedTab: 'x',
        meta: { inNamedTab: 'x' },
      },
      overrideAccess: false,
      user,
    })
    const stored = await payload.findByID({ id: post.id, collection: 'posts' })
    expect(stored).toMatchObject({
      inCollapsible: 'c',
      inRow: 'r',
      inUnnamedTab: 'u',
      meta: { inNamedTab: 'n' },
    })
  })

  test('a rule on the unprefixed name of a field in a named tab does nothing', async () => {
    const post = await payload.create({
      collection: 'posts',
      data: { meta: { inNamedTab: 'n' }, title: 'tabbed' },
    })
    const user = await userWith({ posts: { inNamedTab: 'hidden' } })
    const found = await payload.findByID({
      id: post.id,
      collection: 'posts',
      overrideAccess: false,
      user,
    })
    expect(found.meta?.inNamedTab).toBe('n')
  })

  test('with two roles a field is hidden only if both hide it', async () => {
    const post = await seedPost()
    const read = (user: Awaited<ReturnType<typeof actingAs>>) =>
      payload.findByID({ id: post.id, collection: 'posts', overrideAccess: false, user })

    const both = await userWithRoles([
      { posts: { secretNote: 'hidden' } },
      { posts: { secretNote: 'hidden' } },
    ])
    expect(await read(both)).not.toHaveProperty('secretNote')

    const one = await userWithRoles([{ posts: { secretNote: 'hidden' } }, {}])
    expect((await read(one)).secretNote).toBe('shh')

    const mixed = await userWithRoles([
      { posts: { secretNote: 'hidden' } },
      { posts: { secretNote: 'readOnly' } },
    ])
    expect((await read(mixed)).secretNote).toBe('shh')
  })

  test('a readOnly global field refuses an update and keeps its value', async () => {
    const role = await payload.create({
      collection: 'roles',
      data: {
        name: unique('Role'),
        slug: unique('role'),
        permissions: {
          fields: { settings: { apiKey: 'readOnly' } },
          globals: { settings: { read: 'all', update: 'all' } },
        },
      },
    })
    const user = await actingAs((await makeUser([role.id])).id)
    const before = await payload.findGlobal({ slug: 'settings' })
    try {
      await payload.updateGlobal({
        slug: 'settings',
        data: { apiKey: 'original-key', siteName: 'before' },
      })
      const updated = await payload.updateGlobal({
        slug: 'settings',
        data: { apiKey: 'changed-key', siteName: 'after' },
        overrideAccess: false,
        user,
      })
      expect(updated.siteName).toBe('after')
      expect(updated.apiKey).toBe('original-key')
      const stored = await payload.findGlobal({ slug: 'settings' })
      expect(stored.apiKey).toBe('original-key')
    } finally {
      await payload.updateGlobal({
        slug: 'settings',
        data: { apiKey: before.apiKey ?? null, siteName: before.siteName ?? null },
      })
    }
  })

  describe('queries on a hidden field', () => {
    const probe = async () => {
      const tag = unique('probe')
      await payload.create({ collection: 'posts', data: { secretNote: 'a', title: tag } })
      await payload.create({ collection: 'posts', data: { secretNote: 'b', title: tag } })
      const user = await userWith({ posts: { secretNote: 'hidden' } })
      return async (query: { sort?: string; where?: object }) => {
        try {
          const { docs } = await payload.find({
            collection: 'posts',
            overrideAccess: false,
            user,
            ...query,
            where: { title: { equals: tag }, ...query.where },
          } as Parameters<typeof payload.find>[0])
          return docs.map((d) => d.id)
        } catch {
          return 'rejected'
        }
      }
    }

    test('where on a hidden field is rejected', async () => {
      const outcome = await probe()
      expect(await outcome({ where: { secretNote: { equals: 'a' } } })).toBe('rejected')
      expect(await outcome({ where: { secretNote: { equals: 'zzz' } } })).toBe('rejected')
    })

    // Payload only rejects sorting on a field the user cannot read from 3.88.0. Earlier versions
    // order by the hidden value, which leaks it to a user who can read the collection.
    test.skipIf(!sortOnHiddenFieldIsRejected)('sort on a hidden field is rejected', async () => {
      const outcome = await probe()
      expect(await outcome({ sort: 'secretNote' })).toBe('rejected')
      expect(await outcome({ sort: '-secretNote' })).toBe('rejected')
    })
  })
})
