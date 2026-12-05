import type { Payload } from 'payload'

import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import type { RolePermissions } from '../src/core/types.js'

import { can, getPermissions } from '../src/index.js'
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

const makeRole = async (permissions: RolePermissions) =>
  payload.create({
    collection: 'roles',
    data: { name: unique('Role'), slug: unique('role'), permissions },
  })

const makeUser = async (roles: number[]) =>
  payload.create({
    collection: 'users',
    data: { email: `${unique('u')}@example.com`, password: 'test-password', roles },
  })

/** The user as a request would hold it: roles populated, collection set. */
const actingAs = async (id: number | string) => {
  const user = await payload.findByID({ id, collection: 'users', depth: 1 })
  return { ...user, collection: 'users' as const }
}

const asUser = async (roles: number[]) => actingAs((await makeUser(roles)).id)

const reqFor = (user: Awaited<ReturnType<typeof actingAs>>) =>
  ({ context: {}, payload, user }) as unknown as Parameters<typeof can>[0]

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

describe('enforcement', () => {
  test("the app's own denial wins", async () => {
    const role = await makeRole({ collections: { orders: { delete: 'all', read: 'all' } } })
    const user = await asUser([role.id])
    const order = await payload.create({ collection: 'orders', data: { total: 1 } })
    await expect(
      payload.delete({ id: order.id, collection: 'orders', overrideAccess: false, user }),
    ).rejects.toMatchObject({ status: 403 })
    const admin = await asUser([await roleId('admin')])
    await expect(
      payload.delete({ id: order.id, collection: 'orders', overrideAccess: false, user: admin }),
    ).rejects.toMatchObject({ status: 403 })
    await payload.delete({ id: order.id, collection: 'orders' })
  })

  test('own scope limits update and read to the owner', async () => {
    const author = await roleId('author')
    const one = await asUser([author])
    const two = await asUser([author])
    const mine = await payload.create({
      collection: 'posts',
      data: { title: 'mine' },
      overrideAccess: false,
      user: one,
    })
    expect((mine as unknown as { createdBy: number }).createdBy).toBe(one.id)

    const theirs = await payload.create({
      collection: 'posts',
      data: { title: 'theirs' },
      overrideAccess: false,
      user: two,
    })

    await expect(
      payload.update({
        id: theirs.id,
        collection: 'posts',
        data: { title: 'hijack' },
        overrideAccess: false,
        user: one,
      }),
    ).rejects.toMatchObject({ status: 403 })
    const updated = await payload.update({
      id: mine.id,
      collection: 'posts',
      data: { title: 'mine 2' },
      overrideAccess: false,
      user: one,
    })
    expect(updated.title).toBe('mine 2')

    const found = await payload.find({
      collection: 'posts',
      limit: 100,
      overrideAccess: false,
      user: one,
    })
    const ids = found.docs.map((d) => d.id)
    expect(ids).toContain(mine.id)
    expect(ids).not.toContain(theirs.id)
    await expect(
      payload.delete({ id: mine.id, collection: 'posts', overrideAccess: false, user: one }),
    ).rejects.toMatchObject({ status: 403 })
  })

  test('the owner is set from the user and a sent value is ignored', async () => {
    const one = await asUser([await roleId('author')])
    const other = await asUser([await roleId('author')])
    const post = await payload.create({
      collection: 'posts',
      data: { createdBy: other.id, title: 'sent' } as never,
      overrideAccess: false,
      user: one,
    })
    expect((post as unknown as { createdBy: number }).createdBy).toBe(one.id)
    const editor = await asUser([await roleId('editor')])
    const kept = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { createdBy: editor.id, title: 'edited' } as never,
      overrideAccess: false,
      user: editor,
    })
    expect((kept as unknown as { createdBy: number }).createdBy).toBe(one.id)
  })

  test('publish needs the publish action', async () => {
    const author = await asUser([await roleId('author')])
    const post = await payload.create({
      collection: 'posts',
      data: { _status: 'draft', title: 'draft' },
      overrideAccess: false,
      user: author,
    })
    await expect(
      payload.update({
        id: post.id,
        collection: 'posts',
        data: { _status: 'published' },
        overrideAccess: false,
        user: author,
      }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      payload.create({
        collection: 'posts',
        data: { _status: 'published', title: 'direct' },
        overrideAccess: false,
        user: author,
      }),
    ).rejects.toMatchObject({ status: 403 })

    const editor = await asUser([await roleId('editor')])
    const published = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { _status: 'published' },
      overrideAccess: false,
      user: editor,
    })
    expect(published._status).toBe('published')

    const granted = await makeRole({
      collections: { posts: { create: 'all', publish: 'all', read: 'all', update: 'all' } },
    })
    const other = await asUser([granted.id])
    await expect(
      payload.update({
        id: post.id,
        collection: 'posts',
        data: { _status: 'published', title: 'again' },
        overrideAccess: false,
        user: other,
      }),
    ).rejects.toMatchObject({ status: 403 })
    const draftSave = await payload.update({
      id: post.id,
      collection: 'posts',
      data: { title: 'plain update' },
      draft: true,
      overrideAccess: false,
      user: other,
    })
    expect(draftSave.id).toBe(post.id)
  })

  test('no roles means nothing, super admin means everything the app allows', async () => {
    const bare = await makeUser([])
    await payload.update({ id: bare.id, collection: 'users', data: { roles: [] } })
    const nobody = await actingAs(bare.id)
    await payload.create({ collection: 'posts', data: { title: 'exists' } })
    await expect(
      payload.find({ collection: 'posts', overrideAccess: false, user: nobody }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      payload.create({
        collection: 'orders',
        data: { total: 5 },
        overrideAccess: false,
        user: nobody,
      }),
    ).rejects.toMatchObject({ status: 403 })
    await expect(
      payload.findGlobal({
        slug: 'settings',
        overrideAccess: false,
        user: nobody,
      }),
    ).rejects.toMatchObject({ status: 403 })
    const none = await getPermissions(reqFor(nobody))
    expect(none.superAdmin).toBe(false)
    expect([...none.scopes.values()].every((scope) => scope === 'none')).toBe(true)

    const admin = await asUser([await roleId('admin')])
    const order = await payload.create({
      collection: 'orders',
      data: { total: 7 },
      overrideAccess: false,
      user: admin,
    })
    await expect(
      payload.delete({ id: order.id, collection: 'orders', overrideAccess: false, user: admin }),
    ).rejects.toMatchObject({ status: 403 })
    await payload.delete({ id: order.id, collection: 'orders' })
    expect((await getPermissions(reqFor(admin))).superAdmin).toBe(true)

    const anonymous = await getPermissions({ context: {}, payload } as never)
    expect(anonymous.superAdmin).toBe(false)
    expect(anonymous.scopes.size).toBe(0)
  })

  test('multiple roles add up', async () => {
    const readCustomers = await makeRole({ collections: { customers: { read: 'all' } } })
    const writeCustomers = await makeRole({
      collections: { customers: { create: 'all', read: 'none' } },
    })
    const user = await asUser([readCustomers.id, writeCustomers.id])
    const created = await payload.create({
      collection: 'customers',
      data: { name: 'c' },
      overrideAccess: false,
      user,
    })
    const found = await payload.find({
      collection: 'customers',
      overrideAccess: false,
      user,
      where: { id: { equals: created.id } },
    })
    expect(found.totalDocs).toBe(1)
    await expect(
      payload.update({
        id: created.id,
        collection: 'customers',
        data: { name: 'd' },
        overrideAccess: false,
        user,
      }),
    ).rejects.toMatchObject({ status: 403 })
  })

  test('a role change applies on the next request', async () => {
    const role = await makeRole({ collections: { customers: { read: 'all' } } })
    const user = await asUser([role.id])
    const first = await payload.find({ collection: 'customers', overrideAccess: false, user })
    expect(first.docs).toBeDefined()
    await payload.update({
      id: role.id,
      collection: 'roles',
      data: { permissions: { collections: { customers: { read: 'none' } } } },
    })
    await expect(
      payload.find({ collection: 'customers', overrideAccess: false, user }),
    ).rejects.toMatchObject({ status: 403 })
    await payload.update({
      id: role.id,
      collection: 'roles',
      data: { permissions: { collections: { customers: { read: 'all' } } } },
    })
    const again = await payload.find({ collection: 'customers', overrideAccess: false, user })
    expect(again.docs).toBeDefined()
  })

  test('globals honour read and update', async () => {
    const reader = await asUser([(await makeRole({ globals: { settings: { read: 'all' } } })).id])
    const writer = await asUser([
      (await makeRole({ globals: { settings: { read: 'all', update: 'all' } } })).id,
    ])
    const own = await asUser([(await makeRole({ globals: { settings: { read: 'own' } } })).id])

    const siteName = unique('site')
    await payload.updateGlobal({ slug: 'settings', data: { siteName } })
    const read = await payload.findGlobal({ slug: 'settings', overrideAccess: false, user: reader })
    expect(read.siteName).toBe(siteName)
    await expect(
      payload.updateGlobal({
        slug: 'settings',
        data: { siteName: 'no' },
        overrideAccess: false,
        user: reader,
      }),
    ).rejects.toMatchObject({ status: 403 })
    const updated = await payload.updateGlobal({
      slug: 'settings',
      data: { siteName: unique('site') },
      overrideAccess: false,
      user: writer,
    })
    expect(updated.siteName).toMatch(/^site-/)
    await expect(
      payload.findGlobal({ slug: 'settings', overrideAccess: false, user: own }),
    ).rejects.toMatchObject({ status: 403 })
  })

  test('can() mirrors decisions', async () => {
    const role = await makeRole({
      collections: { customers: { create: 'all', delete: 'none', read: 'own', update: 'own' } },
      globals: { settings: { read: 'all' } },
    })
    const user = await asUser([role.id])
    const req = reqFor(user)
    expect(await can(req, 'customers', 'create')).toBe(true)
    expect(await can(req, 'customers', 'read')).toBe(true)
    expect(await can(req, 'customers', 'delete')).toBe(false)
    expect(await can(req, 'settings', 'read')).toBe(true)
    expect(await can(req, 'settings', 'update')).toBe(false)
    expect(await can(req, 'orders', 'read')).toBe(false)
    const admin = reqFor(await asUser([await roleId('admin')]))
    expect(await can(admin, 'orders', 'delete')).toBe(true)
  })
})

describe('enforcement details', () => {
  test('own readVersions reads the versions of owned documents only', async () => {
    const role = await makeRole({
      collections: {
        posts: { create: 'all', read: 'all', readVersions: 'own', update: 'own' },
      },
    })
    const one = await asUser([role.id])
    const two = await asUser([role.id])
    const mine = await payload.create({
      collection: 'posts',
      data: { _status: 'draft', title: 'v mine' },
      overrideAccess: false,
      user: one,
    })
    const theirs = await payload.create({
      collection: 'posts',
      data: { _status: 'draft', title: 'v theirs' },
      overrideAccess: false,
      user: two,
    })
    const versions = await payload.findVersions({
      collection: 'posts',
      limit: 100,
      overrideAccess: false,
      user: one,
    })
    const parents = versions.docs.map((v) => String(v.parent))
    expect(parents).toContain(String(mine.id))
    expect(parents).not.toContain(String(theirs.id))

    const own = await payload.findVersions({
      collection: 'posts',
      overrideAccess: true,
      where: { parent: { equals: mine.id } },
    })
    const other = await payload.findVersions({
      collection: 'posts',
      overrideAccess: true,
      where: { parent: { equals: theirs.id } },
    })
    const found = await payload.findVersionByID({
      id: own.docs[0].id,
      collection: 'posts',
      overrideAccess: false,
      user: one,
    })
    expect(String(found.parent)).toBe(String(mine.id))
    await expect(
      payload.findVersionByID({
        id: other.docs[0].id,
        collection: 'posts',
        overrideAccess: false,
        user: one,
      }),
    ).rejects.toBeDefined()
  })

  test('a bulk update publishes only the documents the user owns', async () => {
    const reviewerRole = await payload.create({
      collection: 'roles',
      data: {
        name: unique('Reviewer'),
        slug: 'reviewer',
        permissions: { collections: { posts: { create: 'all', read: 'all', update: 'all' } } },
      },
    })
    const one = await asUser([reviewerRole.id])
    const two = await asUser([reviewerRole.id])
    try {
      const mine = await payload.create({
        collection: 'posts',
        data: { _status: 'draft', title: 'bulk mine' },
        overrideAccess: false,
        user: one,
      })
      const theirs = await payload.create({
        collection: 'posts',
        data: { _status: 'draft', title: 'bulk theirs' },
        overrideAccess: false,
        user: two,
      })
      await payload.update({
        collection: 'posts',
        data: { _status: 'published' },
        overrideAccess: false,
        user: one,
        where: { id: { in: [mine.id, theirs.id] } },
      })
      const after = async (id: number | string) =>
        (await payload.findByID({ id, collection: 'posts', draft: false })) as { _status?: string }
      expect((await after(mine.id))._status).toBe('published')
      expect((await after(theirs.id))._status).toBe('draft')
    } finally {
      for (const user of [one, two]) {
        await payload.update({ id: user.id, collection: 'users', data: { roles: [] } })
      }
      await payload.delete({ id: reviewerRole.id, collection: 'roles' })
    }
  })

  test("own combines with the app's own where", async () => {
    const role = await makeRole({
      collections: { customers: { create: 'all', read: 'own' } },
    })
    const user = await asUser([role.id])
    const shown = await payload.create({
      collection: 'customers',
      data: { name: 'shown' },
      overrideAccess: false,
      user,
    })
    const hidden = await payload.create({
      collection: 'customers',
      data: { name: 'hidden' },
      overrideAccess: false,
      user,
    })
    const foreign = await payload.create({ collection: 'customers', data: { name: 'foreign' } })
    const found = await payload.find({
      collection: 'customers',
      limit: 100,
      overrideAccess: false,
      user,
    })
    const ids = found.docs.map((d) => d.id)
    expect(ids).toContain(shown.id)
    expect(ids).not.toContain(hidden.id)
    expect(ids).not.toContain(foreign.id)
  })

  test('deleting a role clears the cache', async () => {
    const role = await makeRole({ collections: { customers: { read: 'all' } } })
    const user = await asUser([role.id])
    await payload.find({ collection: 'customers', overrideAccess: false, user })
    await payload.update({ id: user.id, collection: 'users', data: { roles: [] } })
    await payload.delete({ id: role.id, collection: 'roles' })
    await expect(
      payload.find({ collection: 'customers', overrideAccess: false, user }),
    ).rejects.toMatchObject({ status: 403 })
  })
})
