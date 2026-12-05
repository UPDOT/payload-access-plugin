'use client'
import type { StepProps } from './types.js'

import { RoleGrid } from '../RoleGrid.js'

export const PermissionsStep = ({ draft, labels, onChange, schema }: StepProps) => (
  <RoleGrid
    labels={labels}
    onChange={(permissions) => onChange({ permissions })}
    permissions={draft.permissions}
    quickActions
    role={{ name: draft.name, slug: draft.slug }}
    schema={schema}
    sections={['collections']}
  />
)
