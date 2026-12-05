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
  return (
    <>
      <div className={styles.field}>
        <label htmlFor={`${id}-name`}>{labels.name}</label>
        <input
          id={`${id}-name`}
          onChange={(event) => onChange({ name: event.target.value })}
          required
          type="text"
          value={draft.name}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-slug`}>{labels.slug}</label>
        <input
          aria-describedby={`${id}-slug-hint`}
          aria-invalid={clash}
          id={`${id}-slug`}
          onChange={(event) => onSlug(event.target.value)}
          required
          type="text"
          value={draft.slug}
        />
        <p className={clash ? styles.error : styles.hint} id={`${id}-slug-hint`}>
          {clash ? labels.slugClash : labels.slugHint}
        </p>
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-description`}>{labels.description}</label>
        <textarea
          id={`${id}-description`}
          onChange={(event) => onChange({ description: event.target.value })}
          rows={3}
          value={draft.description}
        />
      </div>
    </>
  )
}
