import type { PayloadRequest } from 'payload'

import { decide } from '../core/decide.js'
import { getPermissions, optionsOf } from './resolve.js'

/** True when the user may do the action on the target (scope `all` or `own`). */
export const can = async (
  req: PayloadRequest,
  target: string,
  action: string,
): Promise<boolean> => {
  const opts = optionsOf(req)
  const resolved = await getPermissions(req, opts)
  const kind = Object.hasOwn(opts.targets.collections, target) ? 'collection' : 'global'
  return decide(resolved, kind, target, action) !== 'none'
}
