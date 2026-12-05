'use client'
import styles from './styles.module.css'

export type CellProps = {
  action: string
  /** Whether `own` is a possible value for this target. */
  canOwn?: boolean
  changed: boolean
  /** Short text shown when the cell cannot be edited ("locked"), and its reason. */
  disabledLabel?: string
  disabledReason?: string
  id: string
  onCycle: () => void
  roleName: string
  targetLabel: string
  /** A scope (none, all, own) or a field rule (inherit, hidden, readOnly). */
  value: string
  valueLabels: Record<string, string>
}

export const MatrixCell = ({
  id,
  action,
  changed,
  disabledLabel,
  disabledReason,
  onCycle,
  roleName,
  targetLabel,
  value,
  valueLabels,
}: CellProps) => {
  const label = `${roleName} · ${targetLabel} · ${action}: ${valueLabels[value]}${
    disabledReason ? ` (${disabledReason})` : ''
  }`
  if (disabledReason) {
    return (
      <span title={disabledReason}>
        <button
          aria-describedby={`${id}-reason`}
          aria-label={label}
          className={`${styles.cell} ${styles.locked}`}
          disabled
          type="button"
        >
          {disabledLabel}
        </button>
        <span className={styles.reason} id={`${id}-reason`}>
          {disabledReason}
        </span>
      </span>
    )
  }
  return (
    <button
      aria-label={label}
      className={[
        styles.cell,
        value === 'all' ? styles.all : '',
        value === 'own' ? styles.own : '',
        value === 'hidden' ? styles.hiddenRule : '',
        value === 'readOnly' ? styles.readOnlyRule : '',
        changed ? styles.changed : '',
      ].join(' ')}
      onClick={onCycle}
      type="button"
    >
      {valueLabels[value]}
    </button>
  )
}
