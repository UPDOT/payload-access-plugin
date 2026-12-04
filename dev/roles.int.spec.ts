import type { Config, Payload } from 'payload'

import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { normalizeOptions } from '../src/options.js'
import { seedRoles } from '../src/seed.js'
import { accessOptions } from './accessOptions.js'
import { stopTestDb } from './payload.config.js'

// The guardrail messages are part of the contract.
const LOCKED = "This role is locked by the app and can't be changed here."
const LAST_ADMIN = 'At least one user must keep a super-admin role.'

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

const makeUser = async (roles?: number[]) =>
  payload.create({
    collection: 'users',
    data: {
      email: `${unique('u')}@example.com`,
      password: 'test-password',
      ...(roles ? { roles } : {}),
    },
  })

/** The user as the request would hold it: roles populated, collection set. */
const actingAs = async (id: number | string) => {
  const user = await payload.findByID({ id, collection: 'users', depth: 1 })
  return { ...user, collection: 'users' as const }
}

const rolesOf = async (id: number | string) => {
  const user = await payload.findByID({ id, collection: 'users', depth: 0 })
  return (user.roles ?? []).map((r) => (typeof r === 'object' ? r.id : r)).sort()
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

describe('roles', () => {
  test('seeds create the roles once', async () => {
    const options = normalizeOptions(accessOptions, payload.config as unknown as Config)
    await seedRoles(payload, options)
    await seedRoles(payload, options)
    const { docs } = await payload.find({
      collection: 'roles',
      limit: 100,
      where: { slug: { in: ['admin', 'editor', 'author'] } },
    })
    expect(docs.map((d) => d.slug).sort()).toEqual(['admin', 'author', 'editor'])
    expect(docs.find((d) => d.slug === 'admin')?.locked).toBe(true)
  })

  test("a locked role can't be updated or deleted, a super admin included", async () => {
    const admin = await actingAs((await makeUser([await roleId('admin')])).id)
    const adminRole = await roleId('admin')
    await expect(
      payload.update({
        id: adminRole,
        collection: 'roles',
        data: { name: 'Renamed' },
        overrideAccess: false,
        user: admin,
      }),
    ).rejects.toMatchObject({ message: LOCKED, status: 403 })
    await expect(
      payload.delete({ id: adminRole, collection: 'roles', overrideAccess: false, user: admin }),
    ).rejects.toMatchObject({ message: LOCKED, status: 403 })
  })

  test("slug can't change after create", async () => {
    const admin = await actingAs((await makeUser([await roleId('admin')])).id)
    const role = await payload.create({
      collection: 'roles',
      data: { name: 'Temp', slug: unique('temp') },
      overrideAccess: false,
      user: admin,
    })
    await expect(
      payload.update({
        id: role.id,
        collection: 'roles',
        data: { slug: unique('other') },
        overrideAccess: false,
        user: admin,
      }),
    ).rejects.toMatchObject({ message: "The slug of a role can't be changed.", status: 403 })
    const same = await payload.update({
      id: role.id,
      collection: 'roles',
      data: { name: 'Temp 2', slug: role.slug },
      overrideAccess: false,
      user: admin,
    })
    expect(same.name).toBe('Temp 2')
  })

  test("a role still assigned can't be deleted", async () => {
    const admin = await actingAs((await makeUser([await roleId('admin')])).id)
    const role = await payload.create({
      collection: 'roles',
      data: { name: 'Shared', slug: unique('shared') },
    })
    const a = await makeUser([role.id])
    const b = await makeUser([role.id])
    await expect(
      payload.delete({ id: role.id, collection: 'roles', overrideAccess: false, user: admin }),
    ).rejects.toMatchObject({
      message: 'This role is still assigned to 2 users. Remove it from them first.',
      status: 403,
    })
    await payload.update({ id: a.id, collection: 'users', data: { roles: [] } })
    await payload.update({ id: b.id, collection: 'users', data: { roles: [] } })
    const deleted = await payload.delete({
      id: role.id,
      collection: 'roles',
      overrideAccess: false,
      user: admin,
    })
    expect(deleted.id).toBe(role.id)
  })

  test("a user without manageRoles can't change roles, their own included", async () => {
    const authorId = await roleId('author')
    const adminRole = await roleId('admin')
    const author = await makeUser([authorId])
    await payload.update({
      id: author.id,
      collection: 'users',
      data: { roles: [adminRole] },
      overrideAccess: false,
      user: await actingAs(author.id),
    })
    expect(await rolesOf(author.id)).toEqual([authorId])

    const other = await makeUser([authorId])
    await payload.update({
      id: other.id,
      collection: 'users',
      data: { roles: [adminRole] },
      overrideAccess: false,
      user: await actingAs(author.id),
    })
    expect(await rolesOf(other.id)).toEqual([authorId])
  })

  test("a user without manageRoles can't set roles on create, so the defaults apply", async () => {
    const created = await payload.create({
      collection: 'users',
      data: {
        email: `${unique('reg')}@example.com`,
        password: 'test-password',
        roles: [await roleId('admin')],
      },
      overrideAccess: false,
      user: await actingAs((await makeUser([await roleId('author')])).id),
    })
    expect(await rolesOf(created.id)).toEqual([await roleId('author')])
  })

  test('the last super admin keeps their role', async () => {
    const adminRole = await roleId('admin')
    const editorRole = await roleId('editor')
    const { docs: admins } = await payload.find({
      collection: 'users',
      limit: 100,
      where: { roles: { contains: adminRole } },
    })
    const keeper = admins[0] ?? (await makeUser([adminRole]))
    // Leave one admin standing by moving the others to editor.
    for (const other of admins.slice(1)) {
      await payload.update({ id: other.id, collection: 'users', data: { roles: [editorRole] } })
    }
    const acting = await actingAs(keeper.id)
    await expect(
      payload.update({
        id: keeper.id,
        collection: 'users',
        data: { roles: [editorRole] },
        overrideAccess: false,
        user: acting,
      }),
    ).rejects.toMatchObject({ message: LAST_ADMIN, status: 403 })
    expect(await rolesOf(keeper.id)).toEqual([adminRole])

    const second = await makeUser([adminRole])
    await payload.update({
      id: keeper.id,
      collection: 'users',
      data: { roles: [editorRole] },
      overrideAccess: false,
      user: acting,
    })
    expect(await rolesOf(keeper.id)).toEqual([editorRole])
    expect(await rolesOf(second.id)).toEqual([adminRole])
  })

  test('defaultRoles apply only when none are given', async () => {
    const authorId = await roleId('author')
    const editorId = await roleId('editor')
    const none = await makeUser()
    expect(await rolesOf(none.id)).toEqual([authorId])
    const empty = await makeUser([])
    expect(await rolesOf(empty.id)).toEqual([authorId])
    const given = await makeUser([editorId])
    expect(await rolesOf(given.id)).toEqual([editorId])
  })

  test('roles are not in the JWT', async () => {
    const user = await makeUser([await roleId('editor')])
    const { token } = await payload.login({
      collection: 'users',
      data: { email: user.email, password: 'test-password' },
    })
    const claims = JSON.parse(Buffer.from(token!.split('.')[1], 'base64url').toString())
    expect(claims.email).toBe(user.email)
    expect(claims).not.toHaveProperty('roles')
  })
})
