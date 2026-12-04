import { expect, test } from '@playwright/test'

test('the admin login page loads', async ({ page }) => {
  await page.goto('/admin')

  await expect(page.locator('#field-email')).toBeVisible()
})
