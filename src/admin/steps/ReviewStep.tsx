'use client'
import { useId } from 'react'

import type { StepProps } from './types.js'

import { format } from '../../i18n.js'
import { applicableLocks, grantsOf, lockedValue } from '../model.js'
import styles from '../styles.module.css'

const actionLabel = (schema: StepProps['schema'], slug: string, action: string) =>
  schema.targets[slug]?.actions.find((a) => a.name === action)?.label ?? action

type Props = { error?: string } & StepProps

export const ReviewStep = ({ draft, error, labels, schema }: Props) => {
  const id = useId()
  const targetLabel = (slug: string) => schema.targets[slug]?.label ?? slug
  const grants = grantsOf(draft.permissions, schema).filter(
    (grant) => lockedValue(schema.locks, draft.slug, grant.slug, grant.action) === undefined,
  )
  const locks = applicableLocks(schema.locks, draft.slug)
  const lockValue = { allow: labels.all, deny: labels.none, own: labels.own }
  return (
    <div className={styles.review}>
      <p>
        <strong>{draft.name}</strong> ({draft.slug})
        {draft.description && <span className={styles.hint}> {draft.description}</span>}
      </p>
      <h4 id={`${id}-grants`}>{labels.grantsHeading}</h4>
      {grants.length === 0 ? (
        <p>{labels.noGrants}</p>
      ) : (
        <ul aria-labelledby={`${id}-grants`}>
          {grants.map((grant) => (
            <li key={`${grant.kind}:${grant.slug}:${grant.action}`}>
              {format(labels.grantLine, {
                action: actionLabel(schema, grant.slug, grant.action),
                target: targetLabel(grant.slug),
                value: grant.value,
              })}
            </li>
          ))}
        </ul>
      )}
      {locks.length > 0 && (
        <>
          <h4 id={`${id}-locks`}>{labels.locksHeading}</h4>
          <p className={styles.hint}>{labels.locksIntro}</p>
          <ul aria-labelledby={`${id}-locks`}>
            {locks.map((lock, index) => (
              <li key={`${lock.target}:${lock.action}:${index}`}>
                {format(labels.lockLine, {
                  action: lock.action,
                  target: lock.target === '*' ? labels.allTargets : targetLabel(lock.target),
                  value: lockValue[lock.value],
                })}
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
