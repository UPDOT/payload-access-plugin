import type { CollectionConfig } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { roleGuardrails, slugGuard } from '../hooks/guardrails.js'
import { validatePermissions } from '../schema.js'

export const rolesCollection = (
  opts: NormalizedOptions,
  overrides?: (c: CollectionConfig) => CollectionConfig,
): CollectionConfig => {
  const collection: CollectionConfig = {
    slug: opts.rolesSlug,
    access: {
      create: ({ req }) => opts.manageRoles(req.user),
      delete: ({ req }) => opts.manageRoles(req.user),
      read: ({ req }) => Boolean(req.user),
      update: ({ req }) => opts.manageRoles(req.user),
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
        validate: (value: unknown) => validatePermissions(value, opts.targets),
      },
    ],
    hooks: roleGuardrails(opts),
    versions: { drafts: false, maxPerDoc: 0 },
  }
  return overrides ? overrides(collection) : collection
}
