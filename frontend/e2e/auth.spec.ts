import { expect, test, type Page } from '@playwright/test'
import { admin, firebaseConfigured as configured } from './admin'
import { apiJson } from './helpers'

/**
 * Full authentication flow against the real Firebase project and backend.
 * A disposable account (sportsense-e2e+<random>@example.com) is registered through the UI and
 * deleted at the end. Email links are obtained from the Firebase Admin SDK (tests/e2e_admin.py)
 * because the test cannot read a mailbox; they are opened in the app's /auth/action handler.
 * Skipped when frontend/.env has no Firebase web config.
 */
const email = `sportsense-e2e+${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.com`
let password = `Hoops${Math.random().toString(36).slice(2, 8)}9`
const JOKIC = 203999
const CURRY = 201939

test.describe.serial('authentication flow', () => {
  test.skip(!configured, 'frontend/.env with Firebase web config is required')
  let page: Page

  test.beforeAll(async ({ browser }) => { page = await browser.newPage() })
  test.afterAll(async () => {
    await page?.close()
    if (configured) admin('delete', email)
  })

  async function login(pw = password) {
    await page.goto('/login')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password', { exact: true }).fill(pw)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).not.toHaveURL(/\/login/) // wait until signed in and redirected
  }

  test('protected routes redirect signed-out users, analytics included', async () => {
    await page.goto('/account')
    await expect(page).toHaveURL(/\/login\?next=%2Faccount/)
    await page.goto('/for-you')
    await expect(page).toHaveURL(/\/login\?next=%2Ffor-you/)
    await page.goto(`/players/${JOKIC}`)
    await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fplayers%2F${JOKIC}`))
    await expect(page.getByText('Please sign in to access SportSense.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Nikola Jokić' })).toHaveCount(0)
  })

  test('registration validates input and creates an unverified account', async () => {
    await page.goto('/register')
    await page.getByLabel('Display name').fill('E2E Fan')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('short')
    await expect(page.getByRole('button', { name: 'Create account' })).toBeDisabled()
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password').fill(password + 'x')
    await expect(page.getByText('Passwords do not match.')).toBeVisible()
    await page.getByLabel('Confirm password').fill(password)
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page).toHaveURL(/\/verify-email/)
    await expect(page.getByText('Account created. We sent a verification link')).toBeVisible()
    expect(admin('exists', email)).toBe('yes')

    // a signed-in (still unverified) account can open the analytics platform
    await page.goto(`/players/${JOKIC}`)
    await expect(page.getByRole('heading', { name: 'Nikola Jokić' })).toBeVisible()

    // unverified users cannot reach personal features
    await page.goto('/for-you')
    await expect(page).toHaveURL(/\/verify-email/)
    await page.getByRole('button', { name: "I've verified my email" }).click()
    await expect(page.getByText('Not verified yet')).toBeVisible()
  })

  test('duplicate registration is rejected', async ({ browser }) => {
    const p = await browser.newPage()
    await p.goto('/register')
    await p.getByLabel('Display name').fill('Dup')
    await p.getByLabel('Email').fill(email)
    await p.getByLabel('Password', { exact: true }).fill(password)
    await p.getByLabel('Confirm password').fill(password)
    await p.getByRole('button', { name: 'Create account' }).click()
    await expect(p.getByText('An account with this email already exists')).toBeVisible()
    await p.close()
  })

  test('email verification link unlocks personal features', async () => {
    test.setTimeout(240_000) // Firebase throttles a second code for ~1 minute after the app sends one
    const code = admin('verify-code', email)
    await page.goto(`/auth/action?mode=verifyEmail&oobCode=${encodeURIComponent(code)}`)
    await expect(page.getByText('Your email is verified.')).toBeVisible()
    await page.getByRole('link', { name: 'Go to your feed' }).click()
    await expect(page.getByRole('heading', { name: /For you, E2E Fan/ })).toBeVisible()
    await expect(page.getByText('Follow teams or players to build your feed')).toBeVisible()
    // a used code cannot be replayed
    await page.goto(`/auth/action?mode=verifyEmail&oobCode=${encodeURIComponent(code)}`)
    await expect(page.getByText(/invalid or has already been used|expired/)).toBeVisible()
  })

  test('favourites and personalised insights', async () => {
    await page.goto(`/players/${CURRY}`)
    await page.getByRole('button', { name: 'Follow Stephen Curry' }).click()
    await expect(page.getByRole('button', { name: 'Unfollow Stephen Curry' })).toHaveAttribute('aria-pressed', 'true')
    await page.goto('/teams/1610612760')
    await page.getByRole('button', { name: 'Follow Oklahoma City Thunder' }).click()
    await expect(page.getByRole('button', { name: 'Unfollow Oklahoma City Thunder' })).toBeVisible()

    await page.goto('/dashboard')
    await expect(page.getByText('Following')).toBeVisible()
    await expect(page.getByRole('link', { name: /Stephen Curry/ }).first()).toBeVisible()

    const ins = await apiJson<{ insights: { title: string }[] }>(`/insights/teams/1610612760?season=2024-25`)
    await page.goto('/for-you')
    await expect(page.getByRole('link', { name: 'Oklahoma City Thunder' })).toBeVisible()
    await expect(page.getByText(ins.insights[0].title).first()).toBeVisible()
  })

  test('save, list, open and delete a comparison', async () => {
    await page.goto(`/compare?ids=${JOKIC},${CURRY}`)
    await page.getByRole('button', { name: 'Save comparison' }).click()
    await page.getByLabel('Comparison name').fill('E2E MVP check')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('link', { name: /Saved as “E2E MVP check”/ })).toBeVisible()
    await page.goto('/account/comparisons')
    await expect(page.getByText('E2E MVP check')).toBeVisible()
    await expect(page.getByText('Nikola Jokić · Stephen Curry')).toBeVisible()
    await page.getByRole('button', { name: 'Open' }).click()
    await expect(page).toHaveURL(new RegExp(`/compare\\?ids=${JOKIC}%2C${CURRY}|/compare\\?ids=${JOKIC},${CURRY}`))
    await page.goto('/account/comparisons')
    await page.getByRole('button', { name: 'Delete E2E MVP check' }).click()
    await page.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(page.getByText('No saved comparisons yet')).toBeVisible()
  })

  test('profile update persists in Firestore', async () => {
    await page.goto('/account')
    await page.getByLabel('Display name').fill('E2E Coach')
    await page.getByLabel('Default season').selectOption('2023-24')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByText('Profile saved.')).toBeVisible()
    await page.reload()
    await expect(page.getByLabel('Display name')).toHaveValue('E2E Coach')
    await expect(page.getByLabel('Default season')).toHaveValue('2023-24')
  })

  test('logout, invalid credentials and login with redirect', async () => {
    await page.getByRole('button', { name: 'Account menu' }).click()
    await page.getByRole('menuitem', { name: 'Sign out' }).click()
    await expect(page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible()
    await page.goto('/account')
    await expect(page).toHaveURL(/\/login\?next=%2Faccount/)
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Password', { exact: true }).fill('Wrong-password-1')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Incorrect email or password.')).toBeVisible()
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page).toHaveURL(/\/account$/)
    // default season from the profile is applied on sign-in
    await expect(page.getByRole('combobox', { name: 'Season', exact: true })).toHaveValue('2023-24')
  })

  test('password reset with an emailed code', async ({ browser }) => {
    test.setTimeout(240_000)
    const p = await browser.newPage()
    await p.goto('/forgot-password')
    await p.getByLabel('Email').fill(email)
    await p.getByRole('button', { name: 'Send reset link' }).click()
    await expect(p.getByText(/If an account exists for/)).toBeVisible()
    const code = admin('reset-code', email)
    await p.goto(`/auth/action?mode=resetPassword&oobCode=${encodeURIComponent(code)}`)
    await expect(p.getByText(`For ${email}`)).toBeVisible()
    const newPassword = `Court${Math.random().toString(36).slice(2, 8)}7`
    await p.getByLabel('New password').fill(newPassword)
    await p.getByRole('button', { name: 'Update password' }).click()
    await expect(p.getByText('Password updated. Sign in with your new password.')).toBeVisible()
    password = newPassword
    await p.close()
  })

  test('sign out of all devices revokes existing sessions', async ({ browser }) => {
    // the password reset already invalidated the old session; sign in fresh on two "devices"
    await login()
    await expect(page).not.toHaveURL(/\/login/)
    const other = await browser.newPage()
    await other.goto('/login')
    await other.getByLabel('Email').fill(email)
    await other.getByLabel('Password', { exact: true }).fill(password)
    await other.getByRole('button', { name: 'Sign in' }).click()
    await expect(other).not.toHaveURL(/\/login/) // signed in and redirected
    await other.goto('/account')
    await expect(other.getByRole('heading', { name: 'Security' })).toBeVisible()

    await page.waitForTimeout(1200) // revocation has one-second granularity
    await other.getByRole('button', { name: 'Sign out everywhere' }).click()
    await other.getByRole('button', { name: 'Confirm sign out everywhere' }).click()
    await expect(other).toHaveURL(/\/login/)
    await expect(other.getByText('You were signed out on all devices.')).toBeVisible()

    // the first device's token is now rejected by the backend -> signed out
    await page.goto('/for-you')
    await expect(page).toHaveURL(/\/login/, { timeout: 20_000 })
    await other.close()
  })

  test('account deletion requires the password and removes everything', async () => {
    await page.waitForTimeout(1200)
    await login()
    await page.goto('/account')
    await page.getByRole('button', { name: 'Delete account' }).click()
    await page.getByLabel('Confirm your password').fill('Wrong-password-1')
    await page.getByLabel('Type "DELETE" to confirm').fill('DELETE')
    await page.getByRole('button', { name: 'Permanently delete' }).click()
    await expect(page.getByText('Incorrect email or password.')).toBeVisible()
    await page.getByLabel('Confirm your password').fill(password)
    await page.getByRole('button', { name: 'Permanently delete' }).click()
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByText('Your account and data were deleted.')).toBeVisible()
    expect(admin('exists', email)).toBe('no')
  })
})
