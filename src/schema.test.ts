import { describe, expect, it } from 'vitest'

import type { KnownTargets } from './core/types.js'

import { validatePermissions } from './schema.js'

const targets: KnownTargets = { collections: { posts: ['read'] }, fields: {}, globals: {} }

describe('validatePermissions', () => {
  it('accepts an empty object and empty values', () => {
    expect(validatePermissions({}, targets)).toBe(true)
    expect(validatePermissions(undefined, targets)).toBe(true)
    expect(validatePermissions(null, targets)).toBe(true)
  })

  it('accepts unknown targets, actions and fields', () => {
    expect(
      validatePermissions(
        {
          collections: { gone: { read: 'all' } },
          custom: ['export'],
          fields: { gone: { x: 'hidden' } },
          globals: { old: { update: 'none' } },
        },
        targets,
      ),
    ).toBe(true)
  })

  it('rejects an unknown scope value with the path', () => {
    expect(validatePermissions({ collections: { posts: { update: 'some' } } }, targets)).toBe(
      'Unknown scope "some" at collections.posts.update. Use none, all or own.',
    )
    expect(validatePermissions({ globals: { site: { read: 1 } } }, targets)).toContain(
      'globals.site.read',
    )
  })

  it('rejects an unknown field rule', () => {
    expect(validatePermissions({ fields: { posts: { title: 'gone' } } }, targets)).toBe(
      'Unknown field rule "gone" at fields.posts.title. Use hidden or readOnly.',
    )
  })

  it('rejects malformed shapes', () => {
    expect(validatePermissions('x', targets)).toBe('Permissions must be an object.')
    expect(validatePermissions([], targets)).toBe('Permissions must be an object.')
    expect(validatePermissions({ collections: [] }, targets)).toBe('collections must be an object.')
    expect(validatePermissions({ collections: { posts: 'all' } }, targets)).toBe(
      'collections.posts must be an object.',
    )
    expect(validatePermissions({ custom: 'export' }, targets)).toBe(
      'custom must be an array of strings.',
    )
    expect(validatePermissions({ custom: [1] }, targets)).toBe(
      'custom must be an array of strings.',
    )
  })
})
