import type { Payload } from 'payload'

import config from '@payload-config'
import { getPayload } from 'payload'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import { stopTestDb } from './payload.config.js'

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.destroy()
  await stopTestDb()
})

describe('dev app', () => {
  test('the dev app boots with the plugin', () => {
    expect(payload.collections.posts).toBeDefined()
  })
})
