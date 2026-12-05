import { describe, expect, test } from 'vitest'

import { defaultTranslations, format, translations } from './i18n.js'

describe('translations', () => {
  test('returns the English defaults', () => {
    expect(translations()).toEqual(defaultTranslations)
  })

  test('overrides win and leave the other strings alone', () => {
    const t = translations({ noAccess: 'Nope', title: 'Permissions' })
    expect(t.noAccess).toBe('Nope')
    expect(t.title).toBe('Permissions')
    expect(t.locked).toBe(defaultTranslations.locked)
  })

  test('the change line comes from the translation', () => {
    const t = translations({ changeLine: '{role}: {action} {from} -> {to}' })
    expect(
      format(t.changeLine, { action: 'Read', from: 'none', role: 'A', target: 'x', to: 'all' }),
    ).toBe('A: Read none -> all')
  })
})
