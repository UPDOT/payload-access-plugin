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
import { asCollection } from '../slug.js'
import { combineAccess } from './combine.js'
import { wrapFields } from './fields.js'
import { idsOf } from './load.js'
import { getPermissions } from './resolve.js'

type Args = {
  data?: Record<string, unknown>
  id?: number | string
  req: PayloadRequest
} & AccessArgs

const ownerFieldOf = (kind: TargetKind, slug: string, opts: NormalizedOptions) =>
  kind === 'collection' && Object.hasOwn(opts.ownership, slug) ? opts.ownership[slug] : undefined

const signedIn: Access = ({ req }) => Boolean(req.user)

/** The where for documents the user owns, or false when `own` can't apply to this user. */
const ownerWhere = (
  req: PayloadRequest,
  ownerField: string | undefined,
  opts: NormalizedOptions,
  prefix = '',
): AccessResult => {
  // The owner field relates to the first users collection, so only its users can own documents.
  if (!ownerField || !req.user || req.user.collection !== opts.usersSlugs[0]) {
    return false
  }
  return { [`${prefix}${ownerField}`]: { equals: req.user.id } } as Where
}

const scopeToAccess = (
  scope: Scope,
  req: PayloadRequest,
  ownerField: string | undefined,
  action: string,
  opts: NormalizedOptions,
  kind: TargetKind,
): AccessResult => {
  if (scope === 'all') {
    return true
  }
  if (scope === 'none') {
    return false
  }
  if (action === 'create') {
    return ownerWhere(req, ownerField, opts) === false ? false : true
  }
  // Versions keep the document under `version`, and Payload applies this where unprefixed.
  return ownerWhere(
    req,
    ownerField,
    opts,
    kind === 'collection' && action === 'readVersions' ? 'version.' : '',
  )
}

/** Publishing, as sent: the plain string, or a per-locale object with a published entry. */
const isPublishing = (args: Args) => {
  const status = args.data?._status as unknown
  if (typeof status === 'object' && status !== null) {
    return Object.values(status).includes('published')
  }
  return status === 'published'
}

/** What the publish scope allows for the document(s) the request targets. */
const publishAccess = async (
  scope: Scope,
  args: Args,
  slug: string,
  kind: TargetKind,
  action: string,
  opts: NormalizedOptions,
): Promise<AccessResult> => {
  if (scope === 'all') {
    return true
  }
  const ownerField = ownerFieldOf(kind, slug, opts)
  const owner = ownerWhere(args.req, ownerField, opts)
  if (scope === 'none' || owner === false) {
    return false
  }
  if (action === 'create') {
    return true
  }
  if (args.id === undefined) {
    // A where-based update: only owned documents may be published.
    return owner
  }
  const stored = (await args.req.payload.findByID({
    id: args.id,
    collection: asCollection(slug),
    depth: 0,
    overrideAccess: true,
    req: args.req,
  })) as unknown as Record<string, unknown>
  return idsOf([stored[ownerField as string]])
    .map(String)
    .includes(String(args.req.user?.id))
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
    if (!appResult) {
      return false
    }
    const resolved = await getPermissions(args.req, opts)
    const ownerField = ownerFieldOf(kind, slug, opts)
    let result = combineAccess(
      appResult,
      scopeToAccess(decide(resolved, kind, slug, action), args.req, ownerField, action, opts, kind),
    )
    if (result !== false && publish && isPublishing(args)) {
      result = combineAccess(
        result,
        await publishAccess(
          decide(resolved, kind, slug, 'publish'),
          args,
          slug,
          kind,
          action,
          opts,
        ),
      )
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
  return {
    ...collection,
    access: access as CollectionConfig['access'],
    fields: wrapFields(collection.fields, collection.slug, opts),
  }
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
  return {
    ...global,
    access: access as GlobalConfig['access'],
    fields: wrapFields(global.fields, global.slug, opts),
  }
}
