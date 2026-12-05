/** Every string the access screen shows. Override any of them with the `i18n` plugin option. */
export type Translations = {
  all: string
  allGroups: string
  changeLine: string
  changesSummary: string
  collectionsGroup: string
  conflict: string
  discard: string
  filterDifferences: string
  filterGroup: string
  filterRoles: string
  globalsGroup: string
  locked: string
  lockedByApp: string
  lockedRole: string
  noAccess: string
  noLongerInApp: string
  none: string
  own: string
  permission: string
  saveChanges: string
  saved: string
  saveFailed: string
  subtitle: string
  title: string
}

export const defaultTranslations: Translations = {
  all: 'all',
  allGroups: 'All groups',
  changeLine: '{role} · {target} · {action}: {from} to {to}',
  changesSummary: 'Unsaved changes',
  collectionsGroup: 'Collections',
  conflict:
    '{name} was changed by someone else. Reload the page to see their changes; your edits to it are kept here.',
  discard: 'Discard changes',
  filterDifferences: 'Show only differences',
  filterGroup: 'Group',
  filterRoles: 'Roles',
  globalsGroup: 'Globals',
  locked: 'locked',
  lockedByApp: 'Locked by the app',
  lockedRole: 'This role is locked',
  noAccess: "You don't have access to this page.",
  noLongerInApp: 'No longer in the app',
  none: 'none',
  own: 'own',
  permission: 'Permission',
  saveChanges: 'Save changes ({count})',
  saved: 'Saved {count} role(s).',
  saveFailed: 'Could not save {name}: {message}',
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
