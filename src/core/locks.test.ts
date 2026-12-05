import { describe, expect, it } from 'vitest'

import type { KnownTargets, Lock } from './types.js'

import { decide } from './decide.js'
import { applyLocks } from './locks.js'
import { mergeRoles } from './merge.js'

const targets: KnownTargets = {
  collections: { orders: ['read'], pages: ['read', 'publish'], posts: ['read', 'publish'] },
  fields: {},
  globals: { header: ['read', 'publish'] },
}

const granted = mergeRoles([{ collections: { posts: { publish: 'all' } } }])

describe('locks', () => {
  it('deny wins over a role grant', () => {
    const lock: Lock = { action: 'publish', roles: '*', target: 'posts', value: 'deny' }
    const out = applyLocks(granted, ['editor'], [lock], targets)
    expect(decide(out, 'collection', 'posts', 'publish')).toBe('none')
  })

  it('does not mutate its input', () => {
    const lock: Lock = { action: 'publish', roles: '*', target: 'posts', value: 'deny' }
    applyLocks(granted, ['editor'], [lock], targets)
    expect(decide(granted, 'collection', 'posts', 'publish')).toBe('all')
  })

  it('returns fresh collections', () => {
    const out = applyLocks(granted, [], [], targets)
    expect(out.scopes).not.toBe(granted.scopes)
    expect(out.fields).not.toBe(granted.fields)
    expect(out.custom).not.toBe(granted.custom)
  })

  it('deny applies to a global', () => {
    const role = mergeRoles([{ globals: { header: { publish: 'all' } } }])
    const lock: Lock = { action: 'publish', roles: '*', target: 'header', value: 'deny' }
    const out = applyLocks(role, [], [lock], targets)
    expect(decide(out, 'global', 'header', 'publish')).toBe('none')
  })

  it('a lock with no roles applies to nobody', () => {
    const lock: Lock = { action: 'publish', roles: [], target: 'posts', value: 'deny' }
    const out = applyLocks(granted, ['editor'], [lock], targets)
    expect(decide(out, 'collection', 'posts', 'publish')).toBe('all')
  })

  it('allow applies only to the named roles', () => {
    const lock: Lock = { action: 'publish', roles: ['editor'], target: '*', value: 'allow' }
    const other = applyLocks(mergeRoles([]), ['author'], [lock], targets)
    expect(other.scopes.size).toBe(0)
    const out = applyLocks(mergeRoles([]), ['editor'], [lock], targets)
    expect(decide(out, 'collection', 'posts', 'publish')).toBe('all')
    expect(decide(out, 'collection', 'pages', 'publish')).toBe('all')
    expect(decide(out, 'global', 'header', 'publish')).toBe('all')
  })

  it("target '*' never adds actions a target lacks", () => {
    const lock: Lock = { action: 'publish', roles: '*', target: '*', value: 'allow' }
    const out = applyLocks(mergeRoles([]), [], [lock], targets)
    expect(out.scopes.has('collection:orders:publish')).toBe(false)
  })

  it('a named target lacking the action or missing is ignored', () => {
    const locks: Lock[] = [
      { action: 'publish', roles: '*', target: 'orders', value: 'allow' },
      { action: 'publish', roles: '*', target: 'nope', value: 'allow' },
    ]
    expect(applyLocks(mergeRoles([]), [], locks, targets).scopes.size).toBe(0)
  })

  it('own sets the own scope', () => {
    const lock: Lock = { action: 'publish', roles: '*', target: 'posts', value: 'own' }
    const out = applyLocks(granted, [], [lock], targets)
    expect(decide(out, 'collection', 'posts', 'publish')).toBe('own')
  })

  it('a later lock overrides an earlier one for the same key', () => {
    const locks: Lock[] = [
      { action: 'publish', roles: '*', target: 'posts', value: 'deny' },
      { action: 'publish', roles: '*', target: '*', value: 'allow' },
    ]
    const out = applyLocks(mergeRoles([]), [], locks, targets)
    expect(decide(out, 'collection', 'posts', 'publish')).toBe('all')
  })
})

describe('prototype keys in role data', () => {
  const parse = (json: string) => JSON.parse(json) as Parameters<typeof mergeRoles>[0][number]

  it.each(['constructor', '__proto__', 'toString'])(
    'ignores a %s key under collections, globals and fields',
    (name) => {
      const role = parse(
        `{"collections":{"${name}":{"read":"all"}},"globals":{"${name}":{"read":"all"}},"fields":{"${name}":{"title":"hidden"},"posts":{"${name}":"hidden"}}}`,
      )
      const out = applyLocks(mergeRoles([role]), [], [], targets)
      expect(out.scopes.size).toBe(0)
      expect(out.fields.size).toBe(0)
    },
  )
})
