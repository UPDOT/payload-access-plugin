/** Every string the access screen shows. Override any of them with the `i18n` plugin option. */
export type Translations = {
  all: string
  allGroups: string
  allowAllView: string
  allTargets: string
  back: string
  cancel: string
  changeLine: string
  changesSummary: string
  clearRow: string
  clearRowFor: string
  collectionsGroup: string
  conflict: string
  created: string
  createFailed: string
  createRole: string
  description: string
  discard: string
  fieldsHeading: string
  filterDifferences: string
  filterGroup: string
  filterRoles: string
  globalsGroup: string
  grantLine: string
  grantsHeading: string
  hidden: string
  inherit: string
  loading: string
  locked: string
  lockedByApp: string
  lockedRole: string
  lockLine: string
  locksHeading: string
  locksIntro: string
  name: string
  newRole: string
  next: string
  noAccess: string
  noEditAccess: string
  noGrants: string
  noLongerInApp: string
  none: string
  own: string
  permission: string
  readOnlyRule: string
  rolePermissions: string
  saveChanges: string
  saved: string
  saveFailed: string
  slug: string
  slugClash: string
  slugEmpty: string
  slugHint: string
  startBlank: string
  startBlankHint: string
  startCopy: string
  startCopyHint: string
  startReadOnly: string
  startReadOnlyHint: string
  stepFields: string
  stepName: string
  stepOf: string
  stepPermissions: string
  stepReview: string
  stepsLabel: string
  stepStart: string
  subtitle: string
  title: string
}

export const defaultTranslations: Translations = {
  name: 'Name',
  slug: 'Slug',
  all: 'all',
  allGroups: 'All groups',
  allowAllView: 'Allow all view',
  allTargets: 'every target',
  back: 'Back',
  cancel: 'Cancel',
  changeLine: '{role} · {target} · {action}: {from} to {to}',
  changesSummary: 'Unsaved changes',
  clearRow: 'Clear row',
  clearRowFor: 'Clear row: {target}',
  collectionsGroup: 'Collections',
  conflict:
    '{name} was changed by someone else. Reload the page to see their changes; your edits to it are kept here.',
  created: 'Created {name}.',
  createFailed: 'Could not create the role: {message}',
  createRole: 'Create role',
  description: 'Description',
  discard: 'Discard changes',
  fieldsHeading: '{target} fields',
  filterDifferences: 'Show only differences',
  filterGroup: 'Group',
  filterRoles: 'Roles',
  globalsGroup: 'Globals',
  grantLine: '{target} · {action}: {value}',
  grantsHeading: 'Grants',
  hidden: 'hidden',
  inherit: 'inherit',
  loading: 'Loading...',
  locked: 'locked',
  lockedByApp: 'Locked by the app',
  lockedRole: 'This role is locked',
  lockLine: '{target} · {action}: fixed to {value}. Your choice will not apply.',
  locksHeading: 'Locked by the app',
  locksIntro: 'The app fixes these for this role. Your choices for them will not apply.',
  newRole: 'New role',
  next: 'Next',
  noAccess: "You don't have access to this page.",
  noEditAccess: "You can't edit permissions.",
  noGrants: 'No permissions granted.',
  noLongerInApp: 'No longer in the app',
  none: 'none',
  own: 'own',
  permission: 'Permission',
  readOnlyRule: 'read only',
  rolePermissions: 'Permissions for {name}',
  saveChanges: 'Save changes ({count})',
  saved: 'Saved {count} role(s).',
  saveFailed: 'Could not save {name}: {message}',
  slugClash: 'A role with this slug already exists.',
  slugEmpty: 'The slug needs at least one letter or number. Type one in the slug field.',
  slugHint: 'Fixed once the role is created.',
  startBlank: 'Blank',
  startBlankHint: 'No access until you grant it.',
  startCopy: 'Copy "{name}"',
  startCopyHint: 'Starts with the same permissions.',
  startReadOnly: 'Read-only',
  startReadOnlyHint: 'Read on every collection and global.',
  stepFields: 'Fields & globals',
  stepName: 'Name',
  stepOf: 'Step {current} of {total}',
  stepPermissions: 'Permissions',
  stepReview: 'Review',
  stepsLabel: 'Steps',
  stepStart: 'Start from',
  subtitle: 'What each role may do. Click a cell to change it, then save.',
  title: 'Access',
}

/** The English defaults with the app's `i18n` option merged over them. */
export const translations = (overrides?: Partial<Translations>): Translations => ({
  ...defaultTranslations,
  ...overrides,
})

export const format = (text: string, values: Record<string, number | string>): string =>
  text.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match))
