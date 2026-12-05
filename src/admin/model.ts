import type { FieldRule, Lock, RolePermissions, Scope } from '../core/types.js'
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
): boolean =>
  loadedUpdatedAt !== '' && currentUpdatedAt !== undefined && currentUpdatedAt !== loadedUpdatedAt

/** Lowercase kebab-case: "Support Agent" becomes "support-agent". */
export const slugify = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** `read: all` on every governed collection and global that has a read action. */
export const readOnlyPermissions = (schema: SchemaResponse): RolePermissions => {
  let permissions: RolePermissions = {}
  for (const [slug, target] of Object.entries(schema.targets)) {
    if (target.actions.some((action) => action.name === 'read')) {
      permissions = setCell(permissions, target.kind, slug, 'read', 'all')
    }
  }
  return permissions
}

/** Sets `read: all` on every collection (the rows the permissions grid shows). */
export const allowAllView = (
  permissions: RolePermissions,
  schema: SchemaResponse,
): RolePermissions => {
  let next = permissions
  for (const [slug, target] of Object.entries(schema.targets)) {
    if (target.kind === 'collection' && target.actions.some((a) => a.name === 'read')) {
      next = setCell(next, 'collection', slug, 'read', 'all')
    }
  }
  return next
}

/** Sets every action of one target to none. */
export const clearRow = (
  permissions: RolePermissions,
  kind: Kind,
  slug: string,
): RolePermissions => {
  let next = permissions
  for (const action of Object.keys(group(permissions, kind)?.[slug] ?? {})) {
    next = setCell(next, kind, slug, action, 'none')
  }
  return next
}

export type FieldRuleValue = 'inherit' | FieldRule

export const fieldRuleValue = (
  permissions: RolePermissions,
  slug: string,
  path: string,
): FieldRuleValue => permissions.fields?.[slug]?.[path] ?? 'inherit'

/** inherit, hidden, readOnly, inherit. */
export const nextFieldRule = (value: FieldRuleValue): FieldRuleValue =>
  value === 'inherit' ? 'hidden' : value === 'hidden' ? 'readOnly' : 'inherit'

/** A copy with one field rule set. `inherit` removes the key. */
export const setFieldRule = (
  permissions: RolePermissions,
  slug: string,
  path: string,
  value: FieldRuleValue,
): RolePermissions => {
  const rules = { ...permissions.fields?.[slug] }
  if (value === 'inherit') {
    delete rules[path]
  } else {
    rules[path] = value
  }
  const fields = { ...permissions.fields }
  if (Object.keys(rules).length === 0) {
    delete fields[slug]
  } else {
    fields[slug] = rules
  }
  const next: RolePermissions = { ...permissions, fields }
  if (Object.keys(fields).length === 0) {
    delete next.fields
  }
  return next
}

/** The locks that bind a role with this slug: those for every role or naming it. */
export const applicableLocks = (locks: Lock[], roleSlug: string): Lock[] =>
  locks.filter((lock) => lock.roles === '*' || lock.roles.includes(roleSlug))

export type Grant = { action: string; kind: Kind; slug: string; value: Scope }

/** Every non-none cell a role holds on a target the app governs. */
export const grantsOf = (permissions: RolePermissions, schema: SchemaResponse): Grant[] => {
  const grants: Grant[] = []
  for (const [slug, target] of Object.entries(schema.targets)) {
    for (const { name } of target.actions) {
      const value = cellValue(permissions, target.kind, slug, name)
      if (value !== 'none') {
        grants.push({ slug, action: name, kind: target.kind, value })
      }
    }
  }
  return grants
}

/** True when `own` is a possible value for this target. */
export const canOwn = (schema: SchemaResponse, kind: Kind, slug: string): boolean =>
  kind === 'collection' && schema.ownership.includes(slug)

/** One click on a cell: the permissions with that cell moved to its next value. */
export const cycleCell = (
  permissions: RolePermissions,
  schema: SchemaResponse,
  kind: Kind,
  slug: string,
  action: string,
): RolePermissions =>
  setCell(
    permissions,
    kind,
    slug,
    action,
    nextValue(cellValue(permissions, kind, slug, action), canOwn(schema, kind, slug)),
  )
