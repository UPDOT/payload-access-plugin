import type { Where } from 'payload'

import { describe, expect, it } from 'vitest'

import { combineAccess } from './combine.js'

const whereA: Where = { createdBy: { equals: 1 } }
const whereB: Where = { title: { equals: 'x' } }

describe('combineAccess', () => {
  it('true and true is true', () => {
    expect(combineAccess(true, true)).toBe(true)
  })

  it('true and false is false, either way round', () => {
    expect(combineAccess(true, false)).toBe(false)
    expect(combineAccess(false, true)).toBe(false)
  })

  it('a where with true keeps the where', () => {
    expect(combineAccess(whereA, true)).toEqual(whereA)
    expect(combineAccess(true, whereA)).toEqual(whereA)
  })

  it('two wheres are joined with and', () => {
    expect(combineAccess(whereA, whereB)).toEqual({ and: [whereA, whereB] })
  })

  it('false with a where is false', () => {
    expect(combineAccess(false, whereB)).toBe(false)
    expect(combineAccess(whereA, false)).toBe(false)
  })

  it('treats null and undefined app results as a refusal', () => {
    expect(combineAccess(null as never, whereB)).toBe(false)
    expect(combineAccess(undefined as never, true)).toBe(false)
    expect(combineAccess(whereA, undefined as never)).toBe(false)
  })
})
