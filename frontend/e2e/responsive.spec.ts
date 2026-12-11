import { expect } from '@playwright/test'
import { publicTest, test, watchErrors } from './helpers'

const PUBLIC_PAGES = ['/', '/login', '/register', '/forgot-password']
const PAGES = ['/dashboard', '/players', '/players/203999', '/teams', '/teams/1610612760', '/matches', '/matches/0022401229',
  '/compare?ids=203999,1628983', '/shots?type=player&id=201939', '/insights', '/predictions', '/data']

publicTest.describe('mobile layout (public pages)', () => {
  for (const path of PUBLIC_PAGES) {
    publicTest(`no horizontal overflow on ${path}`, async ({ page }) => {
      const check = watchErrors(page)
      await page.goto(path, { waitUntil: 'networkidle' })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(1)
      check()
    })
  }

  publicTest('landing menu opens on phones', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Open menu' }).click()
    await page.getByRole('navigation', { name: 'Landing mobile' }).getByRole('link', { name: 'About' }).click()
    await expect(page.getByRole('heading', { name: /Built on real data/ })).toBeInViewport()
  })
})

test.describe('mobile layout (signed in)', () => {
  for (const path of PAGES) {
    test(`no horizontal overflow on ${path}`, async ({ page }) => {
      const check = watchErrors(page)
      await page.goto(path, { waitUntil: 'networkidle' })
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow).toBeLessThanOrEqual(1)
      check()
    })
  }

  test('drawer navigation works on phones', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByRole('button', { name: 'Open menu' }).click()
    const drawer = page.getByRole('dialog', { name: 'Navigation' })
    await drawer.getByRole('link', { name: 'Matches' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Matches')
    await expect(drawer).toBeHidden()
  })
})
