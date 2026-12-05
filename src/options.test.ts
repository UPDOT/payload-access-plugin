import type { CollectionConfig, Config, GlobalConfig } from 'payload'

import { describe, expect, it } from 'vitest'

import type { AccessPluginOptions } from './types.js'

import { normalizeOptions } from './options.js'

/** Options typed against the app's generated slugs; these tests use made-up ones. */
const norm = (options: unknown, cfg: Config) =>
  normalizeOptions(options as AccessPluginOptions, cfg)

const collection = (slug: string, extra: Partial<CollectionConfig> = {}): CollectionConfig =>
  ({ slug, fields: [{ name: 'title', type: 'text' }], ...extra }) as CollectionConfig

const config = {
  admin: { user: 'staff' },
  collections: [
    collection('staff', { auth: true }),
    collection('roles'),
    collection('payload-preferences'),
    collection('payload-migrations'),
    collection('payload-locked-documents'),
    collection('payload-jobs'),
    collection('payload-other'),
    collection('customers', { labels: { plural: { en: 'Clients' }, singular: 'Client' } }),
    collection('orders', {
      admin: { group: 'Shop' },
      fields: [{ name: 'total', type: 'number' }],
      labels: { plural: 'Orders', singular: 'Order' },
    }),
    collection('posts', {
      fields: [
        { name: 'title', type: 'text' },
        { name: 'body', type: 'richText' },
        { name: 'secretNote', type: 'text' },
        { name: 'hint', type: 'ui', admin: { components: {} } },
        { name: 'seo', type: 'group', fields: [{ name: 'metaTitle', type: 'text' }] },
        { type: 'row', fields: [{ name: 'rowField', type: 'text' }] },
        { type: 'collapsible', fields: [{ name: 'collField', type: 'text' }], label: 'More' },
        {
          type: 'tabs',
          tabs: [
            { name: 'meta', fields: [{ name: 'inTab', type: 'text' }] },
            { fields: [{ name: 'plainTab', type: 'text' }], label: 'Plain' },
          ],
        },
        { name: 'items', type: 'array', fields: [{ name: 'inner', type: 'text' }] },
      ],
      versions: { drafts: true },
    }),
    collection('versioned', { versions: true }),
  ],
  globals: [
    { slug: 'site', fields: [{ name: 'name', type: 'text' }], label: 'Site' },
    { slug: 'nav', fields: [], versions: { drafts: true } },
    { slug: 'footer', fields: [], versions: true },
  ] as GlobalConfig[],
} as unknown as Config

describe('normalizeOptions', () => {
  it('governs every collection except roles and payload internals by default', () => {
    const n = norm({}, config)
    expect(Object.keys(n.targets.collections)).toEqual([
      'staff',
      'customers',
      'orders',
      'posts',
      'versioned',
    ])
    expect(n.rolesSlug).toBe('roles')
  })

  it('also excludes a custom roles slug', () => {
    const n = norm({ roles: { slug: 'staff' } }, config)
    expect(n.targets.collections).not.toHaveProperty('staff')
    expect(n.targets.collections).toHaveProperty('roles')
  })

  it('supports include and exclude lists for collections and globals', () => {
    expect(
      Object.keys(
        norm({ govern: { collections: { exclude: ['customers'] } } }, config).targets.collections,
      ),
    ).not.toContain('customers')
    expect(
      Object.keys(
        norm({ govern: { collections: ['posts', 'orders'] } }, config).targets.collections,
      ),
    ).toEqual(['orders', 'posts'])
    expect(
      Object.keys(
        norm({ govern: { collections: { include: ['posts'] } } }, config).targets.collections,
      ),
    ).toEqual(['posts'])
    expect(Object.keys(norm({ govern: { globals: ['nav'] } }, config).targets.globals)).toEqual([
      'nav',
    ])
    expect(
      Object.keys(norm({ govern: { collections: true, globals: true } }, config).targets.globals),
    ).toEqual(['site', 'nav', 'footer'])
  })

  it('derives actions per collection and global, and scopes custom actions', () => {
    const n = norm(
      {
        actions: [
          { name: 'export', appliesTo: ['orders'], label: 'Export' },
          { name: 'audit', label: 'Audit' },
        ],
      },
      config,
    )
    expect(n.targets.collections.posts).toEqual([
      'read',
      'create',
      'update',
      'delete',
      'readVersions',
      'publish',
      'audit',
    ])
    expect(n.targets.collections.orders).toEqual([
      'read',
      'create',
      'update',
      'delete',
      'export',
      'audit',
    ])
    expect(n.targets.collections.versioned).toEqual([
      'read',
      'create',
      'update',
      'delete',
      'readVersions',
      'audit',
    ])
    expect(n.targets.globals.site).toEqual(['read', 'update', 'audit'])
    expect(n.targets.globals.nav).toEqual(['read', 'update', 'readVersions', 'publish', 'audit'])
    expect(n.targets.globals.footer).toEqual(['read', 'update', 'readVersions', 'audit'])
    expect(n.customActions).toHaveLength(2)
  })

  it('lists named top-level fields, recursing into named groups and tabs', () => {
    const n = norm({}, config)
    expect(n.targets.fields.posts).toEqual([
      'title',
      'body',
      'secretNote',
      'seo.metaTitle',
      'rowField',
      'collField',
      'meta.inTab',
      'plainTab',
      'items',
    ])
    expect(n.targets.fields.site).toEqual(['name'])
  })

  it('limits or disables field governance', () => {
    expect(norm({ govern: { fields: false } }, config).targets.fields).toEqual({})
    expect(
      norm({ govern: { fields: { posts: ['title', 'seo.metaTitle'] } } }, config).targets.fields,
    ).toEqual({ posts: ['title', 'seo.metaTitle'] })
  })

  it('applies ownership to every collection or only the listed ones', () => {
    const all = norm({ ownership: { field: 'createdBy' } }, config)
    expect(all.ownership).toEqual({
      customers: 'createdBy',
      orders: 'createdBy',
      posts: 'createdBy',
      staff: 'createdBy',
      versioned: 'createdBy',
    })
    const some = norm(
      {
        govern: { collections: ['posts', 'orders'] },
        ownership: { customers: 'x', orders: 'owner' },
      },
      config,
    )
    expect(some.ownership).toEqual({ orders: 'owner' })
    expect(norm({}, config).ownership).toEqual({})
  })

  it('defaults superAdmin and manageRoles to false and superAdmin', () => {
    const n = norm({}, config)
    expect(n.superAdmin({})).toBe(false)
    expect(n.manageRoles({})).toBe(false)
    const custom = norm(
      { superAdmin: (u: { root?: boolean } | undefined) => u?.root === true },
      config,
    )
    expect(custom.manageRoles({ root: true })).toBe(true)
    const explicit = norm({ manageRoles: () => true }, config)
    expect(explicit.manageRoles({})).toBe(true)
    expect(explicit.superAdmin({})).toBe(false)
  })

  it('fills in scalar defaults', () => {
    const n = norm({}, config)
    expect(n).toMatchObject({
      admin: { path: '/access' },
      cacheTtlMs: 30000,
      defaultRoles: [],
      enabled: true,
      locks: [],
      seed: [],
      usersSlugs: ['staff'],
    })
    const o = norm(
      {
        admin: { group: 'Admin', label: 'Matrix', path: '/m' },
        cache: { ttlSeconds: 5 },
        enabled: false,
        users: ['a', 'b'],
      },
      config,
    )
    expect(o).toMatchObject({
      admin: { group: 'Admin', label: 'Matrix', path: '/m' },
      cacheTtlMs: 5000,
      enabled: false,
      usersSlugs: ['a', 'b'],
    })
    expect(norm({ users: 'x' }, config).usersSlugs).toEqual(['x'])
    expect(norm({}, {} as Config).usersSlugs).toEqual(['users'])
  })

  it('builds labels for targets, actions and fields', () => {
    const n = norm({ actions: [{ name: 'export', label: 'Export data' }] }, config)
    expect(n.labels.customers).toMatchObject({ kind: 'collection', label: 'Clients' })
    expect(n.labels.orders).toMatchObject({ group: 'Shop', label: 'Orders' })
    expect(n.labels.posts.label).toBe('posts')
    expect(n.labels.site).toMatchObject({ kind: 'global', label: 'Site' })
    expect(n.labels.nav.label).toBe('nav')
    expect(n.labels.posts.actions).toContainEqual({ name: 'readVersions', label: 'Read versions' })
    expect(n.labels.posts.actions).toContainEqual({ name: 'export', label: 'Export data' })
    expect(n.labels.posts.fields[0]).toEqual({ label: 'title', path: 'title' })
  })

  it('treats a collection named like an Object.prototype member as ordinary', () => {
    const cfg = {
      collections: [collection('users', { auth: true }), collection('constructor')],
    } as Config
    const n = norm(
      { govern: { fields: { posts: ['title'] } }, ownership: { posts: 'author' } },
      cfg,
    )
    expect(n.targets.fields).not.toHaveProperty('constructor')
    expect(n.ownership).toEqual({})
    const m = norm({ ownership: { users: 'self' } }, cfg)
    expect(m.ownership).toEqual({ users: 'self' })
    expect(m.targets.collections).toHaveProperty('constructor')
  })
})
