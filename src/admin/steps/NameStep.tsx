'use client'
import { useId } from 'react'

import type { StepProps } from './types.js'

import styles from '../styles.module.css'

type Props = {
  clash: boolean
  onSlug: (slug: string) => void
} & StepProps

export const NameStep = ({ clash, draft, labels, onChange, onSlug }: Props) => {
  const id = useId()
  const empty = draft.name.trim() !== '' && draft.slug === ''
  return (
    <>
      <label className={styles.field}>
        <span>{labels.name}</span>
        <input
          aria-label={labels.name}
          onChange={(event) => onChange({ name: event.target.value })}
          required
          type="text"
          value={draft.name}
        />
      </label>
      <div className={styles.field}>
        <label className={styles.field}>
          <span>{labels.slug}</span>
          <input
            aria-describedby={`${id}-slug-hint`}
            aria-invalid={clash || empty}
            aria-label={labels.slug}
            onChange={(event) => onSlug(event.target.value)}
            required
            type="text"
            value={draft.slug}
          />
        </label>
        <p className={clash || empty ? styles.error : styles.hint} id={`${id}-slug-hint`}>
          {clash ? labels.slugClash : empty ? labels.slugEmpty : labels.slugHint}
        </p>
      </div>
      <label className={styles.field}>
        <span>{labels.description}</span>
        <textarea
          aria-label={labels.description}
          onChange={(event) => onChange({ description: event.target.value })}
          rows={3}
          value={draft.description}
        />
      </label>
    </>
  )
}
