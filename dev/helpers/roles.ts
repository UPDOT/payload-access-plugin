/** True when the user holds a role with this slug. Roles may be ids or populated documents. */
export const hasRoleSlug = (user: unknown, slug: string): boolean => {
  const roles = (user as { roles?: unknown[] } | null | undefined)?.roles
  if (!Array.isArray(roles)) {
    return false
  }
  return roles.some(
    (role) =>
      typeof role === 'object' && role !== null && (role as { slug?: unknown }).slug === slug,
  )
}
