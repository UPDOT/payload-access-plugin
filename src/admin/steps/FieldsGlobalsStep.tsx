'use client'
import type { StepProps } from './types.js'

import { RoleGrid } from '../RoleGrid.js'

export const FieldsGlobalsStep = ({ draft, labels, onChange, schema }: StepProps) => (
  <RoleGrid
    labels={labels}
    onChange={(permissions) => onChange({ permissions })}
    permissions={draft.permissions}
    role={{ name: draft.name, slug: draft.slug }}
    schema={schema}
    sections={['globals', 'fields']}
  />
)
