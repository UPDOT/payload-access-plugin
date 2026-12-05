import type { Lock, RolePermissions, Scope } from '../core/types.js'
import type { SchemaResponse } from '../endpoints/schema.js'

export type Kind = 'collection' | 'global'

export type RoleRow = {
  id: number | string
  locked: boolean
  name: string
  permissions: RolePermissions
  slug: string
  updatedAt: string
}

const group = (permissions: RolePermissions, kind: Kind) =>
  kind === 'collection' ? permissions.collections : permissions.globals

export const cellValue = (
  permissions: RolePermissions,
  kind: Kind,
  slug: string,
  action: string,
): Scope => group(permissions, kind)?.[slug]?.[action] ?? 'none'

/** none, all, own, none. `own` only where the target has an owner field. */
export const nextValue = (value: Scope, canOwn: boolean): Scope => {
  if (value === 'none') {
    return 'all'
  }
  if (value === 'all' && canOwn) {
    return 'own'
  }
  return 'none'
}

/** A copy with one cell set. `none` removes the key, so the stored JSON stays small. */
export const setCell = (
  permissions: RolePermissions,
  kind: Kind,
  slug: string,
  action: string,
  value: Scope,
): RolePermissions => {
  const key = kind === 'collection' ? 'collections' : 'globals'
  const actions = { ...permissions[key]?.[slug] }
  if (value === 'none') {
    delete actions[action]
  } else {
    actions[action] = value
  }
  const targets = { ...permissions[key] }
  if (Object.keys(actions).length === 0) {
    delete targets[slug]
  } else {
    targets[slug] = actions
  }
  const next = { ...permissions, [key]: targets }
  if (Object.keys(targets).length === 0) {
    delete next[key]
  }
  return next
}

const lockScope: Record<Lock['value'], Scope> = { allow: 'all', deny: 'none', own: 'own' }

/** The scope a lock forces for this role and cell: the last matching lock wins. */
export const lockedValue = (
  locks: Lock[],
  roleSlug: string,
  slug: string,
  action: string,
): Scope | undefined => {
  let found: Scope | undefined
  for (const lock of locks) {
    if (
      lock.action === action &&
      (lock.target === '*' || lock.target === slug) &&
      (lock.roles === '*' || lock.roles.includes(roleSlug))
    ) {
      found = lockScope[lock.value]
    }
  }
  return found
}

/** A target, or one action of a still-present target, that role JSON names but the app lacks. */
export type StaleTarget = { action?: string; kind: Kind; slug: string }

/** Targets and actions named in any role's JSON that the app no longer governs. */
export const staleTargets = (roles: RoleRow[], schema: SchemaResponse): StaleTarget[] => {
  const seen = new Map<string, StaleTarget>()
  for (const role of roles) {
    for (const kind of ['collection', 'global'] as const) {
      for (const [slug, actions] of Object.entries(group(role.permissions, kind) ?? {})) {
        const known = schema.targets[slug]
        if (!known || known.kind !== kind) {
          seen.set(`${kind}:${slug}`, { slug, kind })
          continue
        }
        const names = known.actions.map((action) => action.name)
        for (const action of Object.keys(actions ?? {})) {
          if (!names.includes(action)) {
            seen.set(`${kind}:${slug}:${action}`, { slug, action, kind })
          }
        }
      }
    }
  }
  return [...seen.values()]
}

/** What a role stores for a stale target or action, such as "read: all, update: own". */
export const describeStale = (permissions: RolePermissions, target: StaleTarget): string => {
  const actions = group(permissions, target.kind)?.[target.slug] ?? {}
  return Object.entries(actions)
    .filter(([action]) => target.action === undefined || action === target.action)
    .map(([action, scope]) => `${action}: ${scope}`)
    .join(', ')
}

/** True when the role changed on the server after this page loaded it. */
export const hasConflict = (
  loadedUpdatedAt: string,
  currentUpdatedAt: string | undefined,
): boolean => currentUpdatedAt !== undefined && currentUpdatedAt !== loadedUpdatedAt
