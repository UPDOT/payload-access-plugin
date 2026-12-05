import type { AccessResult } from 'payload'

/**
 * AND of the app's access result and the role result. Booleans short-circuit, `true` defers to
 * the other side, and two `Where` results are joined with `and`.
 */
export const combineAccess = (app: AccessResult, role: AccessResult): AccessResult => {
  // Any falsy result (false, null, undefined) is a refusal.
  if (!app || !role) {
    return false
  }
  if (app === true) {
    return role
  }
  if (role === true) {
    return app
  }
  return { and: [app, role] }
}
