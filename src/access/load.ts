import type { PayloadRequest } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { asCollection } from '../slug.js'

type Id = number | string

export const idsOf = (value: unknown): Id[] =>
  Array.isArray(value)
    ? value
        .map((item) => (typeof item === 'object' && item !== null ? (item as { id: Id }).id : item))
        .filter((id): id is Id => typeof id === 'string' || typeof id === 'number')
    : []

export const loadRoles = async (req: PayloadRequest, opts: NormalizedOptions, ids: Id[]) => {
  if (ids.length === 0) {
    return []
  }
  const { docs } = await req.payload.find({
    collection: asCollection(opts.rolesSlug),
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: { id: { in: ids } },
  })
  return docs
}
