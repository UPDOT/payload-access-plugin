import type { APIRequestContext, Page } from '@playwright/test'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

import { devUser } from './helpers/credentials.js'

const authorPassword = 'e2e-author-password'
const authorEmail = 'e2e-author@example.com'
const legacySlug = 'e2e-legacy'
const authorSeed = { collections: { posts: { create: 'all', read: 'own', update: 'own' } } }

type Doc = { id: number | string; slug?: string }

const login = async (request: APIRequestContext, email: string, password: string) => {
  const response = await request.post('/api/users/login', { data: { email, password } })
  expect(response.ok()).toBe(true)
}

const roleBySlug = async (request: APIRequestContext, slug: string): Promise<Doc | undefined> => {
  const response = await request.get(`/api/roles?where[slug][equals]=${slug}&limit=1`)
  expect(response.ok()).toBe(true)
  return ((await response.json()) as { docs: Doc[] }).docs[0]
}

/** Puts the data the tests rely on in place and resets what they change. */
const prepare = async (request: APIRequestContext) => {
  await login(request, devUser.email, devUser.password)

  const author = await roleBySlug(request, 'author')
  expect(author).toBeDefined()
  const reset = await request.patch(`/api/roles/${author!.id}`, {
    data: { permissions: authorSeed },
  })
  expect(reset.ok()).toBe(true)

  const legacy = {
    name: 'E2E legacy',
    slug: legacySlug,
    permissions: {
      collections: { 'old-collection': { read: 'all' }, posts: { 'retired-action': 'all' } },
    },
  }
  const existingLegacy = await roleBySlug(request, legacySlug)
  const written = existingLegacy
    ? await request.patch(`/api/roles/${existingLegacy.id}`, {
        data: { permissions: legacy.permissions },
      })
    : await request.post('/api/roles', { data: legacy })
  expect(written.ok()).toBe(true)

  const existing = await request.get(`/api/users?where[email][equals]=${authorEmail}&limit=1`)
  const users = ((await existing.json()) as { docs: Doc[] }).docs
  if (users.length === 0) {
    const created = await request.post('/api/users', {
      data: { email: authorEmail, password: authorPassword, roles: [author!.id] },
    })
    expect(created.ok()).toBe(true)
  }
}

const signIn = async (page: Page, email: string, password: string) => {
  await login(page.request, email, password)
}

test.describe.configure({ mode: 'serial' })

test('the admin login page loads', async ({ page }) => {
  await page.goto('/admin')

  await expect(page.locator('#field-email')).toBeVisible()
})

test.describe('the access matrix', () => {
  test.beforeEach(async ({ page, request }) => {
    await prepare(request)
    await signIn(page, devUser.email, devUser.password)
    await page.goto('/admin/access')
    await expect(page.getByRole('heading', { name: 'Access', level: 1 })).toBeVisible()
  })

  test('shows a column per role, a group per target, and locked cells', async ({ page }) => {
    const table = page.getByRole('table')
    for (const name of ['Admin', 'Editor', 'Author']) {
      await expect(table.getByRole('columnheader', { name: new RegExp(`^${name}`) })).toBeVisible()
    }
    await expect(table.getByRole('rowheader', { name: /^orders \(/ })).toBeVisible()
    await expect(table.getByRole('rowheader', { name: /^posts \(/ })).toBeVisible()

    const lockedPublish = page.getByRole('button', { name: /^Author · posts · Publish/ })
    await expect(lockedPublish).toBeDisabled()
    await expect(lockedPublish).toHaveText('locked')
    await expect(lockedPublish).toHaveAccessibleDescription('Locked by the app')

    const adminCell = page.getByRole('button', { name: /^Admin · orders · Read/ })
    await expect(adminCell).toBeDisabled()
    await expect(adminCell).toHaveAccessibleDescription('This role is locked')
  })

  test('cycles a cell none, all, own, then saves and persists', async ({ page }) => {
    const cell = () => page.getByRole('button', { name: /^Author · orders · Read/ })
    await expect(cell()).toHaveText('none')
    await cell().click()
    await expect(cell()).toHaveText('all')
    await cell().click()
    await expect(cell()).toHaveText('own')

    const save = page.getByRole('button', { name: 'Save changes (1)' })
    await expect(save).toBeVisible()
    await save.click()
    await expect(page.getByRole('button', { name: 'Save changes (0)' })).toBeDisabled()

    await page.reload()
    await expect(cell()).toHaveText('own')
  })

  test('never offers own on a global', async ({ page }) => {
    const cell = page.getByRole('button', { name: /^Author · settings · Read/ })
    await cell.click()
    await expect(cell).toHaveText('all')
    await cell.click()
    await expect(cell).toHaveText('none')
  })

  test('hides rows where every role is the same with "Show only differences"', async ({ page }) => {
    const sameEverywhere = page.getByRole('rowheader', { name: 'Delete' }).first()
    await expect(sameEverywhere).toBeVisible()
    await expect(page.getByRole('rowheader', { name: /^orders \(/ })).toBeVisible()

    await page.getByRole('checkbox', { name: 'Show only differences' }).check()

    await expect(page.getByRole('rowheader', { name: /^orders \(/ })).toHaveCount(0)
    await expect(page.getByRole('rowheader', { name: /^posts \(/ })).toBeVisible()
  })

  test('filters by role', async ({ page }) => {
    await page.getByRole('checkbox', { name: 'Editor' }).uncheck()
    await expect(page.getByRole('columnheader', { name: /^Editor/ })).toHaveCount(0)
    await expect(page.getByRole('columnheader', { name: /^Author/ })).toBeVisible()
  })

  test('marks targets that are no longer in the app', async ({ page }) => {
    await expect(page.getByRole('rowheader', { name: /old-collection/ })).toContainText(
      'No longer in the app',
    )
    await expect(page.getByRole('rowheader', { name: /posts · retired-action/ })).toContainText(
      'No longer in the app',
    )
  })

  test('has no accessibility violations', async ({ page }) => {
    const results = await new AxeBuilder({ page }).include('[data-access-screen]').analyze()
    expect(results.violations).toEqual([])
  })
})

test.describe('a user who cannot manage roles', () => {
  test.beforeEach(async ({ page, request }) => {
    await prepare(request)
    await signIn(page, authorEmail, authorPassword)
  })

  test('has no Access nav link and sees the no-access message', async ({ page }) => {
    await page.goto('/admin')
    await expect(page.locator('nav, aside').first()).toBeVisible()
    await expect(page.getByRole('link', { name: 'Access' })).toHaveCount(0)

    await page.goto('/admin/access')
    await expect(page.getByText("You don't have access to this page.")).toBeVisible()
  })
})

test('a super admin sees the Access nav link', async ({ page, request }) => {
  await prepare(request)
  await signIn(page, devUser.email, devUser.password)
  await page.goto('/admin')
  const link = page.getByRole('link', { name: 'Access' })
  await expect(link).toBeVisible()
  await expect(
    page.locator('.nav-group', { hasText: 'Security' }).getByRole('link', { name: 'Access' }),
  ).toBeVisible()
})
