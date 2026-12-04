import type { CollectionConfig, CollectionSlug, GlobalSlug } from 'payload'

type Targets<TSlug extends string> = { exclude?: TSlug[]; include?: TSlug[] } | true | TSlug[]

export type RoleSeed = {
  description?: string
  locked?: boolean
  name: string
  /** Stored permissions JSON, keyed by collection or global slug. */
  permissions?: Record<string, unknown>
  slug: string
}

export type CustomAction = {
  /** Which kind of target the action is shown for. Defaults to both. */
  appliesTo?: ('collections' | 'globals')[]
  label?: string
  name: string
}

export type Lock = {
  action: string
  roles: '*' | string[]
  /** A collection or global slug, or '*' for all. */
  target: string
  value: 'allow' | 'deny' | 'own'
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyUser = any

export type AccessPluginOptions = {
  /** App-defined actions, stored and shown like the built-in ones. */
  actions?: CustomAction[]
  /** Where the matrix screen lives. */
  admin?: {
    group?: string
    label?: string
    path?: string
  }
  /** Role lookups. Default is per request plus a 30 s process cache. */
  cache?: { ttlSeconds?: number }
  /** Roles given to a new user when none are set. */
  defaultRoles?: string[]
  /** Default true. */
  enabled?: boolean
  /** What appears in the matrix and is enforced. */
  govern?: {
    collections?: Targets<CollectionSlug>
    fields?: boolean | Record<string, string[]>
    globals?: Targets<GlobalSlug>
  }
  /** Translation overrides. */
  i18n?: Record<string, unknown>
  /** Code-level values the matrix shows and cannot change. Locks win over role data. */
  locks?: Lock[]
  /** Who may edit roles and assign them. Defaults to superAdmin. */
  manageRoles?: (user: AnyUser) => boolean
  /** Enables the "own" scope: a field per collection, or one field name for all. */
  ownership?: { field: string } | Record<CollectionSlug, string>
  roles?: {
    overrides?: (collection: CollectionConfig) => CollectionConfig
    seed?: RoleSeed[]
    /** Default 'roles'. */
    slug?: string
  }
  /** Bypasses the matrix. */
  superAdmin?: (user: AnyUser) => boolean
  /** Auth collections that get a roles field. Defaults to the admin user collection. */
  users?: CollectionSlug | CollectionSlug[]
}
