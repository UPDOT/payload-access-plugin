export type Scope = 'all' | 'none' | 'own'

export type FieldRule = 'hidden' | 'readOnly'

export type RolePermissions = {
  collections?: Record<string, Partial<Record<string, Scope>>>
  custom?: string[]
  fields?: Record<string, Record<string, FieldRule>>
  globals?: Record<string, Partial<Record<string, Scope>>>
}

export type Lock = {
  action: string
  roles: '*' | string[]
  /** A collection or global slug, or '*' for all. */
  target: string
  value: 'allow' | 'deny' | 'own'
}

/**
 * Scope keys are `"<kind>:<slug>:<action>"` where kind is `collection` or `global`.
 * Field keys are `"<slug>:<fieldPath>"`.
 */
export type ResolvedPermissions = {
  custom: Set<string>
  fields: Map<string, FieldRule>
  scopes: Map<string, Scope>
  superAdmin: boolean
}

/** Slug to allowed actions (or field paths for `fields`). */
export type KnownTargets = {
  collections: Record<string, string[]>
  fields: Record<string, string[]>
  globals: Record<string, string[]>
}

export type TargetKind = 'collection' | 'global'

export const scopeKey = (kind: TargetKind, slug: string, action: string): string =>
  `${kind}:${slug}:${action}`

export const fieldKey = (slug: string, path: string): string => `${slug}:${path}`
