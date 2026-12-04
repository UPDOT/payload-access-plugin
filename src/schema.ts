import type { KnownTargets } from './core/types.js'

const scopes = new Set(['all', 'none', 'own'])
const fieldRules = new Set(['hidden', 'readOnly'])

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const checkScopes = (kind: 'collections' | 'globals', value: unknown): string | true => {
  if (value === undefined) {
    return true
  }
  if (!isObject(value)) {
    return `${kind} must be an object.`
  }
  for (const [slug, actions] of Object.entries(value)) {
    if (!isObject(actions)) {
      return `${kind}.${slug} must be an object.`
    }
    for (const [action, scope] of Object.entries(actions)) {
      if (typeof scope !== 'string' || !scopes.has(scope)) {
        return `Unknown scope "${String(scope)}" at ${kind}.${slug}.${action}. Use none, all or own.`
      }
    }
  }
  return true
}

const checkFields = (value: unknown): string | true => {
  if (value === undefined) {
    return true
  }
  if (!isObject(value)) {
    return 'fields must be an object.'
  }
  for (const [slug, rules] of Object.entries(value)) {
    if (!isObject(rules)) {
      return `fields.${slug} must be an object.`
    }
    for (const [path, rule] of Object.entries(rules)) {
      if (typeof rule !== 'string' || !fieldRules.has(rule)) {
        return `Unknown field rule "${String(rule)}" at fields.${slug}.${path}. Use hidden or readOnly.`
      }
    }
  }
  return true
}

/**
 * Validates stored role permissions JSON. Only malformed values are rejected: targets, actions
 * and fields that no longer exist are accepted, because the core prunes them at decide time.
 */
export const validatePermissions = (value: unknown, _targets: KnownTargets): string | true => {
  if (value === undefined || value === null) {
    return true
  }
  if (!isObject(value)) {
    return 'Permissions must be an object.'
  }
  const first = checkScopes('collections', value.collections)
  if (first !== true) {
    return first
  }
  const second = checkScopes('globals', value.globals)
  if (second !== true) {
    return second
  }
  const third = checkFields(value.fields)
  if (third !== true) {
    return third
  }
  const { custom } = value
  if (
    custom !== undefined &&
    !(Array.isArray(custom) && custom.every((c) => typeof c === 'string'))
  ) {
    return 'custom must be an array of strings.'
  }
  return true
}
