import type { KnownTargets, Lock, ResolvedPermissions, Scope, TargetKind } from './types.js'

import { scopeKey } from './types.js'

const lockScope: Record<Lock['value'], Scope> = { allow: 'all', deny: 'none', own: 'own' }

/** Applies locks in array order on top of role data. Locks win; later locks override earlier ones. */
export const applyLocks = (
  resolved: ResolvedPermissions,
  roleSlugs: string[],
  locks: Lock[],
  targets: KnownTargets,
): ResolvedPermissions => {
  const scopes = new Map(resolved.scopes)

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

  return { ...resolved, scopes }
}
