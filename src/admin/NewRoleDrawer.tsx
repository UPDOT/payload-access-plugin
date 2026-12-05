'use client'
import { Drawer, useConfig, useModal } from '@payloadcms/ui'
import { useEffect, useId, useRef, useState } from 'react'

import type { SchemaResponse } from '../endpoints/schema.js'
import type { Translations } from '../i18n.js'
import type { RoleRow } from './model.js'
import type { Draft } from './steps/types.js'

import { format } from '../i18n.js'
import { readOnlyPermissions, slugify } from './model.js'
import { FieldsGlobalsStep } from './steps/FieldsGlobalsStep.js'
import { NameStep } from './steps/NameStep.js'
import { PermissionsStep } from './steps/PermissionsStep.js'
import { ReviewStep } from './steps/ReviewStep.js'
import { StartFromStep } from './steps/StartFromStep.js'
import styles from './styles.module.css'

type Props = {
  labels: Translations
  onCreated: (role: RoleRow) => void
  roles: RoleRow[]
  schema: SchemaResponse
  /** The drawer's modal slug; open it with `useModal().openModal(slug)`. */
  slug: string
}

const emptyDraft: Draft = { name: '', slug: '', description: '', permissions: {}, start: 'blank' }

const STEPS = ['stepName', 'stepStart', 'stepPermissions', 'stepFields', 'stepReview'] as const

/** The error Payload sends when a unique field repeats: it names the field or says "unique". */
const isSlugClash = (body: unknown): boolean => {
  const error = (body as { errors?: { data?: unknown; message?: string }[] })?.errors?.[0]
  const inner = (error?.data as { errors?: { message?: string; path?: string }[] } | undefined)
    ?.errors
  return Boolean(
    inner?.some((e) => e.path === 'slug' || /unique/i.test(e.message ?? '')) ||
    /unique|duplicate/i.test(error?.message ?? ''),
  )
}

/** The "New role" wizard: five steps in a drawer, then one POST to the roles collection. */
export const NewRoleDrawer = ({ slug, labels, onCreated, roles, schema }: Props) => {
  const {
    config: {
      routes: { api },
      serverURL,
    },
  } = useConfig()
  const { closeModal } = useModal()
  const id = useId()
  const [draft, setDraft] = useState<Draft>(emptyDraft)
  const [slugEdited, setSlugEdited] = useState(false)
  const [step, setStep] = useState(0)
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const anchor = useRef<HTMLDivElement>(null)

  // The drawer is a <dialog>: name it by its title.
  useEffect(() => {
    anchor.current?.closest('dialog')?.setAttribute('aria-labelledby', `${id}-title`)
  })
  useEffect(() => {
    heading.current?.focus()
  }, [step])

  const clash = roles.some((role) => role.slug === draft.slug)
  const patch = (next: Partial<Draft>) => {
    setError(undefined)
    setDraft((current) => {
      const merged = { ...current, ...next }
      if (next.name !== undefined && !slugEdited) {
        merged.slug = slugify(next.name)
      }
      return merged
    })
  }

  const start = (value: string) => {
    const source = roles.find((role) => `copy:${role.id}` === value)
    patch({
      permissions: source
        ? structuredClone(source.permissions)
        : value === 'readonly'
          ? readOnlyPermissions(schema)
          : {},
      start: value,
    })
  }

  const close = () => {
    closeModal(slug)
    setDraft(emptyDraft)
    setSlugEdited(false)
    setStep(0)
    setError(undefined)
  }

  const create = async () => {
    setSaving(true)
    setError(undefined)
    try {
      const response = await fetch(`${serverURL}${api}/${schema.rolesSlug}`, {
        body: JSON.stringify({
          name: draft.name.trim(),
          slug: draft.slug,
          description: draft.description,
          permissions: draft.permissions,
        }),
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      const body = (await response.json().catch(() => ({}))) as {
        doc?: Partial<RoleRow>
        errors?: { message?: string }[]
      }
      if (!response.ok || !body.doc) {
        setError(
          isSlugClash(body)
            ? labels.slugClash
            : format(labels.createFailed, {
                message: body.errors?.[0]?.message ?? response.statusText,
              }),
        )
        return
      }
      onCreated({
        id: body.doc.id as number | string,
        name: body.doc.name ?? draft.name,
        slug: body.doc.slug ?? draft.slug,
        locked: Boolean(body.doc.locked),
        permissions: body.doc.permissions ?? draft.permissions,
        updatedAt: body.doc.updatedAt ?? '',
      })
      close()
    } catch (caught) {
      setError(
        format(labels.createFailed, {
          message: caught instanceof Error ? caught.message : String(caught),
        }),
      )
    } finally {
      setSaving(false)
    }
  }

  const common = { draft, labels, onChange: patch, schema }
  const last = step === STEPS.length - 1
  const canAdvance = step !== 0 || (draft.name.trim() !== '' && draft.slug !== '' && !clash)

  return (
    <Drawer
      Header={
        <div className={styles.drawerBody}>
          <h2 id={`${id}-title`}>{labels.newRole}</h2>
        </div>
      }
      slug={slug}
      title={labels.newRole}
    >
      <div className={styles.drawerBody} ref={anchor}>
        <ol aria-label={labels.stepsLabel} className={styles.stepList}>
          {STEPS.map((key, index) => (
            <li
              aria-current={index === step ? 'step' : undefined}
              className={`${styles.step} ${index === step ? styles.stepCurrent : ''}`}
              key={key}
            >
              {labels[key]}
            </li>
          ))}
        </ol>
        <p className={styles.hint}>
          {format(labels.stepOf, { current: step + 1, total: STEPS.length })}
        </p>
        <h3 className={styles.stepHeading} ref={heading} tabIndex={-1}>
          {labels[STEPS[step]]}
        </h3>

        {step === 0 && (
          <NameStep
            {...common}
            clash={clash}
            onSlug={(value) => {
              setSlugEdited(true)
              patch({ slug: value })
            }}
          />
        )}
        {step === 1 && (
          <StartFromStep draft={draft} labels={labels} onStart={start} roles={roles} />
        )}
        {step === 2 && <PermissionsStep {...common} />}
        {step === 3 && <FieldsGlobalsStep {...common} />}
        {step === 4 && <ReviewStep {...common} error={error} />}

        <div className={styles.footer}>
          <button className={styles.quickButton} onClick={close} type="button">
            {labels.cancel}
          </button>
          {step > 0 && (
            <button className={styles.quickButton} onClick={() => setStep(step - 1)} type="button">
              {labels.back}
            </button>
          )}
          {last ? (
            <button
              className={styles.quickButton}
              disabled={saving}
              onClick={() => void create()}
              type="button"
            >
              {labels.createRole}
            </button>
          ) : (
            <button
              className={styles.quickButton}
              disabled={!canAdvance}
              onClick={() => setStep(step + 1)}
              type="button"
            >
              {labels.next}
            </button>
          )}
        </div>
      </div>
    </Drawer>
  )
}
