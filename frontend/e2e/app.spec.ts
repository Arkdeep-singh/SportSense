import { expect } from '@playwright/test'
import { apiJson, fmt1, pct1, publicTest, test, watchErrors } from './helpers'

/* Minimal response shapes used for cross-checking (full types live in src/types/api.ts). */
type Leaders = { leaders: Record<string, { leaders: { name: string; value: number }[] }>; summary: { games: number } }
type PlayerSeason = { player_name: string; gp: number; per_game: { pts: number; reb: number; ast: number }; totals_fg_pct: number }
type Page<T> = { items: T[]; total: number }
type Game = { home: { abbreviation: string; pts: number }; away: { abbreviation: string; pts: number }; neutral_site: boolean; top_performers: { name: string }[] }
type Shots = { grid: { a: number }[]; totals: { fga: number; fgm: number } }
type Insights = { insights: { title: string }[] }

const JOKIC = 203999
const CURRY = 201939

type Overview = { dataset: { games: number; seasons: string[] }; scoring_leaders: { leaders: { name: string }[] } }

publicTest.describe('landing page', () => {
  publicTest('is public, shows live dataset numbers and links into the product', async ({ page }) => {
    const check = watchErrors(page)
    const { dataset: meta } = await apiJson<Overview>('/public/overview')
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Aim\s*Higher/i)
    const strip = page.getByLabel('Dataset at a glance')
    await expect(strip.getByText(meta.games.toLocaleString('en-US'), { exact: true })).toBeVisible()
    await expect(strip.getByText(String(meta.seasons.length), { exact: true })).toBeVisible()

    const nav = page.getByRole('banner')
    await nav.getByRole('link', { name: 'Get Started' }).click()
    await expect(page).toHaveURL(/\/register$/)
    await page.goto('/')
    await nav.getByRole('link', { name: 'Sign In' }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/')
    await page.getByRole('link', { name: /Watch demo/i }).click()
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/) // the platform requires sign-in
    check()
  })

  publicTest('section links scroll and live panels read the public overview', async ({ page }) => {
    const check = watchErrors(page)
    const { scoring_leaders: leaders } = await apiJson<Overview>('/public/overview')
    await page.goto('/')
    await page.getByRole('navigation', { name: 'Landing' }).getByRole('link', { name: 'Features' }).click()
    await expect(page.getByRole('heading', { name: /Everything you need/ })).toBeInViewport()
    await expect(page).toHaveURL(/#features$/)
    await expect(page.getByRole('link', { name: new RegExp(leaders.leaders[0].name) }).first()).toBeVisible()
    await expect(page.getByText('Model scorecard')).toBeVisible()
    check()
  })
})

test.describe('navigation', () => {
  test('every sidebar link opens its page', async ({ page }) => {
    const check = watchErrors(page)
    await page.goto('/dashboard')
    const nav = page.getByRole('navigation', { name: 'Main' })
    const targets: [string, RegExp][] = [
      ['Players', /^Players$/], ['Teams', /^Teams$/], ['Matches', /^Matches$/], ['Compare', /Player comparison/],
      ['Shot Analysis', /Shot analysis/], ['Insights', /Statistical insights/], ['Predictions', /Performance predictions/],
      ['Dashboard', /League overview/],
    ]
    for (const [link, heading] of targets) {
      await nav.getByRole('link', { name: link }).click()
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading)
    }
    await page.getByRole('link', { name: 'Data sources & methods' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Data sources & methods')
    check()
  })

  test('header search navigates to a player', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByRole('combobox', { name: 'Search players' }).first().fill('jokic')
    await page.getByRole('option', { name: /Nikola Jokić/ }).click()
    await expect(page).toHaveURL(new RegExp(`/players/${JOKIC}$`))
    await expect(page.getByRole('heading', { name: 'Nikola Jokić' })).toBeVisible()
  })

  test('unknown route shows not-found state', async ({ page }) => {
    await page.goto('/no-such-page')
    await expect(page.getByText('Page not found')).toBeVisible()
  })

  test('sidebar collapses and remembers its state', async ({ page }) => {
    await page.goto('/dashboard')
    await page.getByRole('button', { name: 'Collapse sidebar' }).click()
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible()
    await page.getByRole('button', { name: 'Expand sidebar' }).click()
  })
})

test.describe('dashboard', () => {
  test('shows leaders and totals from the API, and follows the season selector', async ({ page }) => {
    const check = watchErrors(page)
    const d25 = await apiJson<Leaders>('/dashboard/summary?season=2024-25&limit=10')
    await page.goto('/dashboard')
    await expect(page.getByText(d25.leaders.pts.leaders[0].name).first()).toBeVisible()
    await expect(page.getByText(d25.summary.games.toLocaleString('en-US'), { exact: true })).toBeVisible()

    const d24 = await apiJson<Leaders>('/dashboard/summary?season=2023-24&limit=10')
    await page.getByRole('combobox', { name: 'Season' }).selectOption('2023-24')
    await expect(page.getByText('NBA regular season 2023-24')).toBeVisible()
    const firstScorer = d24.leaders.pts.leaders[0]
    await expect(page.getByRole('link', { name: new RegExp(`${firstScorer.name}.*${fmt1(firstScorer.value)}`) }).first()).toBeVisible()
    // charts are drawn from the response: 30 net-rating bars
    await expect(page.locator('.recharts-bar-rectangle')).toHaveCount(30)
    await page.getByRole('combobox', { name: 'Season' }).selectOption('2024-25')
    check()
  })
})

test.describe('players', () => {
  test('team filter, sorting and API pagination', async ({ page }) => {
    const check = watchErrors(page)
    const api = await apiJson<Page<{ name: string }>>('/players?season=2024-25&team=BOS&sort=reb&order=desc&page_size=25')
    await page.goto('/players')
    await page.getByLabel('Team').selectOption('BOS')
    await page.getByRole('button', { name: 'REB' }).click()
    await expect(page.getByRole('row').nth(1)).toContainText(api.items[0].name)
    await expect(page.getByText(`1–${Math.min(25, api.total)} of ${api.total}`)).toBeVisible()
    await expect(page).toHaveURL(/team=BOS/)

    await page.getByLabel('Team').selectOption('')
    const all = await apiJson<Page<{ name: string }>>('/players?season=2024-25&sort=reb&order=desc&page=2&page_size=25')
    await page.getByRole('button', { name: 'Next page' }).click()
    await expect(page.getByText(`26–50 of ${all.total}`)).toBeVisible()
    await expect(page.getByRole('row').nth(1)).toContainText(all.items[0].name)
    check()
  })

  test('name filter and empty state', async ({ page }) => {
    await page.goto('/players')
    await page.getByLabel('Filter players by name').fill('curry')
    await expect(page.getByRole('row', { name: /Stephen Curry/ })).toBeVisible()
    await page.getByLabel('Filter players by name').fill('zzzz-no-player')
    await expect(page.getByText('No players match these filters')).toBeVisible()
  })

  test('player detail matches the season API and trend controls refetch', async ({ page }) => {
    const check = watchErrors(page)
    const s = await apiJson<PlayerSeason>(`/players/${JOKIC}/season?season=2024-25`)
    await page.goto(`/players/${JOKIC}`)
    await expect(page.getByRole('heading', { name: s.player_name })).toBeVisible()
    for (const v of [s.per_game.pts, s.per_game.reb, s.per_game.ast]) await expect(page.getByText(fmt1(v), { exact: true }).first()).toBeVisible()
    await expect(page.getByText(pct1(s.totals_fg_pct), { exact: true }).first()).toBeVisible()
    await expect(page.getByText(`1–12 of ${s.gp}`)).toBeVisible()

    const trendReq = page.waitForRequest((r) => r.url().includes('/trends') && r.url().includes('stat=ast') && r.url().includes('window=10'))
    await page.getByLabel('Stat').selectOption('ast')
    await page.getByLabel('Window').selectOption('10')
    await trendReq
    await expect(page.locator('.recharts-line-curve').first()).toBeVisible()
    await page.getByRole('button', { name: /Elite/ }).first().click()
    await expect(page.getByText('Evidence', { exact: true })).toBeVisible()
    check()
  })

  test('unknown player shows an error state from the API', async ({ page }) => {
    watchErrors(page, [/players\/1(\?|$)/, /404/])
    await page.goto('/players/1')
    await expect(page.getByText('Player 1 not found')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  })
})

test.describe('teams and matches', () => {
  test('standings, rankings and team detail', async ({ page }) => {
    const check = watchErrors(page)
    await page.goto('/teams')
    await expect(page.getByRole('row', { name: /Oklahoma City Thunder/ })).toContainText('68')
    await page.getByRole('tab', { name: 'Rankings' }).click()
    await expect(page.getByRole('heading', { name: 'League rankings' })).toBeVisible()
    await page.getByRole('tab', { name: 'Directory' }).click()
    await page.getByRole('link', { name: /Oklahoma City Thunder/ }).click()
    await expect(page.getByRole('heading', { name: 'Oklahoma City Thunder' })).toBeVisible()
    await expect(page.getByText('68-14').first()).toBeVisible()
    await expect(page.getByRole('row', { name: /Shai Gilgeous-Alexander/ })).toBeVisible()
    await expect(page.locator('.recharts-bar-rectangle')).toHaveCount(82) // one margin bar per game
    const neutral = await apiJson<Page<{ game_id: string; opponent: string }>>('/teams/1610612760/games?season=2024-25&venue=neutral')
    await page.getByRole('tab', { name: 'Neutral' }).click()
    await expect(page.getByText(`1–${neutral.total} of ${neutral.total}`)).toBeVisible() // NBA Cup semifinal in Las Vegas
    await expect(page.getByRole('row', { name: new RegExp(neutral.items[0].opponent) })).toContainText('Neutral')
    check()
  })

  test('match list filters and match detail', async ({ page }) => {
    const check = watchErrors(page)
    const list = await apiJson<Page<{ game_id: string }>>('/games?season=2024-25&team=MIA&date_from=2024-11-01&date_to=2024-11-05&order=desc')
    await page.goto('/matches')
    await page.getByLabel('Team').selectOption('MIA')
    await page.getByLabel('From', { exact: true }).fill('2024-11-01')
    await page.getByLabel('To', { exact: true }).fill('2024-11-05')
    await expect(page.locator('main li a[href^="/matches/"]')).toHaveCount(list.total)
    await expect(page.getByText('Neutral site')).toBeVisible() // Mexico City game

    const g = await apiJson<Game>('/games/0022400147')
    await page.locator('a[href="/matches/0022400147"]').click()
    await expect(page.getByText(String(g.home.pts), { exact: true }).first()).toBeVisible()
    await expect(page.getByText(String(g.away.pts), { exact: true }).first()).toBeVisible()
    await expect(page.getByText(g.top_performers[0].name).first()).toBeVisible()
    await expect(page.getByText('Quarter-by-quarter field-goal scoring')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Q4' }).first()).toBeVisible()
    check()
  })
})

test.describe('comparison, shots, insights, predictions', () => {
  test('compare players via search with leaders marked', async ({ page }) => {
    const check = watchErrors(page)
    await page.goto('/compare')
    await expect(page.getByText('Add at least two players to compare')).toBeVisible()
    const search = page.getByRole('combobox', { name: 'Search players' }).nth(1)
    await search.fill('jokic')
    await page.getByRole('option', { name: /Nikola Jokić/ }).click()
    await search.fill('gilgeous')
    await page.getByRole('option', { name: /Shai Gilgeous-Alexander/ }).click()
    await expect(page).toHaveURL(/ids=203999%2C1628983|ids=203999,1628983/)
    await expect(page.locator('.recharts-radar-polygon')).toHaveCount(2)
    await expect(page.getByRole('row', { name: /^Points/ }).getByLabel('Leader')).toHaveCount(1)
    await expect(page.getByRole('row', { name: /^Points/ })).toContainText('32.7')
    await page.getByRole('button', { name: 'Remove Nikola Jokić' }).click()
    await expect(page.getByText('Add one more player')).toBeVisible()
    check()
  })

  test('shot chart cells come from the API grid', async ({ page }) => {
    const check = watchErrors(page)
    const shots = await apiJson<Shots>(`/shots/players/${CURRY}?season=2024-25`)
    await page.goto(`/shots?type=player&id=${CURRY}`)
    const court = page.getByRole('img', { name: 'Shot frequency by court location' })
    await expect(court.locator('rect[rx="2"]')).toHaveCount(shots.grid.length)
    await expect(page.getByText(`${shots.totals.fgm}/${shots.totals.fga.toLocaleString('en-US')}`)).toBeVisible()
    await page.getByRole('tab', { name: 'FG% vs league' }).click()
    const eff = page.getByRole('img', { name: /Field goal percentage vs league/ })
    await expect(eff.locator('rect[rx="2"]')).toHaveCount(shots.grid.filter((c) => c.a >= 3).length)
    await page.getByRole('tab', { name: 'Team' }).click()
    await page.getByLabel('Team').selectOption({ label: 'Golden State Warriors' })
    await expect(page.getByText('Showing')).toContainText('Golden State Warriors')
    check()
  })

  test('insights render backend output with evidence', async ({ page }) => {
    const check = watchErrors(page)
    const league = await apiJson<Insights>('/insights/league?season=2024-25')
    await page.goto('/insights')
    for (const i of league.insights) await expect(page.getByText(i.title)).toBeVisible()
    await page.getByRole('button', { name: new RegExp(league.insights[0].title) }).click()
    await expect(page.getByText('Evidence', { exact: true })).toBeVisible()
    await page.getByRole('tab', { name: 'Team' }).click()
    await expect(page.getByText('Choose a team to generate insights')).toBeVisible()
    check()
  })

  test('predictions page reports real model status and never invents output', async ({ page }) => {
    const status = await apiJson<{ status: string }>('/ml/models')
    watchErrors(page, [/ml\/predictions/, /404/])
    await page.goto('/predictions')
    await expect(page.getByText(`status: ${status.status}`)).toBeVisible()
    if (status.status === 'not_trained') {
      await expect(page.getByText('Model not trained yet')).toBeVisible() // only when untrained
      await page.getByRole('combobox', { name: 'Search players' }).nth(1).fill('curry')
      await page.getByRole('option', { name: /Stephen Curry/ }).click()
      await expect(page.getByText('No prediction for Stephen Curry')).toBeVisible()
    }
  })

  test('data sources page shows provenance', async ({ page }) => {
    await page.goto('/data')
    await expect(page.getByText('NBA Stats (stats.nba.com) via nba_api')).toBeVisible()
    await expect(page.getByText('ShotChartDetail')).toBeVisible()
    await expect(page.getByText('passed')).toBeVisible()
  })
})
