import type { Payload } from 'payload'

import config from '@payload-config'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import fs from 'fs'
import path from 'path'
import { buildConfig, getPayload } from 'payload'
import { accessPlugin } from 'payload-access-plugin'
import { fileURLToPath } from 'url'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { testEmailAdapter } from './helpers/testEmailAdapter.js'
import { stopTestDb } from './payload.config.js'

let payload: Payload
let disabled: Payload | undefined

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  try {
    await disabled?.destroy()
    await payload?.destroy()
  } finally {
    await stopTestDb()
  }
})

describe('dev app', () => {
  test('the dev app boots with the plugin', () => {
    expect(payload.collections.posts).toBeDefined()
  })
})

describe('enabled: false', () => {
  test('keeps the schema and adds nothing else', async () => {
    const dbFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'test-disabled.db')
    fs.rmSync(dbFile, { force: true })

    const disabledConfig = await buildConfig({
      collections: [
        { slug: 'users', auth: true, fields: [] },
        // No access functions: Payload's default is "signed in".
        { slug: 'posts', fields: [{ name: 'title', type: 'text' }], versions: { drafts: true } },
      ],
      db: sqliteAdapter({ client: { url: `file:${dbFile}` } }),
      email: testEmailAdapter,
      plugins: [
        accessPlugin({
          enabled: false,
          locks: [{ action: 'publish', roles: '*', target: '*', value: 'deny' }],
          ownership: { field: 'createdBy' },
        }),
      ],
      secret: 'test-secret_key',
    })
    disabled = await getPayload({ config: disabledConfig, key: 'access-plugin-disabled' })

    expect(disabled.collections.roles).toBeDefined()
    expect(
      disabled.collections.users.config.fields.some((f) => 'name' in f && f.name === 'roles'),
    ).toBe(true)
    expect(disabled.config.endpoints.some((e) => e.path.startsWith('/access-plugin'))).toBe(false)
    expect(disabled.config.admin.components?.views?.accessPlugin).toBeUndefined()

    // No wrapping: a signed-in user without any role publishes despite the deny lock.
    const created = await disabled.create({
      collection: 'users',
      data: { email: `author-${Date.now()}@example.com`, password: 'test-password' },
    })
    const user = { ...created, collection: 'users' as const }
    const post = await disabled.create({
      collection: 'posts',
      data: { _status: 'published', title: `post-${Date.now()}` },
      overrideAccess: false,
      user,
    })
    expect(post._status).toBe('published')
  })
})
