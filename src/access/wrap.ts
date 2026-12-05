import type {
  Access,
  AccessArgs,
  AccessResult,
  CollectionConfig,
  GlobalConfig,
  PayloadRequest,
  Where,
} from 'payload'

import type { Scope, TargetKind } from '../core/types.js'
import type { NormalizedOptions } from '../options.js'

import { decide } from '../core/decide.js'
import { idsOf } from '../hooks/guardrails.js'
import { asCollection } from '../slug.js'
import { combineAccess } from './combine.js'
import { getPermissions } from './resolve.js'

type Args = {
  data?: Record<string, unknown>
  id?: number | string
  req: PayloadRequest
} & AccessArgs

const signedIn: Access = ({ req }) => Boolean(req.user)

const scopeToAccess = (
  scope: Scope,
  req: PayloadRequest,
  ownerField: string | undefined,
  action: string,
): AccessResult => {
  if (scope === 'all') {
    return true
  }
  if (scope === 'none' || !ownerField || !req.user) {
    return false
  }
  if (action === 'create') {
    return true
  }
  return { [ownerField]: { equals: req.user.id } } as Where
}

const isPublishing = (args: Args) => args.data?._status === 'published'

/** Whether the publish scope lets this user publish the document the request targets. */
const mayPublish = async (
  scope: Scope,
  args: Args,
  slug: string,
  kind: TargetKind,
  opts: NormalizedOptions,
): Promise<boolean> => {
  if (scope === 'all') {
    return true
  }
  const ownerField = kind === 'collection' ? opts.ownership[slug] : undefined
  if (scope === 'none' || !ownerField || !args.req.user) {
    return false
  }
  if (args.id === undefined) {
    // Create sets the owner; a where-based update is already limited to owned documents.
    return true
  }
  const stored = (await args.req.payload.findByID({
    id: args.id,
    collection: asCollection(slug),
    depth: 0,
    overrideAccess: true,
    req: args.req,
  })) as unknown as Record<string, unknown>
  return idsOf([stored[ownerField]]).map(String).includes(String(args.req.user.id))
}

const wrapAction =
  (
    kind: TargetKind,
    slug: string,
    action: string,
    app: Access | undefined,
    opts: NormalizedOptions,
    publish: boolean,
  ): Access =>
  async (raw) => {
    const args = raw as Args
    const appResult = await (app ?? signedIn)(raw)
    if (appResult === false) {
      return false
    }
    const resolved = await getPermissions(args.req, opts)
    const ownerField = kind === 'collection' ? opts.ownership[slug] : undefined
    let result = combineAccess(
      appResult,
      scopeToAccess(decide(resolved, kind, slug, action), args.req, ownerField, action),
    )
    if (result !== false && publish && isPublishing(args)) {
      const allowed = await mayPublish(
        decide(resolved, kind, slug, 'publish'),
        args,
        slug,
        kind,
        opts,
      )
      result = combineAccess(result, allowed)
    }
    return result
  }

const collectionActions = ['read', 'create', 'update', 'delete', 'readVersions'] as const
const globalActions = ['read', 'update', 'readVersions'] as const

/** `final = appAccess AND roleAccess` on each action of a governed collection. */
export const wrapCollectionAccess = (
  collection: CollectionConfig,
  opts: NormalizedOptions,
): CollectionConfig => {
  const access = { ...collection.access } as Record<string, Access | undefined>
  for (const action of collectionActions) {
    access[action] = wrapAction(
      'collection',
      collection.slug,
      action,
      access[action],
      opts,
      action === 'create' || action === 'update',
    )
  }
  return { ...collection, access: access as CollectionConfig['access'] }
}

/** `final = appAccess AND roleAccess` on each action of a governed global. */
export const wrapGlobalAccess = (global: GlobalConfig, opts: NormalizedOptions): GlobalConfig => {
  const access = { ...global.access } as Record<string, Access | undefined>
  for (const action of globalActions) {
    access[action] = wrapAction(
      'global',
      global.slug,
      action,
      access[action],
      opts,
      action === 'update',
    )
  }
  return { ...global, access: access as GlobalConfig['access'] }
}
