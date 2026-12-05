import type { Endpoint } from 'payload'

import type { Lock } from '../core/types.js'
import type { NormalizedOptions, TargetLabels } from '../options.js'
import type { CustomAction } from '../types.js'

import { canManageRoles } from '../access/manage.js'

export type SchemaResponse = {
  customActions: CustomAction[]
  locks: Lock[]
  ownership: string[]
  rolesSlug: string
  targets: TargetLabels
}

export const buildSchema = (opts: NormalizedOptions): SchemaResponse => ({
  customActions: opts.customActions,
  locks: opts.locks,
  ownership: Object.keys(opts.ownership),
  rolesSlug: opts.rolesSlug,
  targets: opts.labels,
})

/** `GET /access-plugin/schema`: what the matrix screen shows. Only for `manageRoles`. */
export const schemaEndpoint = (opts: NormalizedOptions): Endpoint => ({
  handler: async (req) => {
    if (!req.user) {
      return Response.json({ errors: [{ message: 'You must be signed in.' }] }, { status: 401 })
    }
    if (!(await canManageRoles(req, opts))) {
      return Response.json(
        { errors: [{ message: 'You are not allowed to manage roles.' }] },
        { status: 403 },
      )
    }
    return Response.json(buildSchema(opts))
  },
  method: 'get',
  path: '/access-plugin/schema',
})
