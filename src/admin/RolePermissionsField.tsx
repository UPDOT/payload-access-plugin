'use client'
import { FieldLabel, useField, useFormFields } from '@payloadcms/ui'

import type { RolePermissions } from '../core/types.js'
import type { SchemaResponse } from '../endpoints/schema.js'
import type { Translations } from '../i18n.js'

import { RoleGrid } from './RoleGrid.js'

type Props = {
  field?: { label?: unknown; required?: boolean }
  labels: Translations
  path: string
  readOnly?: boolean
  schema: SchemaResponse
}

const isObject = (value: unknown): value is RolePermissions =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The roles collection's `permissions` field: this role's grid. It writes the whole JSON back
 * and keeps keys the grid does not render (stale targets, custom actions) as they are.
 */
export const RolePermissionsField = ({ field, labels, path, readOnly, schema }: Props) => {
  const { setValue, value } = useField<null | RolePermissions>({ path })
  const name = useFormFields(([fields]) => fields.name?.value)
  const slug = useFormFields(([fields]) => fields.slug?.value)
  const locked = useFormFields(([fields]) => fields.locked?.value)
  const label = typeof field?.label === 'string' ? field.label : undefined
  const permissions = isObject(value) ? value : {}

  return (
    <div className="field-type">
      <FieldLabel label={label ?? labels.stepPermissions} path={path} required={field?.required} />
      <RoleGrid
        labels={labels}
        locked={Boolean(locked) || Boolean(readOnly)}
        onChange={(next) => setValue(next)}
        permissions={permissions}
        role={{
          name: typeof name === 'string' && name !== '' ? name : labels.newRole,
          slug: typeof slug === 'string' ? slug : '',
        }}
        schema={schema}
        sections={['collections', 'globals', 'fields']}
      />
    </div>
  )
}
