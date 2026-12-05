'use client'
import { Button, Pill, toast, useConfig, useDrawerSlug, useModal } from '@payloadcms/ui'
import { useEffect, useId, useMemo, useRef, useState } from 'react'

import type { RolePermissions, Scope } from '../core/types.js'
import type { SchemaResponse } from '../endpoints/schema.js'
import type { Translations } from '../i18n.js'
import type { Filters } from './MatrixFilters.js'
import type { Kind, RoleRow } from './model.js'

import { format } from '../i18n.js'
import { MatrixCell } from './MatrixCell.js'
import { MatrixFilters } from './MatrixFilters.js'
import {
  canOwn,
  cellValue,
  cycleCell,
  describeStale,
  hasConflict,
  lockedValue,
  staleTargets,
} from './model.js'
import { NewRoleDrawer } from './NewRoleDrawer.js'
import styles from './styles.module.css'

type Props = {
  labels: Translations
  roles: RoleRow[]
  schema: SchemaResponse
}

type Row = { action: string; actionLabel: string; kind: Kind; slug: string }

type Change = {
  action: string
  from: Scope
  kind: Kind
  roleId: number | string
  slug: string
  to: Scope
}

const groupOf = (kind: Kind, group: string | undefined, labels: Translations) =>
  group ?? (kind === 'global' ? labels.globalsGroup : labels.collectionsGroup)

export const Matrix = ({ labels, roles: initialRoles, schema }: Props) => {
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const prefix = useId()
  const drawerSlug = useDrawerSlug('access-new-role')
  const { openModal } = useModal()
  const [roles, setRoles] = useState(initialRoles)
  const [focusRole, setFocusRole] = useState<string>()
  const focusRef = useRef<HTMLTableCellElement>(null)
  const [saved, setSaved] = useState<Record<string, RolePermissions>>(() =>
    Object.fromEntries(roles.map((role) => [String(role.id), role.permissions])),
  )
  const [drafts, setDrafts] = useState<Record<string, RolePermissions>>(saved)
  const [filters, setFilters] = useState<Filters>({
    differences: false,
    group: '',
    hiddenRoles: [],
  })
  const [stamps, setStamps] = useState<Record<string, string>>(() =>
    Object.fromEntries(roles.map((role) => [String(role.id), role.updatedAt])),
  )
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (focusRole) {
      // After the drawer closes and returns focus to its opener.
      const timer = setTimeout(() => focusRef.current?.focus(), 50)
      return () => clearTimeout(timer)
    }
  }, [focusRole])

  const onCreated = (role: RoleRow) => {
    const key = String(role.id)
    setRoles((current) => [...current, role])
    setSaved((current) => ({ ...current, [key]: role.permissions }))
    setDrafts((current) => ({ ...current, [key]: role.permissions }))
    setStamps((current) => ({ ...current, [key]: role.updatedAt }))
    setFocusRole(key)
    toast.success(format(labels.created, { name: role.name }))
  }

  const valueLabels: Record<Scope, string> = { all: labels.all, none: labels.none, own: labels.own }
  const visibleRoles = roles.filter((role) => !filters.hiddenRoles.includes(String(role.id)))
  const stale = useMemo(() => staleTargets(roles, schema), [roles, schema])

  const groups = useMemo(
    () =>
      [
        ...new Set(Object.values(schema.targets).map((t) => groupOf(t.kind, t.group, labels))),
      ].sort(),
    [schema, labels],
  )

  /** What a role has in a cell now: a lock wins over its data. */
  const effective = (role: RoleRow, row: Row): Scope =>
    lockedValue(schema.locks, role.slug, row.slug, row.action) ??
    cellValue(drafts[String(role.id)] ?? {}, row.kind, row.slug, row.action)

  const targets = Object.entries(schema.targets)
    .filter(([, t]) => !filters.group || groupOf(t.kind, t.group, labels) === filters.group)
    .map(([slug, t]) => ({
      slug,
      group: groupOf(t.kind, t.group, labels),
      kind: t.kind,
      label: t.label,
      rows: t.actions.map((action): Row => ({
        slug,
        action: action.name,
        actionLabel: action.label,
        kind: t.kind,
      })),
    }))
    .map((t) => ({
      ...t,
      rows: filters.differences
        ? t.rows.filter((row) => new Set(visibleRoles.map((role) => effective(role, row))).size > 1)
        : t.rows,
    }))
    .filter((t) => t.rows.length > 0)

  const changes: Change[] = []
  for (const role of roles) {
    if (role.locked) {
      continue
    }
    const before = saved[String(role.id)] ?? {}
    const after = drafts[String(role.id)] ?? {}
    for (const [slug, target] of Object.entries(schema.targets)) {
      for (const { name } of target.actions) {
        const from = cellValue(before, target.kind, slug, name)
        const to = cellValue(after, target.kind, slug, name)
        if (from !== to) {
          changes.push({ slug, action: name, from, kind: target.kind, roleId: role.id, to })
        }
      }
    }
  }
  const changedRoleIds = [...new Set(changes.map((change) => String(change.roleId)))]

  const cycle = (role: RoleRow, row: Row) => {
    const key = String(role.id)
    setDrafts({
      ...drafts,
      [key]: cycleCell(drafts[key] ?? {}, schema, row.kind, row.slug, row.action),
    })
  }

  const save = async () => {
    setSaving(true)
    const nextSaved = { ...saved }
    const nextStamps = { ...stamps }
    let count = 0
    for (const id of changedRoleIds) {
      const role = roles.find((r) => String(r.id) === id)
      const url = `${serverURL}${api}/${schema.rolesSlug}/${id}`
      try {
        const current = await fetch(`${url}?depth=0`, { credentials: 'include' })
        if (current.ok) {
          const { updatedAt } = (await current.json()) as { updatedAt?: string }
          if (hasConflict(stamps[id] ?? '', updatedAt)) {
            toast.error(format(labels.conflict, { name: role?.name ?? id }))
            continue
          }
        }
        const response = await fetch(url, {
          body: JSON.stringify({ permissions: drafts[id] }),
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          method: 'PATCH',
        })
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as {
            errors?: { message?: string }[]
          }
          throw new Error(body.errors?.[0]?.message ?? response.statusText)
        }
        const { doc } = (await response.json().catch(() => ({}))) as {
          doc?: { updatedAt?: string }
        }
        nextSaved[id] = drafts[id]
        if (doc?.updatedAt) {
          nextStamps[id] = doc.updatedAt
        }
        count += 1
      } catch (error) {
        toast.error(
          format(labels.saveFailed, {
            name: role?.name ?? id,
            message: error instanceof Error ? error.message : String(error),
          }),
        )
      }
    }
    setSaved(nextSaved)
    setStamps(nextStamps)
    setSaving(false)
    if (count > 0) {
      toast.success(format(labels.saved, { count }))
    }
  }

  const roleName = (id: number | string) => roles.find((r) => r.id === id)?.name ?? String(id)

  return (
    <div>
      <div className={styles.toolbar}>
        <MatrixFilters
          filters={filters}
          groups={groups}
          labels={labels}
          onChange={setFilters}
          roles={roles}
        />
        <div className={styles.actions}>
          <Button buttonStyle="secondary" onClick={() => openModal(drawerSlug)} size="large">
            <span aria-hidden="true">+ </span>
            {labels.newRole}
          </Button>
          {changes.length > 0 && (
            <Button buttonStyle="secondary" onClick={() => setDrafts(saved)} size="large">
              {labels.discard}
            </Button>
          )}
          <Button
            disabled={changes.length === 0 || saving}
            onClick={() => void save()}
            size="large"
          >
            {format(labels.saveChanges, { count: changes.length })}
          </Button>
        </div>
      </div>

      {changes.length > 0 && (
        <section aria-labelledby={`${prefix}-summary`} className={styles.summary}>
          <h2 id={`${prefix}-summary`}>{labels.changesSummary}</h2>
          <ul>
            {changes.map((change) => (
              <li key={`${change.roleId}:${change.slug}:${change.action}`}>
                {format(labels.changeLine, {
                  action:
                    schema.targets[change.slug]?.actions.find((a) => a.name === change.action)
                      ?.label ?? change.action,
                  from: valueLabels[change.from],
                  role: roleName(change.roleId),
                  target: schema.targets[change.slug]?.label ?? change.slug,
                  to: valueLabels[change.to],
                })}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className={styles.scroll}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{labels.permission}</th>
              {visibleRoles.map((role) => (
                <th
                  key={role.id}
                  ref={String(role.id) === focusRole ? focusRef : undefined}
                  scope="col"
                  tabIndex={String(role.id) === focusRole ? -1 : undefined}
                >
                  {role.name} {role.locked && <Pill size="small">{labels.locked}</Pill>}
                </th>
              ))}
            </tr>
          </thead>
          {targets.map((target) => (
            <tbody key={`${target.kind}:${target.slug}`}>
              <tr className={styles.group}>
                <th colSpan={visibleRoles.length + 1} scope="rowgroup">
                  {target.label} <span className={styles.groupName}>({target.group})</span>
                </th>
              </tr>
              {target.rows.map((row) => (
                <tr key={row.action}>
                  <th className={styles.rowHeader} scope="row">
                    {row.actionLabel}
                  </th>
                  {visibleRoles.map((role) => {
                    const lock = lockedValue(schema.locks, role.slug, row.slug, row.action)
                    const reason = role.locked
                      ? labels.lockedRole
                      : lock !== undefined
                        ? labels.lockedByApp
                        : undefined
                    const key = String(role.id)
                    return (
                      <td key={role.id}>
                        <MatrixCell
                          action={row.actionLabel}
                          canOwn={canOwn(schema, row.kind, row.slug)}
                          changed={
                            cellValue(drafts[key] ?? {}, row.kind, row.slug, row.action) !==
                            cellValue(saved[key] ?? {}, row.kind, row.slug, row.action)
                          }
                          disabledLabel={labels.locked}
                          disabledReason={reason}
                          id={`${prefix}-${key}-${row.slug}-${row.action}`}
                          onCycle={() => cycle(role, row)}
                          roleName={role.name}
                          targetLabel={target.label}
                          value={effective(role, row)}
                          valueLabels={valueLabels}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          ))}
          {stale.length > 0 && !filters.group && !filters.differences && (
            <tbody>
              {stale.map((target) => (
                <tr key={`${target.kind}:${target.slug}:${target.action ?? ''}`}>
                  <th className={styles.rowHeader} scope="row">
                    {target.action ? `${target.slug} · ${target.action}` : target.slug}{' '}
                    <span className={styles.stale}>{labels.noLongerInApp}</span>
                  </th>
                  {visibleRoles.map((role) => (
                    <td className={styles.stale} key={role.id}>
                      {describeStale(role.permissions, target) || labels.none}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
        {targets.length === 0 && stale.length === 0 && (
          <p className={styles.empty}>{labels.none}</p>
        )}
      </div>
      <NewRoleDrawer
        labels={labels}
        onCreated={onCreated}
        roles={roles}
        schema={schema}
        slug={drawerSlug}
      />
    </div>
  )
}
