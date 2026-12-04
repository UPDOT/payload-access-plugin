import type { FieldRule, ResolvedPermissions, RolePermissions, Scope } from './types.js'

import { fieldKey, scopeKey } from './types.js'

const rank: Record<Scope, number> = { all: 2, none: 0, own: 1 }

/** Merges role permissions: the most permissive scope wins; a field rule survives only if every role has one. */
export const mergeRoles = (roles: RolePermissions[]): ResolvedPermissions => {
  const resolved: ResolvedPermissions = {
    custom: new Set(),
    fields: new Map(),
    scopes: new Map(),
    superAdmin: false,
  }

  const fieldRules = new Map<string, FieldRule[]>()

  for (const role of roles) {
    for (const [kind, group] of [
      ['collection', role.collections],
      ['global', role.globals],
    ] as const) {
      for (const [slug, actions] of Object.entries(group ?? {})) {
        for (const [action, scope] of Object.entries(actions)) {
          if (!scope || !Object.hasOwn(rank, scope)) {
            continue
          }
          const key = scopeKey(kind, slug, action)
          const current = resolved.scopes.get(key)
          if (!current || rank[scope] > rank[current]) {
            resolved.scopes.set(key, scope)
          }
        }
      }
    }

    for (const [slug, paths] of Object.entries(role.fields ?? {})) {
      for (const [path, rule] of Object.entries(paths)) {
        if (rule !== 'hidden' && rule !== 'readOnly') {
          continue
        }
        const key = fieldKey(slug, path)
        fieldRules.set(key, [...(fieldRules.get(key) ?? []), rule])
      }
    }

    for (const action of role.custom ?? []) {
      resolved.custom.add(action)
    }
  }

  for (const [key, rules] of fieldRules) {
    if (rules.length === roles.length) {
      resolved.fields.set(key, rules.every((rule) => rule === 'hidden') ? 'hidden' : 'readOnly')
    }
  }

  return resolved
}

export const fieldRule = (
  resolved: ResolvedPermissions,
  slug: string,
  path: string,
): FieldRule | undefined => resolved.fields.get(fieldKey(slug, path))
