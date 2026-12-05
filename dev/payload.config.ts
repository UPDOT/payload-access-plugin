import type { Config } from 'payload'

import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import fs from 'fs'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import path from 'path'
import { buildConfig } from 'payload'
import { accessPlugin } from 'payload-access-plugin'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { accessOptions } from './accessOptions.js'
import { fieldAccessCalls } from './helpers/fieldAccessSpy.js'
import { testEmailAdapter } from './helpers/testEmailAdapter.js'
import { seed } from './seed.js'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

if (!process.env.ROOT_DIR) {
  process.env.ROOT_DIR = dirname
}

/**
 * Picks the database from TEST_DB: sqlite (default, file dev/test.db), postgres (DATABASE_URL)
 * or mongodb (an in-memory replica set).
 */
let memoryDB: MongoMemoryReplSet | undefined

/** Stops the in-memory MongoDB started for TEST_DB=mongodb. Call it after payload.destroy(). */
export const stopTestDb = async (): Promise<void> => {
  await memoryDB?.stop()
  memoryDB = undefined
}

const buildDatabase = async (): Promise<Config['db']> => {
  const kind = process.env.TEST_DB || 'sqlite'

  if (kind === 'postgres') {
    return postgresAdapter({
      pool: { connectionString: process.env.DATABASE_URL || '' },
      push: true,
    })
  }

  if (kind === 'mongodb') {
    memoryDB = await MongoMemoryReplSet.create({
      replSet: { count: 1, dbName: 'payloadmemory' },
    })
    return mongooseAdapter({ ensureIndexes: true, url: `${memoryDB.getUri()}&retryWrites=true` })
  }

  const dbFile = path.resolve(dirname, 'test.db')
  // Tests start from a clean file. The dev server builds this config once per bundle, so it must
  // not delete a file another bundle already has open.
  if (process.env.VITEST) {
    fs.rmSync(dbFile, { force: true })
  }
  return sqliteAdapter({ client: { url: `file:${dbFile}` } })
}

const buildDevConfig = async () => {
  return buildConfig({
    admin: {
      importMap: {
        baseDir: path.resolve(dirname),
      },
      user: 'users',
    },
    collections: [
      {
        slug: 'users',
        auth: { depth: 1 },
        fields: [],
      },
      {
        slug: 'posts',
        fields: [
          { name: 'title', type: 'text' },
          { name: 'body', type: 'textarea' },
          { name: 'secretNote', type: 'text' },
          { name: 'internalCode', type: 'text', access: { read: () => false } },
          { name: 'seo', type: 'group', fields: [{ name: 'metaTitle', type: 'text' }] },
          {
            name: 'appGuarded',
            type: 'text',
            access: {
              update: (args) => {
                fieldAccessCalls.push(args as unknown as Record<string, unknown>)
                return Promise.resolve(false)
              },
            },
          },
          { type: 'row', fields: [{ name: 'inRow', type: 'text' }] },
          { type: 'collapsible', fields: [{ name: 'inCollapsible', type: 'text' }], label: 'More' },
          {
            type: 'tabs',
            tabs: [
              { name: 'meta', fields: [{ name: 'inNamedTab', type: 'text' }] },
              { fields: [{ name: 'inUnnamedTab', type: 'text' }], label: 'Plain' },
            ],
          },
        ],
        versions: { drafts: true },
      },
      {
        slug: 'pages',
        fields: [{ name: 'title', type: 'text' }],
        versions: { drafts: true },
      },
      {
        slug: 'media',
        fields: [],
        upload: {
          staticDir: path.resolve(dirname, 'media'),
        },
      },
      {
        slug: 'orders',
        access: { delete: () => false },
        fields: [
          { name: 'total', type: 'number' },
          { name: 'status', type: 'text' },
        ],
      },
      {
        slug: 'customers',
        access: { read: ({ req }) => (req.user ? { name: { not_equals: 'hidden' } } : false) },
        fields: [{ name: 'name', type: 'text' }],
      },
    ],
    db: await buildDatabase(),
    editor: lexicalEditor(),
    email: testEmailAdapter,
    globals: [
      {
        slug: 'settings',
        fields: [
          { name: 'siteName', type: 'text' },
          { name: 'apiKey', type: 'text' },
        ],
      },
    ],
    onInit: async (payload) => {
      await seed(payload)
    },
    plugins: [accessPlugin(accessOptions)],
    secret: process.env.PAYLOAD_SECRET || 'test-secret_key',
    sharp,
    typescript: {
      outputFile: path.resolve(dirname, 'payload-types.ts'),
    },
  })
}

export default buildDevConfig()
