import { expect, type Page } from '@playwright/test'
import { API, publicTest as test, signIn, watchErrors } from './helpers'

/**
 * Access control: the landing page and auth screens are public, every platform page requires sign-in.
 * Runs as a signed-out visitor and then as the shared verified test account (global-setup).
 */

const SIGN_IN_MESSAGE = 'Please sign in to access SportSense.'

/** Every protected page and the heading it shows once signed in. */
const PROTECTED: [string, string | RegExp | { text: string }][] = [
  ['/dashboard', 'League overview'],
  ['/players', 'Players'],
  ['/players/203999', 'Nikola Jokić'],
  ['/teams', 'Teams'],
  ['/teams/1610612760', /Oklahoma City Thunder/],
  ['/matches', 'Matches'],
  ['/matches/0022400147', { text: 'Quarter-by-quarter field-goal scoring' }], // match detail has no h1
  ['/compare?ids=203999,201939', 'Player comparison'],
  ['/shots?type=player&id=201939', 'Shot analysis'],
  ['/insights', 'Statistical insights'],
  ['/predictions', 'Performance predictions'],
  ['/data', 'Data sources & methods'],
  ['/account', /E2E Viewer|sportsense-e2e/],
  ['/account/comparisons', 'Saved comparisons'],
  ['/for-you', /For you/],
]

/**
 * Records whether any part of the platform shell was ever attached to the DOM and which API calls were
 * made, from the very first script, so a brief flash of protected content would be caught.
 */
async function watchShell(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __shellSeen?: boolean }
    w.__shellSeen = false
    const check = () => {
      if (document.querySelector('aside, nav[aria-label="Main"], select[aria-label="Season"]')) w.__shellSeen = true
    }
    new MutationObserver(check).observe(document, { childList: true, subtree: true })
  })
  const calls: string[] = []
  page.on('request', (r) => { if (r.url().startsWith(API)) calls.push(new URL(r.url()).pathname.replace('/api/v1', '')) })
  return {
    shellSeen: () => page.evaluate(() => (window as unknown as { __shellSeen?: boolean }).__shellSeen === true),
    /** Analytics requests (anything but the public endpoints and the account bootstrap). */
    analyticsCalls: () => calls.filter((p) => !/^\/(seasons|public\/|health)/.test(p)),
  }
}

async function expectLoginRedirect(page: Page, next: string) {
  await expect(page).toHaveURL(new RegExp(`/login\\?next=${encodeURIComponent(next).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
  await expect(page.getByText(SIGN_IN_MESSAGE)).toBeVisible()
}

test.describe('signed-out visitors', () => {
  test('1. landing page is public and only reads the public overview', async ({ page }) => {
    const check = watchErrors(page)
    const w = await watchShell(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Aim\s*Higher/i)
    await expect(page.getByText('Model scorecard')).toBeVisible()
    await expect(page).toHaveURL(/\/$/)
    expect(w.analyticsCalls()).toEqual([])
    expect(await w.shellSeen()).toBe(false)
    check()
  })

  test('2. clicking Dashboard / Analytics / Teams redirects to sign in', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('contentinfo').getByRole('link', { name: 'Dashboard' }).click()
    await expectLoginRedirect(page, '/dashboard')

    await page.goto('/')
    await page.getByRole('navigation', { name: 'Landing' }).getByRole('link', { name: 'Analytics' }).click()
    await expectLoginRedirect(page, '/dashboard')

    await page.goto('/')
    await page.getByRole('navigation', { name: 'Landing' }).getByRole('link', { name: 'Teams' }).click()
    await expectLoginRedirect(page, '/teams')

    await page.goto('/')
    await page.getByRole('link', { name: /Watch demo/i }).click()
    await expectLoginRedirect(page, '/dashboard')
  })

  test('3-4. direct URLs never render protected content or call analytics APIs', async ({ page }) => {
    const w = await watchShell(page)
    for (const [path] of PROTECTED) {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login\?next=/)
      await expect(page.getByText(SIGN_IN_MESSAGE)).toBeVisible()
      expect(new URL(page.url()).searchParams.get('next')).toBe(path)
    }
    await page.goto('/no-such-page')
    await expectLoginRedirect(page, '/no-such-page')
    expect(await w.shellSeen(), 'platform shell rendered for a signed-out visitor').toBe(false)
    expect(w.analyticsCalls()).toEqual([])
  })

  test('5. Get Started and Sign In open the auth screens', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('banner').getByRole('link', { name: 'Get Started' }).click()
    await expect(page).toHaveURL(/\/register$/)
    await expect(page.getByRole('button', { name: 'Create account' })).toBeVisible()
    await page.goto('/')
    await page.getByRole('banner').getByRole('link', { name: 'Sign In' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByText(SIGN_IN_MESSAGE)).toHaveCount(0) // message only when a page was requested
    for (const path of ['/forgot-password', '/register']) {
      await page.goto(path)
      await expect(page).toHaveURL(new RegExp(`${path}$`))
    }
  })

  test('the analytics API itself rejects requests without a valid token', async () => {
    for (const path of ['/dashboard/summary?season=2024-25', '/players?season=2024-25', '/ml/models', '/meta/dataset']) {
      const res = await fetch(API + path)
      expect(res.status, path).toBe(401)
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe('auth_required')
    }
    const forged = await fetch(API + '/dashboard/summary?season=2024-25', { headers: { Authorization: 'Bearer not-a-token' } })
    expect(forged.status).toBe(401)
    expect((await fetch(API + '/public/overview')).status).toBe(200)
  })
})

test.describe('signed-in account', () => {
  test('6-10. sign in, every protected page, refresh, logout, destination restored', async ({ page }) => {
    test.setTimeout(150_000)
    const check = watchErrors(page)

    // 10. the requested destination (with its query) is restored after signing in
    await page.goto('/predictions?player=203999')
    await expectLoginRedirect(page, '/predictions?player=203999')
    await signIn(page, page.url().replace(/^https?:\/\/[^/]+/, ''))
    await expect(page).toHaveURL(/\/predictions\?player=203999$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Performance predictions')

    // 7. every protected page opens
    for (const [path, heading] of PROTECTED) {
      await page.goto(path)
      await expect(page, path).not.toHaveURL(/\/login/)
      if (typeof heading === 'object' && 'text' in heading) await expect(page.getByText(heading.text), path).toBeVisible()
      else await expect(page.getByRole('heading', { level: 1 }).first(), path).toHaveText(heading)
    }
    await page.goto('/shot-analysis')
    await expect(page).toHaveURL(/\/shots$/)

    // 8. a refresh keeps the session (sessionStorage persistence)
    await page.goto('/teams')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Teams')
    await expect(page).toHaveURL(/\/teams$/)

    // 9. after logout protected URLs redirect again
    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto('/predictions')
    await expectLoginRedirect(page, '/predictions')
    check()
  })
})
