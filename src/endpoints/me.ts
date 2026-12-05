import type { Endpoint } from 'payload'

import type { FieldRule, Scope } from '../core/types.js'
import type { NormalizedOptions } from '../options.js'

import { getPermissions } from '../access/resolve.js'
import { decide } from '../core/decide.js'
import { fieldRule } from '../core/merge.js'
import { idsOf, loadRoles } from '../hooks/guardrails.js'

export type MeResponse = {
  collections: Record<string, Record<string, Scope>>
  custom: string[]
  fields: Record<string, Record<string, FieldRule>>
  globals: Record<string, Record<string, Scope>>
  roles: string[]
  superAdmin: boolean
}

/** `GET /access-plugin/me`: the signed-in user's merged permissions, for front ends. */
export const meEndpoint = (opts: NormalizedOptions): Endpoint => ({
  handler: async (req) => {
    if (!req.user) {
      return Response.json({ errors: [{ message: 'You must be signed in.' }] }, { status: 401 })
    }
    const resolved = await getPermissions(req, opts)
    const roleDocs = (await loadRoles(
      req,
      opts,
      idsOf((req.user as { roles?: unknown }).roles),
    )) as { slug?: string }[]

    const scopes = (kind: 'collection' | 'global', targets: Record<string, string[]>) =>
      Object.fromEntries(
        Object.entries(targets).map(([slug, actions]) => [
          slug,
          Object.fromEntries(
            actions.map((action) => [action, decide(resolved, kind, slug, action)]),
          ),
        ]),
      )

    const fields: MeResponse['fields'] = {}
    if (!resolved.superAdmin) {
      for (const [slug, paths] of Object.entries(opts.targets.fields)) {
        for (const path of paths) {
          const rule = fieldRule(resolved, slug, path)
          if (rule) {
            ;(fields[slug] ??= {})[path] = rule
          }
        }
      }
    }

    const body: MeResponse = {
      collections: scopes('collection', opts.targets.collections),
      custom: [...resolved.custom],
      fields,
      globals: scopes('global', opts.targets.globals),
      roles: roleDocs.map((doc) => doc.slug).filter((slug): slug is string => Boolean(slug)),
      superAdmin: resolved.superAdmin,
    }
    return Response.json(body)
  },
  method: 'get',
  path: '/access-plugin/me',
})
