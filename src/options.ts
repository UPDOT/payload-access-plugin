import type { CollectionConfig, Config, Field, GlobalConfig } from 'payload'

import type { KnownTargets, Lock } from './core/types.js'
import type { Translations } from './i18n.js'
import type { AccessPluginOptions, CustomAction, RoleSeed } from './types.js'

export type TargetLabels = Record<
  string,
  {
    actions: { label: string; name: string }[]
    fields: { label: string; path: string }[]
    group?: string
    kind: 'collection' | 'global'
    label: string
  }
>

export type NormalizedOptions = {
  admin: { group?: string; label?: string; path: string }
  cacheTtlMs: number
  customActions: CustomAction[]
  defaultRoles: string[]
  enabled: boolean
  i18n: Partial<Translations>
  labels: TargetLabels
  locks: Lock[]
  manageRoles: (user: unknown) => boolean
  ownership: Record<string, string>
  rolesSlug: string
  seed: RoleSeed[]
  superAdmin: (user: unknown) => boolean
  targets: KnownTargets
  usersSlugs: string[]
}

const actionLabels: Record<string, string> = {
  create: 'Create',
  delete: 'Delete',
  publish: 'Publish',
  read: 'Read',
  readVersions: 'Read versions',
  update: 'Update',
}

type TargetOption = { exclude?: string[]; include?: string[] } | string[] | true | undefined

/** A string, the `en` value of a label object, or the fallback (functions included). */
const textOf = (value: unknown, fallback: string): string => {
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'object' && value !== null) {
    const en = (value as Record<string, unknown>).en
    if (typeof en === 'string') {
      return en
    }
  }
  return fallback
}

const select = <T extends { slug: string }>(
  items: T[],
  option: TargetOption,
  skip: (slug: string) => boolean,
): T[] => {
  const base = items.filter((item) => !skip(item.slug))
  if (Array.isArray(option)) {
    return base.filter((item) => option.includes(item.slug))
  }
  if (option && typeof option === 'object') {
    const { exclude, include } = option
    return base.filter(
      (item) => (!include || include.includes(item.slug)) && !exclude?.includes(item.slug),
    )
  }
  return base
}

const fieldEntry = (field: Field, path: string, out: { label: string; path: string }[]) => {
  out.push({ label: textOf((field as { label?: unknown }).label, path), path })
}

/**
 * Walks the governable fields with their dotted paths: named fields, named groups and tabs
 * (prefixed), unnamed rows, collapsibles and tabs (flattened), `ui` skipped. Arrays and blocks
 * are one entry. `visit` may return a replacement for a leaf field; the tree is rebuilt around it.
 */
export const mapFields = (
  fields: Field[],
  prefix: string,
  visit: (field: Field, path: string) => Field | void,
): Field[] =>
  fields.map((field): Field => {
    if (field.type === 'ui') {
      return field
    }
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: mapFields(
            tab.fields,
            'name' in tab && tab.name ? `${prefix}${tab.name}.` : prefix,
            visit,
          ),
        })),
      }
    }
    if (!('name' in field) || !field.name) {
      return 'fields' in field && Array.isArray(field.fields)
        ? ({ ...field, fields: mapFields(field.fields, prefix, visit) } as Field)
        : field
    }
    if (field.type === 'group') {
      return { ...field, fields: mapFields(field.fields, `${prefix}${field.name}.`, visit) }
    }
    return visit(field, `${prefix}${field.name}`) ?? field
  })

const collectFields = (
  fields: Field[],
  prefix: string,
  out: { label: string; path: string }[],
): void => {
  mapFields(fields, prefix, (field, path) => {
    fieldEntry(field, path, out)
  })
}

const isInternal = (slug: string): boolean => slug.startsWith('payload-')

export const normalizeOptions = (
  options: AccessPluginOptions,
  config: Config,
): NormalizedOptions => {
  const rolesSlug = options.roles?.slug ?? 'roles'
  const customActions = options.actions ?? []
  const superAdmin = (options.superAdmin ?? (() => false)) as (user: unknown) => boolean
  const manageRoles = (options.manageRoles ?? superAdmin) as (user: unknown) => boolean

  const collections = select<CollectionConfig>(
    config.collections ?? [],
    options.govern?.collections as TargetOption,
    (slug) => isInternal(slug) || slug === rolesSlug,
  )
  const globals = select<GlobalConfig>(
    config.globals ?? [],
    options.govern?.globals as TargetOption,
    isInternal,
  )

  const governFields = options.govern?.fields
  const targets: KnownTargets = { collections: {}, fields: {}, globals: {} }
  const labels: TargetLabels = {}

  const add = (
    kind: 'collection' | 'global',
    item: CollectionConfig | GlobalConfig,
    label: unknown,
  ) => {
    const { slug } = item
    const versions = (item as { versions?: unknown }).versions
    const drafts =
      typeof versions === 'object' &&
      versions !== null &&
      Boolean((versions as { drafts?: unknown }).drafts)
    const base = kind === 'collection' ? ['read', 'create', 'update', 'delete'] : ['read', 'update']
    if (versions) {
      base.push('readVersions')
    }
    if (drafts) {
      base.push('publish')
    }
    const custom = customActions.filter((a) => !a.appliesTo || a.appliesTo.includes(slug))
    const actions = [...base, ...custom.map((a) => a.name)]

    let fieldPaths: { label: string; path: string }[] = []
    if (governFields !== false) {
      const all: { label: string; path: string }[] = []
      collectFields(item.fields, '', all)
      if (governFields && typeof governFields === 'object') {
        const wanted = Object.hasOwn(governFields, slug) ? governFields[slug] : []
        fieldPaths = all.filter((f) => wanted.includes(f.path))
      } else {
        fieldPaths = all
      }
    }

    if (kind === 'collection') {
      targets.collections[slug] = actions
    } else {
      targets.globals[slug] = actions
    }
    if (fieldPaths.length > 0) {
      targets.fields[slug] = fieldPaths.map((f) => f.path)
    }
    const group = textOf((item as { admin?: { group?: unknown } }).admin?.group, '')
    labels[slug] = {
      actions: [
        ...base.map((name) => ({ name, label: actionLabels[name] })),
        ...custom.map((a) => ({ name: a.name, label: a.label ?? a.name })),
      ],
      fields: fieldPaths,
      ...(group ? { group } : {}),
      kind,
      label: textOf(label, slug),
    }
  }

  for (const c of collections) {
    add('collection', c, c.labels?.plural)
  }
  for (const g of globals) {
    add('global', g, g.label)
  }

  const ownership: Record<string, string> = {}
  const own = options.ownership as Record<string, string> | undefined
  if (own) {
    for (const slug of Object.keys(targets.collections)) {
      const field =
        typeof own.field === 'string' ? own.field : Object.hasOwn(own, slug) ? own[slug] : undefined
      if (field) {
        ownership[slug] = field
      }
    }
  }

  const users = options.users
  const usersSlugs = users
    ? Array.isArray(users)
      ? [...users]
      : [users]
    : [config.admin?.user ?? 'users']

  return {
    admin: {
      ...(options.admin?.group ? { group: options.admin.group } : {}),
      ...(options.admin?.label ? { label: options.admin.label } : {}),
      path: options.admin?.path ?? '/access',
    },
    cacheTtlMs: (options.cache?.ttlSeconds ?? 30) * 1000,
    customActions,
    defaultRoles: options.defaultRoles ?? [],
    enabled: options.enabled ?? true,
    i18n: options.i18n ?? {},
    labels,
    locks: options.locks ?? [],
    manageRoles,
    ownership,
    rolesSlug,
    seed: options.roles?.seed ?? [],
    superAdmin,
    targets,
    usersSlugs,
  }
}
