/** True when the user holds a role with this slug. Needs populated role documents: an id carries no slug, so ids return false. */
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
