import type { Endpoint } from 'payload'

import type { Lock } from '../core/types.js'
import type { NormalizedOptions, TargetLabels } from '../options.js'
import type { CustomAction } from '../types.js'

export type SchemaResponse = {
  customActions: CustomAction[]
  locks: Lock[]
  ownership: string[]
  rolesSlug: string
  targets: TargetLabels
}

/** `GET /access-plugin/schema`: what the matrix screen shows. Only for `manageRoles`. */
export const schemaEndpoint = (opts: NormalizedOptions): Endpoint => ({
  handler: (req) => {
    if (!req.user) {
      return Response.json({ errors: [{ message: 'You must be signed in.' }] }, { status: 401 })
    }
    if (!opts.manageRoles(req.user)) {
      return Response.json(
        { errors: [{ message: 'You are not allowed to manage roles.' }] },
        { status: 403 },
      )
    }
    const body: SchemaResponse = {
      customActions: opts.customActions,
      locks: opts.locks,
      ownership: Object.keys(opts.ownership),
      rolesSlug: opts.rolesSlug,
      targets: opts.labels,
    }
    return Response.json(body)
  },
  method: 'get',
  path: '/access-plugin/schema',
})
