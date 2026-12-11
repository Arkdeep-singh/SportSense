import { test as base, expect, type Page } from '@playwright/test'

export const API = 'http://localhost:8000/api/v1'

/**
 * Fetch the same endpoint the page uses, so assertions compare the UI with real backend data.
 * Analytics endpoints require sign-in, so this sends the shared test account's ID token (global-setup).
 */
export async function apiJson<T>(path: string): Promise<T> {
  const token = process.env.E2E_ID_TOKEN
  const res = await fetch(API + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
  if (!res.ok) throw new Error(`${path} -> ${res.status}`)
  return (await res.json()) as T
}

/** Sign in through the real login form (sessions live in sessionStorage, so once per page/tab). */
export async function signIn(page: Page, path = '/login') {
  const email = process.env.E2E_EMAIL
  const password = process.env.E2E_PASSWORD
  if (!email || !password) throw new Error('shared test account missing: global-setup did not run')
  await page.goto(path)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/** `test` whose `page` is already signed in as the shared test account (every platform page requires sign-in). */
export const test = base.extend({
  page: async ({ page }, use) => {
    await signIn(page)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('League overview')
    await use(page)
  },
})

/** `test` for signed-out visitors (landing page, auth screens, access control). */
export const publicTest = base

/** Fail the test on any browser error or failed API call that the test did not expect. */
export function watchErrors(page: Page, allow: RegExp[] = []): () => void {
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !allow.some((a) => a.test(m.text()))) problems.push(`console: ${m.text()}`)
  })
  page.on('response', (r) => {
    if (r.url().includes('/api/v1/') && r.status() >= 400 && !allow.some((a) => a.test(r.url()))) {
      problems.push(`${r.status()} ${r.url()}`)
    }
  })
  return () => expect(problems, problems.join('\n')).toEqual([])
}

export function fmt1(v: number): string {
  return v.toFixed(1)
}

export function pct1(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}
