import type { PayloadRequest } from 'payload'

import type { NormalizedOptions } from '../options.js'

import { optionsOf, populatedUser } from './resolve.js'

/**
 * Whether the signed-in user may manage roles. `manageRoles` sees the user with populated roles,
 * so it works for apps whose users collection loads roles as ids.
 */
export const canManageRoles = async (
  req: PayloadRequest,
  opts: NormalizedOptions = optionsOf(req),
): Promise<boolean> => opts.manageRoles(await populatedUser(req, opts))

/** Whether the signed-in user is a super admin, evaluated on populated roles. */
export const isSuperAdmin = async (
  req: PayloadRequest,
  opts: NormalizedOptions = optionsOf(req),
): Promise<boolean> => opts.superAdmin(await populatedUser(req, opts))
