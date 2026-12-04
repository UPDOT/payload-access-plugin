import type { CollectionConfig, Config } from 'payload'

import type { AccessPluginOptions } from './types.js'

import { rolesCollection } from './collections/roles.js'
import { userRolesField } from './fields/userRoles.js'
import { userGuardrails } from './hooks/guardrails.js'
import { normalizeOptions } from './options.js'
import { seedRoles } from './seed.js'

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
      if (!opts.usersSlugs.includes(collection.slug)) {
        return collection
      }
      const guard = userGuardrails(opts, collection.slug)
      return {
        ...collection,
        fields: [...collection.fields, userRolesField(opts)],
        hooks: {
          ...collection.hooks,
          beforeChange: [...(collection.hooks?.beforeChange ?? []), guard.beforeChange],
          beforeDelete: [...(collection.hooks?.beforeDelete ?? []), guard.beforeDelete],
          beforeOperation: [...(collection.hooks?.beforeOperation ?? []), guard.beforeOperation],
        },
      }
    })

    const appOnInit = config.onInit
    return {
      ...config,
      collections: [...withRoles, rolesCollection(opts, options.roles?.overrides)],
      onInit: async (payload) => {
        await appOnInit?.(payload)
        await seedRoles(payload, opts)
      },
    }
  }
