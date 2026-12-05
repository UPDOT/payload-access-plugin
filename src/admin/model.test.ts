import { describe, expect, test } from 'vitest'

import type { SchemaResponse } from '../endpoints/schema.js'
import type { RoleRow } from './model.js'

import {
  allowAllView,
  applicableLocks,
  cellValue,
  clearRow,
  cycleCell,
  describeStale,
  fieldRuleValue,
  grantsOf,
  hasConflict,
  lockedValue,
  nextFieldRule,
  nextValue,
  readOnlyPermissions,
  setCell,
  setFieldRule,
  slugify,
  staleTargets,
} from './model.js'

describe('nextValue', () => {
  test('cycles none, all, own, none where own is possible', () => {
    expect(nextValue('none', true)).toBe('all')
    expect(nextValue('all', true)).toBe('own')
    expect(nextValue('own', true)).toBe('none')
  })

  test('skips own where it is not possible', () => {
    expect(nextValue('all', false)).toBe('none')
  })
})

describe('setCell', () => {
  test('sets a value without changing the input, and prunes empty objects on none', () => {
    const before = { collections: { posts: { read: 'all' as const } } }
    const after = setCell(before, 'collection', 'posts', 'update', 'own')
    expect(cellValue(after, 'collection', 'posts', 'update')).toBe('own')
    expect(before.collections.posts).toEqual({ read: 'all' })
    const cleared = setCell(
      setCell(after, 'collection', 'posts', 'update', 'none'),
      'collection',
      'posts',
      'read',
      'none',
    )
    expect(cleared).toEqual({})
  })

  test('keeps fields and custom', () => {
    const next = setCell(
      { custom: ['x'], fields: { posts: { a: 'hidden' } } },
      'global',
      'settings',
      'read',
      'all',
    )
    expect(next.custom).toEqual(['x'])
    expect(next.fields).toEqual({ posts: { a: 'hidden' } })
    expect(next.globals).toEqual({ settings: { read: 'all' } })
  })
})

describe('lockedValue', () => {
  const locks = [
    { action: 'publish', roles: '*' as const, target: '*', value: 'deny' as const },
    { action: 'publish', roles: ['admin'], target: '*', value: 'allow' as const },
  ]
  test('the last matching lock wins', () => {
    expect(lockedValue(locks, 'author', 'posts', 'publish')).toBe('none')
    expect(lockedValue(locks, 'admin', 'posts', 'publish')).toBe('all')
  })

  test('is undefined when no lock matches', () => {
    expect(lockedValue(locks, 'author', 'posts', 'read')).toBeUndefined()
  })
})

describe('staleTargets', () => {
  test('lists targets in role JSON that the schema does not have', () => {
    const schema = {
      targets: {
        posts: {
          actions: [{ name: 'read', label: 'Read' }],
          fields: [],
          kind: 'collection',
          label: 'posts',
        },
      },
    } as unknown as SchemaResponse
    const roles: RoleRow[] = [
      {
        id: 1,
        name: 'A',
        slug: 'a',
        locked: false,
        permissions: { collections: { 'old-collection': { read: 'all' }, posts: { read: 'all' } } },
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    expect(staleTargets(roles, schema)).toEqual([{ slug: 'old-collection', kind: 'collection' }])
  })
})

describe('stale actions', () => {
  const schema = {
    targets: {
      posts: {
        actions: [{ name: 'read', label: 'Read' }],
        fields: [],
        kind: 'collection',
        label: 'posts',
      },
    },
  } as unknown as SchemaResponse
  const role = (permissions: RoleRow['permissions']): RoleRow => ({
    id: 1,
    name: 'A',
    slug: 'a',
    locked: false,
    permissions,
    updatedAt: 'x',
  })

  test('reports a stored action the target no longer has', () => {
    const roles = [role({ collections: { posts: { read: 'all', retired: 'own' } } })]
    const stale = staleTargets(roles, schema)
    expect(stale).toEqual([{ slug: 'posts', action: 'retired', kind: 'collection' }])
    expect(describeStale(roles[0].permissions, stale[0])).toBe('retired: own')
  })

  test('keeps the stale action in the JSON when a live cell is edited', () => {
    const next = setCell(
      { collections: { posts: { read: 'all', retired: 'own' } } },
      'collection',
      'posts',
      'read',
      'none',
    )
    expect(next).toEqual({ collections: { posts: { retired: 'own' } } })
  })
})

describe('hasConflict', () => {
  test('is true only when the server stamp differs from the loaded one', () => {
    expect(hasConflict('a', 'b')).toBe(true)
    expect(hasConflict('a', 'a')).toBe(false)
    expect(hasConflict('a', undefined)).toBe(false)
  })

  test('is false when the loaded stamp is empty (a role created this session)', () => {
    expect(hasConflict('', '2026-01-01T00:00:00.000Z')).toBe(false)
  })
})

describe('the new-role helpers', () => {
  const schema = {
    locks: [
      { action: 'publish', roles: '*', target: '*', value: 'deny' },
      { action: 'publish', roles: ['editor'], target: 'posts', value: 'allow' },
      { action: 'read', roles: ['support-agent'], target: 'orders', value: 'own' },
    ],
    ownership: [],
    rolesSlug: 'roles',
    targets: {
      orders: {
        actions: [
          { name: 'read', label: 'Read' },
          { name: 'update', label: 'Update' },
        ],
        fields: [],
        kind: 'collection',
        label: 'orders',
      },
      settings: {
        actions: [{ name: 'read', label: 'Read' }],
        fields: [],
        kind: 'global',
        label: 's',
      },
    },
  } as unknown as SchemaResponse

  test('slugify makes lowercase kebab-case', () => {
    expect(slugify('  Support Agent! ')).toBe('support-agent')
    expect(slugify('Ops_Team  2')).toBe('ops-team-2')
    expect(slugify('Équipe Ñandú')).toBe('equipe-nandu')
    expect(slugify('日本語')).toBe('')
  })

  test('readOnlyPermissions grants read on every collection and global', () => {
    expect(readOnlyPermissions(schema)).toEqual({
      collections: { orders: { read: 'all' } },
      globals: { settings: { read: 'all' } },
    })
  })

  test('allowAllView sets read all on every collection; clearRow empties one row', () => {
    const start = { collections: { orders: { update: 'all' as const } } }
    const viewed = allowAllView(start, schema)
    expect(viewed.collections?.orders).toEqual({ read: 'all', update: 'all' })
    expect(clearRow(viewed, 'collection', 'orders').collections).toBeUndefined()
  })

  test('field rules cycle inherit, hidden, readOnly, inherit and keep other keys', () => {
    expect(nextFieldRule('inherit')).toBe('hidden')
    expect(nextFieldRule('hidden')).toBe('readOnly')
    expect(nextFieldRule('readOnly')).toBe('inherit')
    const set = setFieldRule({ custom: ['x'] }, 'posts', 'title', 'hidden')
    expect(set).toEqual({ custom: ['x'], fields: { posts: { title: 'hidden' } } })
    expect(fieldRuleValue(set, 'posts', 'title')).toBe('hidden')
    expect(setFieldRule(set, 'posts', 'title', 'inherit')).toEqual({ custom: ['x'] })
  })

  test('applicableLocks keeps locks for every role or naming the slug', () => {
    expect(applicableLocks(schema.locks, 'support-agent').map((l) => l.action + l.target)).toEqual([
      'publish*',
      'readorders',
    ])
    expect(applicableLocks(schema.locks, 'other')).toHaveLength(1)
  })

  test('grantsOf lists what a role is granted', () => {
    expect(
      grantsOf({ collections: { orders: { read: 'all', update: 'own' } } }, schema).map(
        (g) => `${g.slug}:${g.action}:${g.value}`,
      ),
    ).toEqual(['orders:read:all', 'orders:update:own'])
  })

  test('cycleCell moves one cell along the cycle, own only where owned', () => {
    const owned = { ...schema, ownership: ['orders'] } as SchemaResponse
    let p = cycleCell({}, owned, 'collection', 'orders', 'read')
    expect(p).toEqual({ collections: { orders: { read: 'all' } } })
    p = cycleCell(p, owned, 'collection', 'orders', 'read')
    expect(cellValue(p, 'collection', 'orders', 'read')).toBe('own')
    expect(cycleCell(p, owned, 'collection', 'orders', 'read')).toEqual({})
    const all = cycleCell({}, schema, 'collection', 'orders', 'read')
    expect(cycleCell(all, schema, 'collection', 'orders', 'read')).toEqual({})
  })
})
