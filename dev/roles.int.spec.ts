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

/** A role that lets its holder manage users documents, but not roles (that is manageRoles). */
const usersEditorRole = async () => {
  const role = await payload.create({
    collection: 'roles',
    data: {
      name: unique('Users editor'),
      slug: unique('users-editor'),
      permissions: { collections: { users: { create: 'all', read: 'all', update: 'all' } } },
    },
  })
  return role.id
}

const rolesOf = async (id: number | string) => {
  const user = await payload.findByID({ id, collection: 'users', depth: 0 })
  return (user.roles ?? []).map((r) => (typeof r === 'object' ? r.id : r)).sort()
}

/**
 * Runs with exactly `count` fresh super admins. Existing admins are moved to the editor role
 * meanwhile and restored afterwards, and the fresh ones are removed, so shared data is untouched.
 */
const withAdmins = async (count: number, run: (fresh: { id: number }[]) => Promise<void>) => {
  const adminRole = await roleId('admin')
  const editorRole = await roleId('editor')
  const fresh = []
  for (let i = 0; i < count; i += 1) {
    fresh.push(await makeUser([adminRole]))
  }
  const { docs } = await payload.find({
    collection: 'users',
    depth: 0,
    limit: 1000,
    pagination: false,
    where: {
      and: [{ roles: { contains: adminRole } }, { id: { not_in: fresh.map((u) => u.id) } }],
    },
  })
  const saved = docs.map((doc) => ({ id: doc.id, roles: [...(doc.roles as number[])] }))
  try {
    for (const user of saved) {
      await payload.update({ id: user.id, collection: 'users', data: { roles: [editorRole] } })
    }
    await run(fresh)
  } finally {
    for (const user of saved) {
      await payload.update({ id: user.id, collection: 'users', data: { roles: user.roles } })
    }
    for (const user of fresh) {
      await payload.delete({ id: user.id, collection: 'users' }).catch(() => undefined)
    }
  }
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
    const author = await makeUser([authorId, await usersEditorRole()])
    await payload.update({
      id: author.id,
      collection: 'users',
      data: { roles: [adminRole] },
      overrideAccess: false,
      user: await actingAs(author.id),
    })
    expect(await rolesOf(author.id)).toContain(authorId)
    expect(await rolesOf(author.id)).not.toContain(adminRole)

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
      user: await actingAs((await makeUser([await usersEditorRole()])).id),
    })
    expect(await rolesOf(created.id)).toEqual([await roleId('author')])
  })

  test('the last super admin keeps their role', async () => {
    const adminRole = await roleId('admin')
    const editorRole = await roleId('editor')
    await withAdmins(1, async ([keeper]) => {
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
  })

  test('a bulk update cannot remove every super admin', async () => {
    const adminRole = await roleId('admin')
    const editorRole = await roleId('editor')
    await withAdmins(2, async ([first, second]) => {
      const where = { id: { in: [first.id, second.id] } }
      await expect(
        payload.update({
          collection: 'users',
          data: { roles: [editorRole] },
          overrideAccess: false,
          user: await actingAs(first.id),
          where,
        }),
      ).rejects.toMatchObject({ message: LAST_ADMIN, status: 403 })
      expect(await rolesOf(first.id)).toEqual([adminRole])
      expect(await rolesOf(second.id)).toEqual([adminRole])

      // One admin left standing is fine.
      await payload.update({
        collection: 'users',
        data: { roles: [editorRole] },
        overrideAccess: false,
        user: await actingAs(first.id),
        where: { id: { equals: second.id } },
      })
      expect(await rolesOf(second.id)).toEqual([editorRole])
    })
  })

  test('the last super admin cannot be deleted, one by one or in bulk', async () => {
    const adminRole = await roleId('admin')
    await withAdmins(1, async ([only]) => {
      await expect(
        payload.delete({
          id: only.id,
          collection: 'users',
          overrideAccess: false,
          user: await actingAs(only.id),
        }),
      ).rejects.toMatchObject({ message: LAST_ADMIN, status: 403 })
      await expect(payload.delete({ id: only.id, collection: 'users' })).rejects.toMatchObject({
        message: LAST_ADMIN,
        status: 403,
      })
      await expect(
        payload.delete({ collection: 'users', where: { id: { equals: only.id } } }),
      ).rejects.toMatchObject({ message: LAST_ADMIN, status: 403 })
      expect(await rolesOf(only.id)).toEqual([adminRole])
    })
    await withAdmins(2, async ([first, second]) => {
      await expect(
        payload.delete({
          collection: 'users',
          where: { id: { in: [first.id, second.id] } },
        }),
      ).rejects.toMatchObject({ message: LAST_ADMIN, status: 403 })
      const deleted = await payload.delete({ id: second.id, collection: 'users' })
      expect(deleted.id).toBe(second.id)
    })
  })

  test("clients can't set locked on create or update", async () => {
    const admin = await actingAs((await makeUser([await roleId('admin')])).id)
    const role = await payload.create({
      collection: 'roles',
      data: { name: 'Sneaky', slug: unique('sneaky'), locked: true },
      overrideAccess: false,
      user: admin,
    })
    expect(role.locked).toBe(false)
    const updated = await payload.update({
      id: role.id,
      collection: 'roles',
      data: { name: 'Sneaky 2', locked: true },
      overrideAccess: false,
      user: admin,
    })
    expect(updated.locked).toBe(false)
    expect(updated.name).toBe('Sneaky 2')
  })

  test('role versions are all kept', () => {
    expect(payload.collections.roles.config.versions).toMatchObject({ maxPerDoc: 0 })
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

  describe('granting a super-admin role', () => {
    const GRANT = 'Only a super admin can grant a super-admin role.'

    /** A manager: passes manageRoles through the dev 'manager' slug, edits users, is no super admin. */
    const makeManager = async () => {
      const role = await payload.create({
        collection: 'roles',
        data: {
          name: unique('Manager'),
          slug: 'manager',
          permissions: { collections: { users: { create: 'all', read: 'all', update: 'all' } } },
        },
      })
      return makeUser([role.id])
    }

    /** Runs with a fresh manager and removes the manager and the 'manager' role afterwards. */
    const withManager = async (run: (manager: { id: number }) => Promise<void>) => {
      const manager = await makeManager()
      try {
        await run(manager)
      } finally {
        await payload.delete({ id: manager.id, collection: 'users' })
        await payload.delete({ collection: 'roles', where: { slug: { equals: 'manager' } } })
      }
    }

    test('a manager who is no super admin cannot grant admin, but can grant editor', async () => {
      await withManager(async (manager) => {
        const acting = await actingAs(manager.id)
        const adminRole = await roleId('admin')
        const editorRole = await roleId('editor')
        const target = await makeUser([await roleId('author')])

        await expect(
          payload.update({
            id: manager.id,
            collection: 'users',
            data: { roles: [...(await rolesOf(manager.id)), adminRole] },
            overrideAccess: false,
            user: acting,
          }),
        ).rejects.toMatchObject({ message: GRANT, status: 403 })
        await expect(
          payload.update({
            id: target.id,
            collection: 'users',
            data: { roles: [adminRole] },
            overrideAccess: false,
            user: acting,
          }),
        ).rejects.toMatchObject({ message: GRANT, status: 403 })
        await expect(
          payload.create({
            collection: 'users',
            data: {
              email: `${unique('u')}@example.com`,
              password: 'test-password',
              roles: [adminRole],
            },
            overrideAccess: false,
            user: acting,
          }),
        ).rejects.toMatchObject({ message: GRANT, status: 403 })
        await expect(
          payload.update({
            collection: 'users',
            data: { roles: [adminRole] },
            overrideAccess: false,
            user: acting,
            where: { id: { equals: target.id } },
          }),
        ).rejects.toMatchObject({ message: GRANT, status: 403 })
        expect(await rolesOf(target.id)).toEqual([await roleId('author')])

        await payload.update({
          id: target.id,
          collection: 'users',
          data: { roles: [editorRole] },
          overrideAccess: false,
          user: acting,
        })
        expect(await rolesOf(target.id)).toEqual([editorRole])
      })
    })

    test('a super admin can grant admin', async () => {
      const adminRole = await roleId('admin')
      const grantor = await makeUser([adminRole])
      const target = await makeUser([await roleId('author')])
      await payload.update({
        id: target.id,
        collection: 'users',
        data: { roles: [adminRole] },
        overrideAccess: false,
        user: await actingAs(grantor.id),
      })
      expect(await rolesOf(target.id)).toEqual([adminRole])
    })

    test('trusted calls without a user or with overrideAccess may grant admin', async () => {
      const adminRole = await roleId('admin')
      const target = await makeUser([await roleId('author')])
      await payload.update({ id: target.id, collection: 'users', data: { roles: [adminRole] } })
      expect(await rolesOf(target.id)).toEqual([adminRole])
    })
  })
})
