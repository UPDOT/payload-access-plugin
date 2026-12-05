import type { Payload } from 'payload'

import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import type { RolePermissions } from '../src/core/types.js'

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
})
