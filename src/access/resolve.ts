import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, PayloadRequest } from 'payload'

import type { ResolvedPermissions, RolePermissions } from '../core/types.js'
import type { NormalizedOptions } from '../options.js'

import { applyLocks } from '../core/locks.js'
import { mergeRoles } from '../core/merge.js'
import { idsOf, loadRoles } from './load.js'

type Id = number | string
type RoleDoc = { id: Id; permissions?: unknown; slug?: string }

// Bumped on every clear, so a load that started before a clear can't write its stale result.
let generation = 0

const cache = new Map<string, { doc: RoleDoc; expires: number }>()

const cacheKey = (opts: NormalizedOptions, id: Id) => `${opts.rolesSlug}:${String(id)}`

/** Drops every cached role. Called when a role changes or is deleted. */
export const clearRoleCache = (): void => {
  generation += 1
  cache.clear()
}

/** Hooks appended to the roles collection so a role change applies on the next request. */
export const roleCacheHooks = (): {
  afterChange: CollectionAfterChangeHook
  afterDelete: CollectionAfterDeleteHook
} => ({
  afterChange: ({ doc }) => {
    clearRoleCache()
    return doc
  },
  afterDelete: ({ doc }) => {
    clearRoleCache()
    return doc
  },
})

const roleDocs = async (req: PayloadRequest, opts: NormalizedOptions, ids: Id[]) => {
  const now = Date.now()
  const startedAt = generation
  const found = new Map<string, RoleDoc>()
  const missing: Id[] = []
  for (const id of ids) {
    const hit = cache.get(cacheKey(opts, id))
    if (hit && hit.expires > now) {
      found.set(String(id), hit.doc)
    } else {
      missing.push(id)
    }
  }
  if (missing.length > 0) {
    for (const doc of (await loadRoles(req, opts, missing)) as RoleDoc[]) {
      found.set(String(doc.id), doc)
      if (startedAt === generation) {
        cache.set(cacheKey(opts, doc.id), { doc, expires: now + opts.cacheTtlMs })
      }
    }
  }
  return ids.map((id) => found.get(String(id))).filter((doc): doc is RoleDoc => Boolean(doc))
}

const isPermissions = (value: unknown): value is RolePermissions =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nothing = (): ResolvedPermissions => ({
  custom: new Set(),
  fields: new Map(),
  scopes: new Map(),
  superAdmin: false,
})

const compute = async (
  req: PayloadRequest,
  opts: NormalizedOptions,
): Promise<ResolvedPermissions> => {
  const user = req.user as ({ roles?: unknown } & Record<string, unknown>) | null
  if (!user) {
    return nothing()
  }
  const docs = await roleDocs(req, opts, idsOf(user.roles))
  const merged = mergeRoles(
    docs.map((doc) => (isPermissions(doc.permissions) ? doc.permissions : {})),
  )
  const resolved = applyLocks(
    merged,
    docs.map((doc) => doc.slug).filter((slug): slug is string => typeof slug === 'string'),
    opts.locks,
    opts.targets,
  )
  resolved.superAdmin = opts.superAdmin({ ...user, roles: docs })
  return resolved
}

/** The plugin options stored on the config by the plugin. */
export const optionsOf = (req: PayloadRequest): NormalizedOptions => {
  const stored = (req.payload.config.custom as { accessPlugin?: NormalizedOptions } | undefined)
    ?.accessPlugin
  if (!stored) {
    throw new Error('payload-access-plugin: the plugin is not installed in this config.')
  }
  return stored
}

type Memo = { permissions: Promise<ResolvedPermissions>; userId: unknown }

/**
 * The signed-in user's merged permissions, from role documents only (never the JWT). Memoized
 * on `req.context.accessPlugin`; role documents also sit in a short process cache.
 */
export const getPermissions = (
  req: PayloadRequest,
  opts: NormalizedOptions = optionsOf(req),
): Promise<ResolvedPermissions> => {
  const context = (req.context ??= {}) as { accessPlugin?: Memo }
  const userId = req.user?.id
  if (context.accessPlugin && context.accessPlugin.userId === userId) {
    return context.accessPlugin.permissions
  }
  const permissions = compute(req, opts)
  context.accessPlugin = { permissions, userId }
  return permissions
}

/**
 * The signed-in user with `roles` populated from role documents, whatever the auth depth.
 * Null when signed out.
 */
export const populatedUser = async (
  req: PayloadRequest,
  opts: NormalizedOptions = optionsOf(req),
): Promise<null | Record<string, unknown>> => {
  const user = req.user as ({ roles?: unknown } & Record<string, unknown>) | null
  if (!user) {
    return null
  }
  return { ...user, roles: await roleDocs(req, opts, idsOf(user.roles)) }
}
