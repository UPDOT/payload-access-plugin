import { describe, expect, test } from 'vitest'

import type { SchemaResponse } from '../endpoints/schema.js'
import type { RoleRow } from './model.js'

import {
  cellValue,
  describeStale,
  hasConflict,
  lockedValue,
  nextValue,
  setCell,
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
})
