import type { Config } from 'payload'

import type { AccessPluginOptions } from './types.js'

export type { AccessPluginOptions, CustomAction, Lock, RoleSeed } from './types.js'

export const accessPlugin =
  (_options: AccessPluginOptions = {}) =>
  (config: Config): Config =>
    config
