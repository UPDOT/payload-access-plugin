import type { RelationshipField } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { asCollection } from '../slug.js'

/**
 * The owner field behind the `own` scope: a read-only relationship to the first users
 * collection, set from the signed-in user on create and kept as stored on update.
 */
export const ownerField = (name: string, opts: NormalizedOptions): RelationshipField => {
  const usersSlug = opts.usersSlugs[0]
  return {
    name,
    type: 'relationship',
    admin: { position: 'sidebar', readOnly: true },
    hooks: {
      beforeChange: [
        ({ operation, originalDoc, req, value }) => {
          if (operation === 'create') {
            if (!req.user) {
              return value
            }
            return req.user.collection === usersSlug ? req.user.id : undefined
          }
          const stored = originalDoc?.[name] as unknown
          return typeof stored === 'object' && stored !== null
            ? (stored as { id: unknown }).id
            : stored
        },
      ],
    },
    relationTo: asCollection(usersSlug),
  }
}
