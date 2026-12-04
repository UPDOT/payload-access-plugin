import { describe, expect, it } from 'vitest'

import type { KnownTargets } from './types.js'

import { decide } from './decide.js'
import { applyLocks } from './locks.js'
import { fieldRule, mergeRoles } from './merge.js'

const targets: KnownTargets = {
  collections: { posts: ['read'] },
  fields: { posts: ['title'] },
  globals: {},
}

describe('decide', () => {
  const resolved = mergeRoles([{ collections: { posts: { read: 'own' } } }])

  it('returns the merged scope', () => {
    expect(decide(resolved, 'collection', 'posts', 'read')).toBe('own')
  })

  it('stale stored data is ignored without throwing', () => {
    const stale = mergeRoles([
      {
        collections: { ghosts: { read: 'all' }, posts: { read: 'own', teleport: 'all' } },
        fields: { posts: { oldField: 'hidden', title: 'hidden' } },
      },
    ])
    const out = applyLocks(stale, [], [], targets)
    expect(decide(out, 'collection', 'ghosts', 'read')).toBe('none')
    expect(decide(out, 'collection', 'posts', 'teleport')).toBe('none')
    expect(decide(out, 'collection', 'posts', 'read')).toBe('own')
    expect(fieldRule(out, 'posts', 'oldField')).toBeUndefined()
    expect(fieldRule(out, 'posts', 'title')).toBe('hidden')
  })

  it('superAdmin is all', () => {
    expect(decide({ ...resolved, superAdmin: true }, 'collection', 'ghosts', 'read')).toBe('all')
  })
})
