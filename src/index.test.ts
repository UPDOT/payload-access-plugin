import type { CollectionConfig, Config, Payload } from 'payload'

import { describe, expect, it } from 'vitest'

import { accessPlugin } from './index.js'

const appHook = () => undefined

const baseConfig = (onInit?: Config['onInit']): Config =>
  ({
    admin: { user: 'staff' },
    collections: [
      {
        slug: 'staff',
        auth: true,
        fields: [{ name: 'nickname', type: 'text' }],
        hooks: { beforeChange: [appHook], beforeDelete: [appHook], beforeOperation: [appHook] },
      },
      { slug: 'posts', fields: [{ name: 'title', type: 'text' }] },
    ],
    onInit,
  }) as unknown as Config

const find = (config: Config, slug: string) =>
  (config.collections ?? []).find((c) => c.slug === slug) as CollectionConfig

describe('accessPlugin', () => {
  it('adds the roles collection and the roles field, keeping the app hooks and fields', () => {
    const out = accessPlugin({ users: 'staff' as never })(baseConfig())
    expect(find(out, 'roles')).toBeDefined()
    const staff = find(out, 'staff')
    expect(staff.fields.map((f) => ('name' in f ? f.name : ''))).toEqual(['nickname', 'roles'])
    expect(staff.hooks?.beforeChange?.[0]).toBe(appHook)
    expect(staff.hooks?.beforeChange).toHaveLength(2)
    expect(staff.hooks?.beforeDelete?.[0]).toBe(appHook)
    expect(staff.hooks?.beforeDelete).toHaveLength(2)
    expect(staff.hooks?.beforeOperation?.[0]).toBe(appHook)
    expect(staff.hooks?.beforeOperation).toHaveLength(2)
    expect(find(out, 'posts')).toBeDefined()
  })

  it('puts only translations in the permissions field clientProps, never locks or targets', () => {
    const out = accessPlugin({
      locks: [{ action: 'publish', roles: '*', target: '*', value: 'deny' }],
      users: 'staff' as never,
    })(baseConfig())
    const field = find(out, 'roles').fields.find((f) => 'name' in f && f.name === 'permissions')
    const component = (
      field as { admin?: { components?: { Field?: { clientProps?: Record<string, unknown> } } } }
    ).admin?.components?.Field
    expect(Object.keys(component?.clientProps ?? {})).toEqual(['labels'])
    const serialized = JSON.stringify(component)
    expect(serialized).not.toContain('publish')
    expect(serialized).not.toContain('posts')
  })

  it('throws a clear error when a users collection is missing', () => {
    expect(() => accessPlugin({ users: 'nope' as never })(baseConfig())).toThrow(
      'payload-access-plugin: the users collection "nope" does not exist in the config.',
    )
  })

  it('awaits the app onInit before seeding', async () => {
    const order: string[] = []
    const out = accessPlugin({
      roles: { seed: [{ name: 'Admin', slug: 'admin', permissions: {} }] },
      users: 'staff' as never,
    })(
      baseConfig(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10))
        order.push('app')
      }),
    )
    const payload = {
      create: () => {
        order.push('seed')
        return Promise.resolve({})
      },
      find: () => Promise.resolve({ docs: [] }),
    } as unknown as Payload
    await out.onInit?.(payload)
    expect(order).toEqual(['app', 'seed'])
  })

  it('still adds the collection, field and guardrails when disabled', () => {
    const out = accessPlugin({ enabled: false, users: 'staff' as never })(baseConfig())
    const roles = find(out, 'roles')
    expect(roles.hooks?.beforeChange).toHaveLength(1)
    expect(roles.hooks?.beforeDelete).toHaveLength(1)
    expect(roles.versions).toMatchObject({ drafts: false, maxPerDoc: 0 })
    const staff = find(out, 'staff')
    expect(staff.fields.some((f) => 'name' in f && f.name === 'roles')).toBe(true)
    expect(staff.hooks?.beforeDelete).toHaveLength(2)
    expect(staff.hooks?.beforeOperation).toHaveLength(2)
  })

  it('lets the first user of a fresh install be given roles, then only managers', async () => {
    const out = accessPlugin({ manageRoles: () => false, users: 'staff' as never })(baseConfig())
    const field = find(out, 'staff').fields.find((f) => 'name' in f && f.name === 'roles') as {
      access: { create: (args: never) => boolean | Promise<boolean> }
    }
    const reqWith = (total: number) =>
      ({
        payload: { find: () => Promise.resolve({ docs: Array.from({ length: total }) }) },
        user: undefined,
      }) as never
    expect(await field.access.create({ req: reqWith(0) } as never)).toBe(true)
    expect(await field.access.create({ req: reqWith(3) } as never)).toBe(false)
  })

  it('wraps governed access only when enabled', () => {
    const appRead = () => true
    const config = (): Config =>
      ({
        ...baseConfig(),
        collections: [
          ...(baseConfig().collections ?? []),
          { slug: 'orders', access: { read: appRead }, fields: [] },
        ],
        globals: [{ slug: 'settings', access: { read: appRead }, fields: [] }],
      }) as unknown as Config
    const off = accessPlugin({ enabled: false, users: 'staff' as never })(config())
    expect(find(off, 'orders').access?.read).toBe(appRead)
    expect(off.globals?.[0].access?.read).toBe(appRead)
    expect(find(off, 'roles').access?.read).not.toBe(appRead)

    const on = accessPlugin({ users: 'staff' as never })(config())
    expect(find(on, 'orders').access?.read).not.toBe(appRead)
    expect(on.globals?.[0].access?.read).not.toBe(appRead)
  })
})
