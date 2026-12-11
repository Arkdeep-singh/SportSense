import { expect } from '@playwright/test'
import { apiJson, test, watchErrors } from './helpers'

type Metrics = { mae: number; rmse: number; r2: number }
type Models = { status: string; models: { target: string; metrics: Metrics; comparison: unknown[] }[] }
type Leaders = { leaders: { player_id: number; name: string; team: string }[] }
type Next = { predictions: Record<string, { value: number; low: number; high: number }> }
type History = { n_games: number; summary: Record<string, { mae: number }> }

test.describe('predictions page (trained models)', () => {
  test('shows real evaluation metrics, projections and out-of-sample history from the API', async ({ page }) => {
    const check = watchErrors(page)
    const models = await apiJson<Models>('/ml/models')
    test.skip(models.status !== 'ready', 'no trained model published')
    await page.goto('/predictions')
    await expect(page.getByText('status: ready')).toBeVisible()
    for (const m of models.models) {
      await expect(page.getByText(m.metrics.mae.toFixed(2), { exact: true }).first()).toBeVisible()
      await expect(page.getByText(m.metrics.r2.toFixed(3), { exact: true }).first()).toBeVisible()
    }
    await expect(page.getByRole('row')).toHaveCount(1 + models.models[0].comparison.length) // comparison table

    const leaders = await apiJson<Leaders>('/dashboard/leaders?season=2024-25&stat=pts&limit=6')
    const star = leaders.leaders[0]
    const opp = star.team === 'BOS' ? 'NYK' : 'BOS'
    const next = await apiJson<Next>(`/ml/predictions/${star.player_id}/next?opponent=${opp}&venue=home&rest_days=2`)
    const hist = await apiJson<History>(`/ml/predictions/${star.player_id}?season=2024-25`)
    await page.getByRole('button', { name: star.name }).click()
    await expect(page).toHaveURL(new RegExp(`player=${star.player_id}`))
    for (const t of ['pts', 'reb', 'ast']) {
      const p = next.predictions[t]
      await expect(page.getByText(`80% range ${p.low.toFixed(1)}–${p.high.toFixed(1)}`)).toBeVisible()
    }
    await expect(page.getByText(next.predictions.pts.value.toFixed(1), { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Exact linear contributions').first()).toBeVisible()
    await expect(page.getByText(String(hist.n_games), { exact: true })).toBeVisible()
    await expect(page.getByText(hist.summary.pts.mae.toFixed(2), { exact: true })).toBeVisible()

    // changing the scenario requests a new projection from the model
    const req = page.waitForRequest((r) => r.url().includes(`/ml/predictions/${star.player_id}/next`) && r.url().includes('venue=away') && r.url().includes('rest_days=1'))
    await page.getByLabel('Venue').selectOption('away')
    await page.getByLabel('Rest').selectOption('1')
    await req
    check()
  })

  test('training seasons have no out-of-sample history', async ({ page }) => {
    const models = await apiJson<Models>('/ml/models')
    test.skip(models.status !== 'ready', 'no trained model published')
    await page.goto('/predictions?player=203999')
    await page.getByRole('combobox', { name: 'Season', exact: true }).selectOption('2023-24')
    await expect(page.getByText(/Out-of-sample prediction history exists only for 2024-25/)).toBeVisible()
    await page.getByRole('button', { name: 'Switch to 2024-25' }).click()
    await expect(page.getByText('Prediction history (out-of-sample)')).toBeVisible()
  })
})
