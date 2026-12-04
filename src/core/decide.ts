import type { ResolvedPermissions, Scope, TargetKind } from './types.js'

import { scopeKey } from './types.js'

/** The scope for an action on a target. Unknown targets or actions are 'none'. */
export const decide = (
  resolved: ResolvedPermissions,
  kind: TargetKind,
  slug: string,
  action: string,
): Scope => {
  if (resolved.superAdmin) {
    return 'all'
  }
  return resolved.scopes.get(scopeKey(kind, slug, action)) ?? 'none'
}
