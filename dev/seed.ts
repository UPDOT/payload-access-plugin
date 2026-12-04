import type { Payload } from 'payload'

import { devRoleSeeds } from './accessOptions.js'
import { devUser } from './helpers/credentials.js'

/** The dev user is a super admin, so the admin role exists before the plugin seeds the rest. */
const ensureAdminRole = async (payload: Payload) => {
  const adminSeed = devRoleSeeds.find((role) => role.slug === 'admin')
  if (!adminSeed) {
    return undefined
  }
  const existing = await payload.find({
    collection: 'roles',
    limit: 1,
    where: { slug: { equals: 'admin' } },
  })
  if (existing.docs[0]) {
    return existing.docs[0].id
  }
  const created = await payload.create({ collection: 'roles', data: adminSeed })
  return created.id
}

export const seed = async (payload: Payload) => {
  const { totalDocs } = await payload.count({
    collection: 'users',
    where: {
      email: {
        equals: devUser.email,
      },
    },
  })

  if (!totalDocs) {
    const adminId = await ensureAdminRole(payload)
    await payload.create({
      collection: 'users',
      data: { ...devUser, roles: adminId ? [adminId] : [] },
    })
  }
}
