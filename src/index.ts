import type { CollectionConfig, Config } from 'payload'

import type { AccessPluginOptions } from './types.js'

import { roleCacheHooks } from './access/resolve.js'
import { wrapCollectionAccess, wrapGlobalAccess } from './access/wrap.js'
import { rolesCollection } from './collections/roles.js'
import { meEndpoint } from './endpoints/me.js'
import { schemaEndpoint } from './endpoints/schema.js'
import { ownerField } from './fields/owner.js'
import { userRolesField } from './fields/userRoles.js'
import { userGuardrails } from './hooks/guardrails.js'
import { normalizeOptions } from './options.js'
import { seedRoles } from './seed.js'

export { can } from './access/can.js'
export { getPermissions } from './access/resolve.js'
export type { Translations } from './i18n.js'
export type { AccessPluginOptions, CustomAction, Lock, RoleSeed } from './types.js'

export const accessPlugin =
  (options: AccessPluginOptions = {}) =>
  (config: Config): Config => {
    const opts = normalizeOptions(options, config)
    const collections = config.collections ?? []

    for (const slug of opts.usersSlugs) {
      if (!collections.some((c) => c.slug === slug)) {
        throw new Error(
          `payload-access-plugin: the users collection "${slug}" does not exist in the config.`,
        )
      }
    }

    const withRoles = collections.map((collection): CollectionConfig => {
      let next = collection
      const owner = opts.ownership[collection.slug]
      if (owner && !next.fields.some((f) => 'name' in f && f.name === owner)) {
        next = { ...next, fields: [...next.fields, ownerField(owner, opts)] }
      }
      if (opts.usersSlugs.includes(next.slug)) {
        const guard = userGuardrails(opts, next.slug)
        next = {
          ...next,
          fields: [...next.fields, userRolesField(opts)],
          hooks: {
            ...next.hooks,
            beforeChange: [...(next.hooks?.beforeChange ?? []), guard.beforeChange],
            beforeDelete: [...(next.hooks?.beforeDelete ?? []), guard.beforeDelete],
            beforeOperation: [...(next.hooks?.beforeOperation ?? []), guard.beforeOperation],
          },
        }
      }
      return opts.enabled && Object.hasOwn(opts.targets.collections, next.slug)
        ? wrapCollectionAccess(next, opts)
        : next
    })

    const globals = (config.globals ?? []).map((global) =>
      opts.enabled && Object.hasOwn(opts.targets.globals, global.slug)
        ? wrapGlobalAccess(global, opts)
        : global,
    )

    const roles = rolesCollection(opts, options.roles?.overrides)
    const cacheHooks = roleCacheHooks()
    const rolesWithCache: CollectionConfig = {
      ...roles,
      hooks: {
        ...roles.hooks,
        afterChange: [...(roles.hooks?.afterChange ?? []), cacheHooks.afterChange],
        afterDelete: [...(roles.hooks?.afterDelete ?? []), cacheHooks.afterDelete],
      },
    }

    const appOnInit = config.onInit
    return {
      ...config,
      admin: opts.enabled
        ? {
            ...config.admin,
            components: {
              ...config.admin?.components,
              afterNavLinks: [
                ...(config.admin?.components?.afterNavLinks ?? []),
                'payload-access-plugin/rsc#NavLink',
              ],
              views: {
                ...config.admin?.components?.views,
                accessPlugin: {
                  Component: 'payload-access-plugin/rsc#AccessView',
                  path: opts.admin.path as `/${string}`,
                },
              },
            },
          }
        : config.admin,
      collections: [...withRoles, rolesWithCache],
      custom: { ...config.custom, accessPlugin: opts },
      endpoints: [
        ...(config.endpoints ?? []),
        ...(opts.enabled ? [meEndpoint(opts), schemaEndpoint(opts)] : []),
      ],
      ...(config.globals ? { globals } : {}),
      onInit: async (payload) => {
        await appOnInit?.(payload)
        await seedRoles(payload, opts)
      },
    }
  }
