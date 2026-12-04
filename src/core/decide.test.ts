import { describe, expect, it } from 'vitest'

import { decide } from './decide.js'
import { mergeRoles } from './merge.js'

describe('decide', () => {
  const resolved = mergeRoles([{ collections: { posts: { read: 'own' } } }])

  it('returns the merged scope', () => {
    expect(decide(resolved, 'collection', 'posts', 'read')).toBe('own')
  })

  it('unknown target or action is none', () => {
    expect(decide(resolved, 'collection', 'ghosts', 'read')).toBe('none')
    expect(decide(resolved, 'collection', 'posts', 'teleport')).toBe('none')
  })

  it('superAdmin is all', () => {
    expect(decide({ ...resolved, superAdmin: true }, 'collection', 'ghosts', 'read')).toBe('all')
  })
})
