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

const supportEmail = 'e2e-support@example.com'
const supportPassword = 'e2e-support-password'

/** Removes the roles and users the wizard tests create, users first (a role in use can't go). */
const removeWizardData = async (request: APIRequestContext) => {
  await login(request, devUser.email, devUser.password)
  const users = await request.get(`/api/users?where[email][equals]=${supportEmail}&limit=1`)
  for (const user of ((await users.json()) as { docs: Doc[] }).docs) {
    await request.delete(`/api/users/${user.id}`)
  }
  for (const slug of ['support-agent', 'race-role']) {
    const role = await roleBySlug(request, slug)
    if (role) {
      await request.delete(`/api/roles/${role.id}`)
    }
  }
}

test.describe('the new-role wizard', () => {
  test.beforeEach(async ({ page, request }) => {
    await prepare(request)
    await removeWizardData(request)
    await signIn(page, devUser.email, devUser.password)
    await page.goto('/admin/access')
    await expect(page.getByRole('heading', { name: 'Access', level: 1 })).toBeVisible()
    await page.getByRole('button', { name: 'New role' }).click()
  })

  test.afterAll(async ({ request }) => {
    await removeWizardData(request)
  })

  const drawer = (page: Page) => page.getByRole('dialog', { name: 'New role' })
  const next = (page: Page) => drawer(page).getByRole('button', { name: 'Next' })

  test('creates a role from Read-only, and the new column appears filled and focused', async ({
    page,
    request,
  }) => {
    const dialog = drawer(page)
    await expect(dialog.getByRole('heading', { name: 'Name', level: 3 })).toBeVisible()
    await dialog.getByLabel('Name', { exact: true }).fill('Support agent')
    await expect(dialog.getByLabel('Slug')).toHaveValue('support-agent')
    await next(page).click()

    await expect(dialog.getByRole('heading', { name: 'Start from', level: 3 })).toBeVisible()
    await dialog.getByRole('radio', { name: 'Read-only' }).check()
    await next(page).click()

    await expect(dialog.getByRole('heading', { name: 'Permissions', level: 3 })).toBeVisible()
    await expect(
      dialog.getByRole('button', { name: /^Support agent · orders · Read: all/ }),
    ).toBeVisible()
    await dialog.getByRole('button', { name: /^Support agent · orders · Update/ }).click()
    await next(page).click()

    await expect(dialog.getByRole('heading', { name: 'Fields & globals', level: 3 })).toBeVisible()
    await next(page).click()

    await expect(dialog.getByRole('heading', { name: 'Review', level: 3 })).toBeVisible()
    await expect(dialog.getByText('orders · Read: all')).toBeVisible()
    await expect(dialog.getByText('orders · Update: all')).toBeVisible()
    await expect(dialog.getByText(/will not apply/).first()).toBeVisible()
    await dialog.getByRole('button', { name: 'Create role' }).click()

    await expect(page.getByRole('dialog')).toHaveCount(0)
    const header = page.getByRole('columnheader', { name: /^Support agent/ })
    await expect(header).toBeVisible()
    await expect(header).toBeFocused()
    await expect(
      page.getByRole('button', { name: /^Support agent · orders · Read: all/ }),
    ).toBeVisible()
    await expect(
      page.getByRole('button', { name: /^Support agent · orders · Update: all/ }),
    ).toBeVisible()

    // The new column can be edited and saved without a reload.
    await page.getByRole('button', { name: /^Support agent · orders · Create/ }).click()
    await page.getByRole('button', { name: 'Save changes (1)' }).click()
    await expect(page.getByRole('button', { name: 'Save changes (0)' })).toBeDisabled()
    await expect(page.getByText(/was changed by someone else/)).toHaveCount(0)

    // A user with the role can update an order and cannot delete it.
    const role = await roleBySlug(request, 'support-agent')
    const created = await request.post('/api/users', {
      data: { email: supportEmail, password: supportPassword, roles: [role!.id] },
    })
    expect(created.ok()).toBe(true)
    const order = await request.post('/api/orders', { data: { status: 'new', total: 1 } })
    const orderId = ((await order.json()) as { doc: Doc }).doc.id
    await login(request, supportEmail, supportPassword)
    const updated = await request.patch(`/api/orders/${orderId}`, { data: { status: 'paid' } })
    expect(updated.ok()).toBe(true)
    const deleted = await request.delete(`/api/orders/${orderId}`)
    expect(deleted.ok()).toBe(false)
  })

  test('Back keeps what was entered', async ({ page }) => {
    const dialog = drawer(page)
    await dialog.getByLabel('Name', { exact: true }).fill('Support agent')
    await dialog.getByLabel('Description').fill('Answers tickets')
    await next(page).click()
    await dialog.getByRole('radio', { name: 'Read-only' }).check()
    await next(page).click()
    await dialog.getByRole('button', { name: /^Support agent · orders · Update/ }).click()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await dialog.getByRole('button', { name: 'Back' }).click()
    await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue('Support agent')
    await expect(dialog.getByLabel('Description')).toHaveValue('Answers tickets')
    await next(page).click()
    await expect(dialog.getByRole('radio', { name: 'Read-only' })).toBeChecked()
    await next(page).click()
    await expect(
      dialog.getByRole('button', { name: /^Support agent · orders · Update: all/ }),
    ).toBeVisible()
  })

  test('catches a slug that already exists', async ({ page }) => {
    const dialog = drawer(page)
    await dialog.getByLabel('Name', { exact: true }).fill('Author')
    await expect(dialog.getByText('A role with this slug already exists.')).toBeVisible()
    await expect(next(page)).toBeDisabled()
    await dialog.getByLabel('Slug').fill('author-two')
    await expect(dialog.getByText('A role with this slug already exists.')).toHaveCount(0)
    await expect(next(page)).toBeEnabled()
  })

  test('maps the server unique error to the same message', async ({ page, request }) => {
    const dialog = drawer(page)
    await dialog.getByLabel('Name', { exact: true }).fill('Race role')
    await request.post('/api/roles', { data: { name: 'Race role', slug: 'race-role' } })
    for (let i = 0; i < 4; i += 1) {
      await next(page).click()
    }
    await dialog.getByRole('button', { name: 'Create role' }).click()
    await expect(dialog.getByRole('alert')).toHaveText('A role with this slug already exists.')
  })

  test('closes with Escape and has no accessibility violations', async ({ page }) => {
    const dialog = drawer(page)
    await expect(dialog).toBeVisible()
    const results = await new AxeBuilder({ page }).include('dialog').analyze()
    expect(results.violations).toEqual([])
    await dialog.getByLabel('Name', { exact: true }).fill('Support agent')
    await next(page).click()
    await next(page).click()
    const again = await new AxeBuilder({ page }).include('dialog').analyze()
    expect(again.violations).toEqual([])
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })

  test('copies another role', async ({ page }) => {
    const dialog = drawer(page)
    await dialog.getByLabel('Name', { exact: true }).fill('Support agent')
    await next(page).click()
    await dialog.getByRole('radio', { name: 'Copy "Editor"' }).check()
    await next(page).click()
    await expect(
      dialog.getByRole('button', { name: /^Support agent · posts · Update: all/ }),
    ).toBeVisible()
    await dialog.getByRole('button', { name: 'Clear row: posts' }).click()
    await expect(
      dialog.getByRole('button', { name: /^Support agent · posts · Update: none/ }),
    ).toBeVisible()
    await dialog.getByRole('button', { name: 'Allow all view' }).click()
    await expect(
      dialog.getByRole('button', { name: /^Support agent · orders · Read: all/ }),
    ).toBeVisible()
  })
})

test.describe('the role edit view', () => {
  test.beforeEach(async ({ page, request }) => {
    await prepare(request)
    await signIn(page, devUser.email, devUser.password)
  })

  test('shows the role grid, saves a change, and locks the app-locked role', async ({
    page,
    request,
  }) => {
    const author = await roleBySlug(request, 'author')
    await page.goto(`/admin/collections/roles/${author!.id}`)
    const cell = page.getByRole('button', { name: /^Author · orders · Read/ })
    await expect(cell).toHaveText('none')
    await cell.click()
    await expect(cell).toHaveText('all')
    await page.getByRole('button', { name: 'Save', exact: true }).first().click()
    await expect(page.getByText('Updated successfully')).toBeVisible()
    const saved = await request.get(`/api/roles/${author!.id}`)
    const doc = (await saved.json()) as { permissions: { collections: Record<string, unknown> } }
    expect(doc.permissions.collections.orders).toEqual({ read: 'all' })
    expect(doc.permissions.collections.posts).toEqual(authorSeed.collections.posts)

    const admin = await roleBySlug(request, 'admin')
    await page.goto(`/admin/collections/roles/${admin!.id}`)
    await expect(page.getByRole('button', { name: /^Admin · orders · Read/ })).toBeDisabled()
  })
})

test.describe('the role edit view for a user who cannot manage roles', () => {
  test('shows a notice and the stored JSON, not the grid', async ({ page, request }) => {
    await prepare(request)
    const author = await roleBySlug(request, 'author')
    await signIn(page, authorEmail, authorPassword)
    await page.goto(`/admin/collections/roles/${author!.id}`)
    await expect(page.getByText("You can't edit permissions.")).toBeVisible()
    await expect(page.locator('pre')).toContainText('"posts"')
    await expect(page.getByRole('button', { name: /^Author · orders · Read/ })).toHaveCount(0)
  })
})
