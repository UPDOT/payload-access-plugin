'use client'
import { useId } from 'react'

import type { RolePermissions, Scope } from '../core/types.js'
import type { SchemaResponse } from '../endpoints/schema.js'
import type { Translations } from '../i18n.js'
import type { FieldRuleValue, Kind } from './model.js'

import { format } from '../i18n.js'
import { MatrixCell } from './MatrixCell.js'
import {
  allowAllView,
  canOwn,
  cellValue,
  clearRow,
  cycleCell,
  fieldRuleValue,
  lockedValue,
  nextFieldRule,
  setFieldRule,
} from './model.js'
import styles from './styles.module.css'

export type GridSection = 'collections' | 'fields' | 'globals'

type Props = {
  labels: Translations
  /** The role is locked by the app: every cell is read-only. */
  locked?: boolean
  onChange: (next: RolePermissions) => void
  permissions: RolePermissions
  quickActions?: boolean
  role: { name: string; slug: string }
  schema: SchemaResponse
  sections: GridSection[]
}

/** One role's permissions as a grid. The same cells and cycle as the access matrix. */
export const RoleGrid = ({
  labels,
  locked,
  onChange,
  permissions,
  quickActions,
  role,
  schema,
  sections,
}: Props) => {
  const prefix = useId()
  const scopeLabels: Record<Scope, string> = { all: labels.all, none: labels.none, own: labels.own }
  const ruleLabels: Record<FieldRuleValue, string> = {
    hidden: labels.hidden,
    inherit: labels.inherit,
    readOnly: labels.readOnlyRule,
  }
  const targets = Object.entries(schema.targets)
  const scoped = (kind: Kind) => targets.filter(([, t]) => t.kind === kind)
  const sectionKinds: Kind[] = sections.flatMap((section) =>
    section === 'fields'
      ? []
      : [section === 'collections' ? ('collection' as const) : ('global' as const)],
  )
  const fieldTargets = sections.includes('fields')
    ? targets.filter(([, t]) => t.fields.length > 0)
    : []

  return (
    <div>
      {quickActions && !locked && (
        <div className={styles.quick}>
          <button
            className={styles.quickButton}
            onClick={() => onChange(allowAllView(permissions, schema))}
            type="button"
          >
            {labels.allowAllView}
          </button>
        </div>
      )}
      <div className={styles.scroll}>
        <table
          aria-label={format(labels.rolePermissions, { name: role.name })}
          className={styles.table}
        >
          {sectionKinds.flatMap((kind) =>
            scoped(kind).map(([slug, target]) => (
              <tbody key={`${kind}:${slug}`}>
                <tr className={styles.group}>
                  <th colSpan={2} scope="rowgroup">
                    {target.label}{' '}
                    {quickActions && !locked && (
                      <button
                        aria-label={format(labels.clearRowFor, { target: target.label })}
                        className={styles.quickButton}
                        onClick={() => onChange(clearRow(permissions, kind, slug))}
                        type="button"
                      >
                        {labels.clearRow}
                      </button>
                    )}
                  </th>
                </tr>
                {target.actions.map((action) => {
                  const lock = lockedValue(schema.locks, role.slug, slug, action.name)
                  const reason = locked
                    ? labels.lockedRole
                    : lock !== undefined
                      ? labels.lockedByApp
                      : undefined
                  return (
                    <tr key={action.name}>
                      <th className={styles.rowHeader} scope="row">
                        {action.label}
                      </th>
                      <td>
                        <MatrixCell
                          action={action.label}
                          canOwn={canOwn(schema, kind, slug)}
                          changed={false}
                          disabledLabel={labels.locked}
                          disabledReason={reason}
                          id={`${prefix}-${slug}-${action.name}`}
                          onCycle={() =>
                            onChange(cycleCell(permissions, schema, kind, slug, action.name))
                          }
                          roleName={role.name}
                          targetLabel={target.label}
                          value={lock ?? cellValue(permissions, kind, slug, action.name)}
                          valueLabels={scopeLabels}
                        />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            )),
          )}
          {fieldTargets.map(([slug, target]) => (
            <tbody key={`fields:${slug}`}>
              <tr className={styles.group}>
                <th colSpan={2} scope="rowgroup">
                  {format(labels.fieldsHeading, { target: target.label })}
                </th>
              </tr>
              {target.fields.map((field) => (
                <tr key={field.path}>
                  <th className={styles.rowHeader} scope="row">
                    {field.label}
                  </th>
                  <td>
                    <MatrixCell
                      action={field.label}
                      changed={false}
                      disabledLabel={labels.locked}
                      disabledReason={locked ? labels.lockedRole : undefined}
                      id={`${prefix}-field-${slug}-${field.path}`}
                      onCycle={() =>
                        onChange(
                          setFieldRule(
                            permissions,
                            slug,
                            field.path,
                            nextFieldRule(fieldRuleValue(permissions, slug, field.path)),
                          ),
                        )
                      }
                      roleName={role.name}
                      targetLabel={target.label}
                      value={fieldRuleValue(permissions, slug, field.path)}
                      valueLabels={ruleLabels}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  )
}
