import type {
  FieldRule,
  KnownTargets,
  Lock,
  ResolvedPermissions,
  Scope,
  TargetKind,
} from './types.js'

import { scopeKey } from './types.js'

const lockScope: Record<Lock['value'], Scope> = { allow: 'all', deny: 'none', own: 'own' }

/**
 * Applies locks in array order on top of role data. Locks win; later locks override earlier ones.
 * Also prunes stale role data (unknown targets, actions, fields), so callers always run
 * mergeRoles then applyLocks before decide.
 */
export const applyLocks = (
  resolved: ResolvedPermissions,
  roleSlugs: string[],
  locks: Lock[],
  targets: KnownTargets,
): ResolvedPermissions => {
  const scopes = new Map<string, Scope>()
  for (const [key, scope] of resolved.scopes) {
    const [kind, slug, ...rest] = key.split(':')
    const group = kind === 'collection' ? targets.collections : targets.globals
    if (Object.hasOwn(group, slug) && group[slug].includes(rest.join(':'))) {
      scopes.set(key, scope)
    }
  }
  const fields = new Map<string, FieldRule>()
  for (const [key, rule] of resolved.fields) {
    const [slug, ...rest] = key.split(':')
    if (Object.hasOwn(targets.fields, slug) && targets.fields[slug].includes(rest.join(':'))) {
      fields.set(key, rule)
    }
  }

  for (const lock of locks) {
    if (lock.roles !== '*' && !lock.roles.some((slug) => roleSlugs.includes(slug))) {
      continue
    }
    const scope = lockScope[lock.value]
    for (const [kind, group] of [
      ['collection', targets.collections],
      ['global', targets.globals],
    ] as [TargetKind, Record<string, string[]>][]) {
      for (const [slug, actions] of Object.entries(group)) {
        if ((lock.target === '*' || lock.target === slug) && actions.includes(lock.action)) {
          scopes.set(scopeKey(kind, slug, lock.action), scope)
        }
      }
    }
  }

  return { ...resolved, custom: new Set(resolved.custom), fields, scopes }
}
