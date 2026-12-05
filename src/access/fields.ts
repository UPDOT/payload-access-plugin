import type { Field, FieldAccess } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { fieldRule } from '../core/merge.js'
import { mapFields } from '../options.js'
import { getPermissions } from './resolve.js'

/** The app's own field access, ANDed with the role rule. No app function means allowed. */
const guard =
  (
    app: FieldAccess | undefined,
    slug: string,
    path: string,
    blocks: (rule: 'hidden' | 'readOnly') => boolean,
    opts: NormalizedOptions,
  ): FieldAccess =>
  async (args) => {
    if (app && !(await app(args))) {
      return false
    }
    const resolved = await getPermissions(args.req, opts)
    if (resolved.superAdmin) {
      return true
    }
    const rule = fieldRule(resolved, slug, path)
    return !(rule && blocks(rule))
  }

/** Never wrapped: the owner field and the users roles field are the plugin's own. */
const reserved = (slug: string, path: string, opts: NormalizedOptions): boolean =>
  (Object.hasOwn(opts.ownership, slug) && opts.ownership[slug] === path) ||
  (opts.usersSlugs.includes(slug) && path === 'roles')

/**
 * Wraps `access.read` (hidden is false) and `access.create` / `access.update` (hidden or
 * readOnly is false) on each governed field path, each ANDed with the app's own function.
 */
export const wrapFields = (
  fields: Field[],
  slug: string,
  opts: NormalizedOptions,
  prefix = '',
): Field[] => {
  const governed = Object.hasOwn(opts.targets.fields, slug) ? opts.targets.fields[slug] : undefined
  if (!governed?.length) {
    return fields
  }
  return mapFields(fields, prefix, (field, path) => {
    if (!governed.includes(path) || reserved(slug, path, opts)) {
      return
    }
    const app = (field as { access?: Record<string, FieldAccess | undefined> }).access ?? {}
    return {
      ...field,
      access: {
        ...app,
        create: guard(app.create, slug, path, () => true, opts),
        read: guard(app.read, slug, path, (rule) => rule === 'hidden', opts),
        update: guard(app.update, slug, path, () => true, opts),
      },
    } as Field
  })
}
