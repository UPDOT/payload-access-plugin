'use client'
import type { Translations } from '../i18n.js'

import styles from './styles.module.css'

export type Filters = {
  differences: boolean
  group: string
  hiddenRoles: string[]
}

type Props = {
  filters: Filters
  groups: string[]
  labels: Translations
  onChange: (next: Filters) => void
  roles: { id: number | string; name: string }[]
}

export const MatrixFilters = ({ filters, groups, labels, onChange, roles }: Props) => (
  <>
    <div className={styles.filter}>
      <label htmlFor="access-filter-group">{labels.filterGroup}</label>
      <select
        id="access-filter-group"
        onChange={(event) => onChange({ ...filters, group: event.target.value })}
        value={filters.group}
      >
        <option value="">{labels.allGroups}</option>
        {groups.map((group) => (
          <option key={group} value={group}>
            {group}
          </option>
        ))}
      </select>
    </div>
    <fieldset className={styles.filter}>
      <legend>{labels.filterRoles}</legend>
      <div className={styles.checks}>
        {roles.map((role) => {
          const id = String(role.id)
          return (
            <span className={styles.check} key={id}>
              <input
                aria-label={role.name}
                checked={!filters.hiddenRoles.includes(id)}
                id={`access-role-${id}`}
                onChange={(event) =>
                  onChange({
                    ...filters,
                    hiddenRoles: event.target.checked
                      ? filters.hiddenRoles.filter((hidden) => hidden !== id)
                      : [...filters.hiddenRoles, id],
                  })
                }
                type="checkbox"
              />
              <label htmlFor={`access-role-${id}`}>{role.name}</label>
            </span>
          )
        })}
      </div>
    </fieldset>
    <span className={styles.check}>
      <input
        aria-label={labels.filterDifferences}
        checked={filters.differences}
        id="access-filter-differences"
        onChange={(event) => onChange({ ...filters, differences: event.target.checked })}
        type="checkbox"
      />
      <label htmlFor="access-filter-differences">{labels.filterDifferences}</label>
    </span>
  </>
)
