import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionBeforeOperationHook,
  CollectionConfig,
  FieldHook,
  PayloadRequest,
  Where,
} from 'payload'

import { APIError } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { asCollection } from '../slug.js'

type Id = number | string

const refuse = (message: string): never => {
  throw new APIError(message, 403)
}

export const idsOf = (value: unknown): Id[] =>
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

/** Guardrails on the roles collection. Kept on even when the plugin is disabled. */
export const roleGuardrails = (opts: NormalizedOptions): CollectionConfig['hooks'] => {
  const beforeChange: CollectionBeforeChangeHook = ({ data, operation, originalDoc }) => {
    if (operation !== 'update') {
      return data
    }
    if (originalDoc?.locked) {
      return refuse("This role is locked by the app and can't be changed here.")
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
  exclude: { ids: Id[]; slug: string },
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
        ...(slug === exclude.slug && exclude.ids.length > 0
          ? { where: { id: { not_in: exclude.ids } } }
          : {}),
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

/**
 * Role-field slug guard: the slug is fixed once created. Runs before field access, which then
 * makes the field read-only in the admin UI.
 */
export const slugGuard: FieldHook = ({ operation, originalDoc, value }) => {
  if (operation === 'update' && typeof value === 'string' && value !== originalDoc?.slug) {
    refuse("The slug of a role can't be changed.")
  }
  return value
}

/** True when no user exists yet in any users collection (the create-first-user case). */
export const noUsersYet = async (req: PayloadRequest, opts: NormalizedOptions) => {
  for (const slug of opts.usersSlugs) {
    // find, not count: MongoDB can't run an unfiltered count inside a transaction.
    const { docs } = await req.payload.find({
      collection: asCollection(slug),
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
    })
    if (docs.length > 0) {
      return false
    }
  }
  return true
}

const NO_SUPER_ADMIN = 'At least one user must keep a super-admin role.'

const holdsSuperAdmin = async (
  req: PayloadRequest,
  opts: NormalizedOptions,
  doc: object,
  roles: unknown,
) => opts.superAdmin({ ...doc, roles: await loadRoles(req, opts, idsOf(roles)) })

/** Guardrails on a users collection: default roles and the last super admin. */
export const userGuardrails = (
  opts: NormalizedOptions,
  slug: string,
): {
  beforeChange: CollectionBeforeChangeHook
  beforeDelete: CollectionBeforeDeleteHook
  beforeOperation: CollectionBeforeOperationHook
} => ({
  // Truly concurrent single-user demotions are a known limitation: each check sees the other
  // still holding the role. Bulk operations are handled in beforeOperation.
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
    if (sameIds(idsOf(originalDoc.roles), idsOf(data.roles))) {
      return data
    }
    if (
      (await holdsSuperAdmin(req, opts, originalDoc, originalDoc.roles)) &&
      !(await holdsSuperAdmin(req, opts, originalDoc, data.roles)) &&
      !(await anotherSuperAdmin(req, opts, { slug, ids: [originalDoc.id] }))
    ) {
      refuse(NO_SUPER_ADMIN)
    }
    return data
  },

  beforeDelete: async ({ id, req }) => {
    const doc = await req.payload.findByID({
      id,
      collection: asCollection(slug),
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (
      (await holdsSuperAdmin(req, opts, doc, (doc as { roles?: unknown }).roles)) &&
      !(await anotherSuperAdmin(req, opts, { slug, ids: [id] }))
    ) {
      refuse(NO_SUPER_ADMIN)
    }
  },

  // Bulk (where-based) update and delete run per document in parallel transactions, so the
  // per-document checks cannot see each other. Check the whole affected set up front.
  beforeOperation: async ({ args, operation, req }) => {
    const bulk = args as {
      data?: { roles?: unknown }
      id?: Id
      overrideAccess?: boolean
      where?: Where
    }
    if (bulk.id !== undefined || !bulk.where) {
      return args
    }
    let newRoles: unknown
    if (operation === 'update') {
      newRoles = bulk.data?.roles
      // Without access to the field, Payload drops the change.
      if (newRoles === undefined || (!bulk.overrideAccess && !opts.manageRoles(req.user))) {
        return args
      }
    } else if (operation !== 'delete') {
      return args
    }
    const { docs } = await req.payload.find({
      collection: asCollection(slug),
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: bulk.where,
    })
    let lost = false
    for (const doc of docs) {
      if (await holdsSuperAdmin(req, opts, doc, (doc as { roles?: unknown }).roles)) {
        lost = true
        break
      }
    }
    if (!lost) {
      return args
    }
    if (operation === 'update') {
      const changed = await Promise.all(
        docs.map((doc) => holdsSuperAdmin(req, opts, doc, newRoles)),
      )
      if (changed.some(Boolean)) {
        return args
      }
    }
    if (!(await anotherSuperAdmin(req, opts, { slug, ids: docs.map((doc) => doc.id) }))) {
      refuse(NO_SUPER_ADMIN)
    }
    return args
  },
})
