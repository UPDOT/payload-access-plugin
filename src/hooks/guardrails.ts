import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  PayloadRequest,
} from 'payload'

import { APIError } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { asCollection } from '../slug.js'

type Id = number | string

const refuse = (message: string): never => {
  throw new APIError(message, 403)
}

const idsOf = (value: unknown): Id[] =>
  Array.isArray(value)
    ? value
        .map((item) => (typeof item === 'object' && item !== null ? (item as { id: Id }).id : item))
        .filter((id): id is Id => typeof id === 'string' || typeof id === 'number')
    : []

const sameIds = (a: Id[], b: Id[]): boolean => {
  const left = a.map(String).sort()
  const right = b.map(String).sort()
  return left.length === right.length && left.every((id, i) => id === right[i])
}

const loadRoles = async (req: PayloadRequest, opts: NormalizedOptions, ids: Id[]) => {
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

/** Guardrails on the roles collection. Kept on even when the plugin is disabled. */
export const roleGuardrails = (opts: NormalizedOptions): CollectionConfig['hooks'] => {
  const beforeChange: CollectionBeforeChangeHook = ({ data, operation, originalDoc }) => {
    if (operation !== 'update') {
      return data
    }
    if (originalDoc?.locked) {
      return refuse("This role is locked by the app and can't be changed here.")
    }
    if (typeof data.slug === 'string' && data.slug !== originalDoc?.slug) {
      return refuse("The slug of a role can't be changed.")
    }
    return data
  }

  const beforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
    const role = await req.payload.findByID({
      id,
      collection: asCollection(opts.rolesSlug),
      depth: 0,
      overrideAccess: true,
      req,
    })
    if ((role as { locked?: boolean }).locked) {
      refuse("This role is locked by the app and can't be changed here.")
    }
    let assigned = 0
    for (const slug of opts.usersSlugs) {
      const { totalDocs } = await req.payload.count({
        collection: asCollection(slug),
        overrideAccess: true,
        req,
        where: { roles: { contains: id } },
      })
      assigned += totalDocs
    }
    if (assigned > 0) {
      refuse(`This role is still assigned to ${assigned} users. Remove it from them first.`)
    }
  }

  return { beforeChange: [beforeChange], beforeDelete: [beforeDelete] }
}

/** True when another user, in any users collection, holds a super-admin role. */
const anotherSuperAdmin = async (
  req: PayloadRequest,
  opts: NormalizedOptions,
  self: { id: Id; slug: string },
): Promise<boolean> => {
  for (const slug of opts.usersSlugs) {
    let page = 1
    for (;;) {
      const result = await req.payload.find({
        collection: asCollection(slug),
        depth: 1,
        limit: 100,
        overrideAccess: true,
        page,
        req,
        ...(slug === self.slug ? { where: { id: { not_equals: self.id } } } : {}),
      })
      if (result.docs.some((user) => opts.superAdmin(user))) {
        return true
      }
      if (!result.hasNextPage) {
        break
      }
      page += 1
    }
  }
  return false
}

/** Guardrails on a users collection: default roles and the last super admin. */
export const userGuardrails = (
  opts: NormalizedOptions,
  slug: string,
): { beforeChange: CollectionBeforeChangeHook } => ({
  beforeChange: async ({ data, operation, originalDoc, req }) => {
    if (operation === 'create') {
      if (idsOf(data.roles).length === 0 && opts.defaultRoles.length > 0) {
        const { docs } = await req.payload.find({
          collection: asCollection(opts.rolesSlug),
          depth: 0,
          overrideAccess: true,
          pagination: false,
          req,
          where: { slug: { in: opts.defaultRoles } },
        })
        data.roles = docs.map((doc) => doc.id)
      }
      return data
    }

    if (operation !== 'update' || !originalDoc || data.roles === undefined) {
      return data
    }
    const before = idsOf(originalDoc.roles)
    const after = idsOf(data.roles)
    if (sameIds(before, after)) {
      return data
    }
    const wasSuper = opts.superAdmin({
      ...originalDoc,
      roles: await loadRoles(req, opts, before),
    })
    const stillSuper = opts.superAdmin({ ...originalDoc, roles: await loadRoles(req, opts, after) })
    if (
      wasSuper &&
      !stillSuper &&
      !(await anotherSuperAdmin(req, opts, { id: originalDoc.id, slug }))
    ) {
      refuse('At least one user must keep a super-admin role.')
    }
    return data
  },
})
