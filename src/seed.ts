import type { Payload } from 'payload'

import type { NormalizedOptions } from './options.js'

import { asCollection } from './slug.js'

/** Creates the seed roles that are missing, by slug. Existing roles are never updated. */
export const seedRoles = async (payload: Payload, opts: NormalizedOptions): Promise<void> => {
  const collection = asCollection(opts.rolesSlug)
  for (const role of opts.seed) {
    const existing = await payload.find({
      collection,
      depth: 0,
      limit: 1,
      overrideAccess: true,
      where: { slug: { equals: role.slug } },
    })
    if (existing.docs.length > 0) {
      continue
    }
    await payload.create({
      collection,
      data: {
        name: role.name,
        slug: role.slug,
        ...(role.description ? { description: role.description } : {}),
        locked: role.locked ?? false,
        permissions: role.permissions,
      },
      overrideAccess: true,
    })
  }
}
