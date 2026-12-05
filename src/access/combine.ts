import type { AccessResult } from 'payload'

/**
 * AND of the app's access result and the role result. Booleans short-circuit, `true` defers to
 * the other side, and two `Where` results are joined with `and`.
 */
export const combineAccess = (app: AccessResult, role: AccessResult): AccessResult => {
  if (app === false || role === false) {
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
