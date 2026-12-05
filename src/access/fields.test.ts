import type { Field } from 'payload'

import { describe, expect, it } from 'vitest'

import type { NormalizedOptions } from '../options.js'

import { wrapFields } from './fields.js'

const opts = {
  ownership: { posts: 'createdBy' },
  targets: {
    collections: {},
    fields: { posts: ['createdBy', 'title'], users: ['roles', 'name'] },
    globals: {},
  },
  usersSlugs: ['users'],
} as unknown as NormalizedOptions

const access = (fields: Field[], name: string) =>
  (fields.find((f) => 'name' in f && f.name === name) as { access?: unknown }).access

describe('wrapFields', () => {
  it('never wraps the owner field', () => {
    const fields: Field[] = [
      { name: 'createdBy', type: 'number' },
      { name: 'title', type: 'text' },
    ]
    const out = wrapFields(fields, 'posts', opts)
    expect(access(out, 'createdBy')).toBeUndefined()
    expect(access(out, 'title')).toBeDefined()
  })

  it('never wraps the roles field of a users collection', () => {
    const fields: Field[] = [
      { name: 'roles', type: 'text' },
      { name: 'name', type: 'text' },
    ]
    const out = wrapFields(fields, 'users', opts)
    expect(access(out, 'roles')).toBeUndefined()
    expect(access(out, 'name')).toBeDefined()
  })

  it('wraps a field named roles outside the users collections', () => {
    const out = wrapFields([{ name: 'roles', type: 'text' }], 'users', {
      ...opts,
      usersSlugs: [],
    } as NormalizedOptions)
    expect(access(out, 'roles')).toBeDefined()
  })
})
