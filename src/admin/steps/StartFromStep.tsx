'use client'
import { useId } from 'react'

import type { StepProps } from './types.js'

import { format } from '../../i18n.js'
import styles from '../styles.module.css'

type Props = {
  onStart: (start: string) => void
  roles: { id: number | string; name: string }[]
} & Pick<StepProps, 'draft' | 'labels'>

export const StartFromStep = ({ draft, labels, onStart, roles }: Props) => {
  const group = useId()
  const options = [
    { hint: labels.startBlankHint, label: labels.startBlank, value: 'blank' },
    ...roles.map((role) => ({
      hint: labels.startCopyHint,
      label: format(labels.startCopy, { name: role.name }),
      value: `copy:${role.id}`,
    })),
    { hint: labels.startReadOnlyHint, label: labels.startReadOnly, value: 'readonly' },
  ]
  return (
    <fieldset className={styles.options}>
      <legend className={styles.hint}>{labels.stepStart}</legend>
      {options.map((option) => (
        <label className={styles.option} key={option.value}>
          <input
            aria-label={option.label}
            checked={draft.start === option.value}
            name={group}
            onChange={() => onStart(option.value)}
            type="radio"
            value={option.value}
          />
          <span>
            {option.label}
            <span className={styles.hint}> {option.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
