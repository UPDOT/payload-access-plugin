import { describe, expect, it } from 'vitest'

import type { RolePermissions } from './types.js'

import { decide } from './decide.js'
import { fieldRule, mergeRoles } from './merge.js'

const posts = (action: string, scope: 'all' | 'none' | 'own'): RolePermissions => ({
  collections: { posts: { [action]: scope } },
})

describe('merge', () => {
  it('most permissive scope wins', () => {
    const own = mergeRoles([posts('update', 'own'), posts('update', 'all')])
    expect(decide(own, 'collection', 'posts', 'update')).toBe('all')
    const mixed = mergeRoles([posts('update', 'none'), posts('update', 'own')])
    expect(decide(mixed, 'collection', 'posts', 'update')).toBe('own')
  })

  it('merges globals under their own kind', () => {
    const resolved = mergeRoles([{ globals: { header: { update: 'all' } } }])
    expect(decide(resolved, 'global', 'header', 'update')).toBe('all')
    expect(decide(resolved, 'collection', 'header', 'update')).toBe('none')
  })

  it('a field is hidden only if every role hides it', () => {
    const hide: RolePermissions = { fields: { posts: { secretNote: 'hidden' } } }
    expect(fieldRule(mergeRoles([hide, {}]), 'posts', 'secretNote')).toBeUndefined()
    expect(fieldRule(mergeRoles([hide, hide]), 'posts', 'secretNote')).toBe('hidden')
    const readOnly: RolePermissions = { fields: { posts: { secretNote: 'readOnly' } } }
    expect(fieldRule(mergeRoles([hide, readOnly]), 'posts', 'secretNote')).toBe('readOnly')
    expect(fieldRule(mergeRoles([readOnly, readOnly]), 'posts', 'secretNote')).toBe('readOnly')
  })

  it('custom actions are a union', () => {
    const resolved = mergeRoles([{ custom: ['export'] }, { custom: ['import', 'export'] }])
    expect([...resolved.custom].sort()).toEqual(['export', 'import'])
  })

  it('never sets superAdmin', () => {
    expect(mergeRoles([posts('read', 'all')]).superAdmin).toBe(false)
    expect(mergeRoles([]).superAdmin).toBe(false)
  })

  it('a readOnly rule in one role and none in another is undefined', () => {
    const ro: RolePermissions = { fields: { posts: { title: 'readOnly' } } }
    expect(fieldRule(mergeRoles([ro, {}]), 'posts', 'title')).toBeUndefined()
  })

  it('an explicit none merged with an absent action is none', () => {
    const resolved = mergeRoles([posts('read', 'none'), {}])
    expect(resolved.scopes.get('collection:posts:read')).toBe('none')
  })

  it('skips invalid stored scopes and field rules', () => {
    const bad = {
      collections: { posts: { read: 'bogus' } },
      fields: { posts: { title: 'weird' } },
    } as unknown as RolePermissions
    const resolved = mergeRoles([bad, posts('read', 'own')])
    expect(resolved.scopes.get('collection:posts:read')).toBe('own')
    expect(fieldRule(mergeRoles([bad]), 'posts', 'title')).toBeUndefined()
  })
})
