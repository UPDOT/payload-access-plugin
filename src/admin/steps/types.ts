import type { RolePermissions } from '../../core/types.js'
import type { SchemaResponse } from '../../endpoints/schema.js'
import type { Translations } from '../../i18n.js'

/** What the wizard has collected so far. It lives in the drawer so Back keeps it. */
export type Draft = {
  description: string
  name: string
  permissions: RolePermissions
  slug: string
  /** `blank`, `readonly`, or `copy:<role id>`. */
  start: string
}

export type StepProps = {
  draft: Draft
  labels: Translations
  onChange: (patch: Partial<Draft>) => void
  schema: SchemaResponse
}
