'use client'
import { FieldError, FieldLabel, useConfig, useField, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'

import type { RolePermissions } from '../core/types.js'
import type { SchemaResponse } from '../endpoints/schema.js'
import type { Translations } from '../i18n.js'

import { RoleGrid } from './RoleGrid.js'

type Props = {
  field?: { label?: unknown; required?: boolean }
  labels: Translations
  path: string
  readOnly?: boolean
}

type Loaded = { schema: SchemaResponse; status: 'ready' } | { status: 'denied' | 'loading' }

const isObject = (value: unknown): value is RolePermissions =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The roles collection's `permissions` field: this role's grid. It writes the whole JSON back
 * and keeps keys the grid does not render (stale targets, custom actions) as they are. The schema
 * comes from the gated endpoint, so only users who may manage roles get the grid.
 */
export const RolePermissionsField = ({ field, labels, path, readOnly }: Props) => {
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const { errorMessage, setValue, showError, value } = useField<null | RolePermissions>({ path })
  const name = useFormFields(([fields]) => fields.name?.value)
  const slug = useFormFields(([fields]) => fields.slug?.value)
  const locked = useFormFields(([fields]) => fields.locked?.value)
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    void fetch(`${serverURL}${api}/access-plugin/schema`, { credentials: 'include' })
      .then(async (response) => {
        if (cancelled) {
          return
        }
        setLoaded(
          response.ok
            ? { schema: (await response.json()) as SchemaResponse, status: 'ready' }
            : { status: 'denied' },
        )
      })
      .catch(() => !cancelled && setLoaded({ status: 'denied' }))
    return () => {
      cancelled = true
    }
  }, [api, serverURL])

  const label = typeof field?.label === 'string' ? field.label : labels.stepPermissions
  const permissions = isObject(value) ? value : {}

  return (
    <div className="field-type">
      <FieldLabel label={label} path={path} required={field?.required} />
      {loaded.status === 'loading' && <p role="status">{labels.loading}</p>}
      {loaded.status === 'denied' && (
        <>
          <p role="alert">{labels.noEditAccess}</p>
          <pre>{JSON.stringify(permissions, null, 2)}</pre>
        </>
      )}
      {loaded.status === 'ready' && (
        <RoleGrid
          labels={labels}
          locked={Boolean(locked) || Boolean(readOnly)}
          onChange={(next) => setValue(next)}
          permissions={permissions}
          role={{
            name: typeof name === 'string' && name !== '' ? name : labels.newRole,
            slug: typeof slug === 'string' ? slug : '',
          }}
          schema={loaded.schema}
          sections={['collections', 'globals', 'fields']}
        />
      )}
      <FieldError message={errorMessage} path={path} showError={showError} />
    </div>
  )
}
