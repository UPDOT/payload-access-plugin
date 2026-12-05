import type { CollectionConfig } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { canManageRoles } from '../access/manage.js'
import { roleGuardrails, slugGuard } from '../hooks/guardrails.js'
import { translations } from '../i18n.js'
import { validatePermissions } from '../schema.js'

export const rolesCollection = (
  opts: NormalizedOptions,
  overrides?: (c: CollectionConfig) => CollectionConfig,
): CollectionConfig => {
  const collection: CollectionConfig = {
    slug: opts.rolesSlug,
    access: {
      create: ({ req }) => canManageRoles(req, opts),
      delete: ({ req }) => canManageRoles(req, opts),
      read: ({ req }) => Boolean(req.user),
      update: ({ req }) => canManageRoles(req, opts),
    },
    admin: { useAsTitle: 'name' },
    fields: [
      { name: 'name', type: 'text', required: true },
      {
        name: 'slug',
        type: 'text',
        access: { update: () => false },
        hooks: { beforeValidate: [slugGuard] },
        index: true,
        required: true,
        unique: true,
      },
      { name: 'description', type: 'textarea' },
      {
        name: 'locked',
        type: 'checkbox',
        access: { create: () => false, update: () => false },
        admin: { readOnly: true },
        defaultValue: false,
      },
      {
        name: 'permissions',
        type: 'json',
        admin: {
          components: {
            Field: {
              // Translations only: the schema (locks, targets) is fetched from the gated endpoint.
              clientProps: { labels: translations(opts.i18n) },
              path: 'payload-access-plugin/client#RolePermissionsField',
            },
          },
        },
        validate: (value: unknown) => validatePermissions(value, opts.targets),
      },
    ],
    hooks: roleGuardrails(opts),
    versions: { drafts: false, maxPerDoc: 0 },
  }
  return overrides ? overrides(collection) : collection
}
