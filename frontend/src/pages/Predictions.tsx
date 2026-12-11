import { Brain, CircleAlert, CircleCheck, FlaskConical, Info } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api } from '../api/endpoints'
import { legendProps } from '../components/charts/Charts'
import { PlayerSearch } from '../components/PlayerSearch'
import { DataTable, type Column } from '../components/ui/DataTable'
import {
  Async, Badge, Card, cx, EmptyState, ErrorState, PageHeader, Segmented, Select, Skeleton, Spinner, StatTile, TeamChip,
} from '../components/ui/primitives'
import { useSeason } from '../context/SeasonContext'
import { useApi } from '../hooks/useApi'
import { axisProps, DIVERGING, gridProps, MUTED, SERIES, tooltipProps } from '../lib/chartTheme'
import { date, int, num, shortDate } from '../lib/format'
import type { MLStatus, ModelComparisonRow, ModelInfo, NextGamePrediction, PredictionHistory } from '../types/api'

type T = 'pts' | 'reb' | 'ast'
const TARGETS: { key: T; label: string }[] = [{ key: 'pts', label: 'Points' }, { key: 'reb', label: 'Rebounds' }, { key: 'ast', label: 'Assists' }]
const ALGO: Record<string, string> = {
  ridge: 'Ridge regression', random_forest: 'Random forest', hist_gradient_boosting: 'Gradient boosting (hist)',
  season_average_baseline: 'Baseline · season average', last10_average_baseline: 'Baseline · last 10 games',
}

/* ------------------------------------------------------------------ model evaluation */
function ModelCards({ st }: { st: MLStatus }) {
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {st.models.map((m) => (
        <Card key={m.model_id} title={`${m.target_label[0].toUpperCase()}${m.target_label.slice(1)} model`}
          subtitle={<>Selected: <b className="text-ink-50">{ALGO[m.algorithm] ?? m.algorithm}</b></>}
          actions={<Badge tone={m.mae_improvement_vs_best_baseline_pct > 0 ? 'good' : 'neutral'}>
            {m.mae_improvement_vs_best_baseline_pct > 0 ? `${m.mae_improvement_vs_best_baseline_pct.toFixed(1)}% better than baseline` : 'Does not beat baseline'}
          </Badge>}>
          <dl className="grid grid-cols-3 gap-3 text-center">
            {([['MAE', m.metrics.mae.toFixed(2)], ['RMSE', m.metrics.rmse.toFixed(2)], ['R²', m.metrics.r2.toFixed(3)]] as const).map(([k, v]) => (
              <div key={k} className="rounded-xl bg-ink-900/60 py-2.5">
                <dt className="text-[11px] uppercase tracking-wider text-ink-400">{k}</dt>
                <dd className="font-display text-xl font-semibold tabular-nums text-ink-50">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-ink-400">
            Best baseline ({ALGO[m.best_baseline.algorithm]?.replace('Baseline · ', '')}): MAE {m.best_baseline.mae.toFixed(2)} ·
            {' '}{Math.round(m.interval.level * 100)}% interval covered {(m.interval.test_coverage * 100).toFixed(1)}% of test games
          </p>
        </Card>
      ))}
    </div>
  )
}

const cmpCols: Column<ModelComparisonRow>[] = [
  { key: 'algo', header: 'Candidate', cell: (r) => <span className="flex items-center gap-2"><span className={cx('font-medium', r.selected ? 'text-ball-300' : 'text-ink-50')}>{ALGO[r.algorithm] ?? r.algorithm}</span>{r.selected && <Badge tone="brand">selected</Badge>}</span> },
  { key: 'vmae', header: 'Val. MAE', align: 'right', cell: (r) => r.validation.mae.toFixed(3), title: 'Chronological validation window inside the training seasons (used for selection)' },
  { key: 'tmae', header: 'Test MAE', align: 'right', cell: (r) => <b className="text-ink-50">{r.test.mae.toFixed(3)}</b> },
  { key: 'rmse', header: 'Test RMSE', align: 'right', cell: (r) => r.test.rmse.toFixed(3), hideBelow: 'sm' },
  { key: 'r2', header: 'Test R²', align: 'right', cell: (r) => r.test.r2.toFixed(3), hideBelow: 'sm' },
  { key: 'bias', header: 'Bias', align: 'right', cell: (r) => (r.test.bias > 0 ? '+' : '') + r.test.bias.toFixed(2), hideBelow: 'md', title: 'Mean of prediction minus actual' },
]

function Evaluation({ st }: { st: MLStatus }) {
  const [target, setTarget] = useState<T>('pts')
  const m = st.models.find((x) => x.target === target) as ModelInfo
  const imp = m.feature_importance.slice(0, 8)
  const maxImp = Math.max(...imp.map((f) => f.mae_increase), 0.001)
  return (
    <div className="grid gap-6 xl:grid-cols-5">
      <Card className="xl:col-span-3" title="Model comparison" subtitle={`Best configuration of each algorithm, refitted on ${m.train_seasons.join(' + ')} and tested on ${m.test_season}. Lower MAE is better.`}
        actions={<Segmented ariaLabel="Target" value={target} onChange={setTarget} options={TARGETS.map((t) => ({ value: t.key, label: t.label }))} />}>
        <DataTable columns={cmpCols} rows={[...m.comparison].sort((a, b) => a.test.mae - b.test.mae)} rowKey={(r) => r.algorithm} dense />
        <p className="mt-3 text-[11px] leading-relaxed text-ink-400">Selection rule: {m.selection_rule}. Selection never looked at the test season; test results are shown for every candidate for transparency.</p>
      </Card>
      <Card className="xl:col-span-2" title="What the model relies on" subtitle={`Permutation importance on ${m.test_season} games: increase in MAE when a feature is shuffled`}>
        {imp.length === 0 ? <EmptyState title="Baseline selected: no learned features" /> : (
          <ul className="space-y-2">
            {imp.map((f) => (
              <li key={f.feature} className="grid grid-cols-[minmax(0,10rem)_1fr_3.5rem] items-center gap-3 text-xs">
                <span className="truncate font-mono text-ink-200" title={f.feature}>{f.feature}</span>
                <span className="h-1.5 overflow-hidden rounded-full bg-ink-800"><span className="block h-full rounded-full bg-ball-500" style={{ width: `${Math.max(2, (f.mae_increase / maxImp) * 100)}%` }} /></span>
                <span className="text-right tabular-nums text-ink-400">+{f.mae_increase.toFixed(3)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function Method({ m }: { m: ModelInfo }) {
  const items: [string, string][] = [
    ['Training seasons', m.train_seasons.join(', ')],
    ['Test season (held out)', m.test_season],
    ['Validation window', `${m.validation.season} from ${date(m.validation.from_date)}`],
    ['Training rows', int(m.counts.train)],
    ['Test rows', `${int(m.counts.test)} (${m.counts.test_players} players)`],
    ['Features', `${m.features.length} · v${m.feature_version}`],
    ['Eligibility', `From a player's ${m.min_prior_games + 1}th game of the season`],
    ['Trained', date(m.trained_at)],
  ]
  return (
    <Card title="Method" actions={<FlaskConical size={16} className="text-ink-400" />}>
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {items.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-ink-800 pb-1.5"><dt className="text-ink-400">{k}</dt><dd className="text-right text-ink-50">{v}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs leading-relaxed text-ink-400">
        Every feature for a game uses only information available before tip-off: the player's earlier games that season, the opponent's earlier games, and the previous season's totals. Rest days and venue are known in advance.
      </p>
    </Card>
  )
}

/* ------------------------------------------------------------------ player projection */
function Projection({ playerId, models, ownTeam }: { playerId: number; models: ModelInfo[]; ownTeam: string | null }) {
  const teams = useApi('teams', api.teams)
  const [opponent, setOpponent] = useState(ownTeam === 'BOS' ? 'NYK' : 'BOS')
  const [venue, setVenue] = useState<'home' | 'away' | 'neutral'>('home')
  const [rest, setRest] = useState('2')
  const [explain, setExplain] = useState<T>('pts')
  const state = useApi(`next:${playerId}:${opponent}:${venue}:${rest}`, () => api.nextGame(playerId, opponent, venue, Number(rest)))

  return (
    <Card title="Next-game projection" subtitle={state.data?.caveat ?? 'Choose the matchup to project.'}
      actions={<>
        <Select label="Opponent" value={opponent} onChange={setOpponent}
          options={(teams.data ?? []).filter((t) => t.abbreviation !== ownTeam).map((t) => ({ value: t.abbreviation, label: t.name }))} />
        <Select label="Venue" value={venue} onChange={setVenue} options={[{ value: 'home', label: 'Home' }, { value: 'away', label: 'Away' }, { value: 'neutral', label: 'Neutral' }]} />
        <Select label="Rest" value={rest} onChange={setRest} options={['1', '2', '3', '4', '5'].map((v) => ({ value: v, label: v === '1' ? '1 day (B2B)' : `${v} days` }))} />
      </>}>
      {state.error ? (
        state.error.code === 'invalid_opponent'
          ? <EmptyState title="That's the player's own team" hint="Choose a different opponent." />
          : <ErrorState error={state.error} onRetry={state.reload} compact />
      ) : !state.data ? <Skeleton className="h-64" /> : <ProjectionBody d={state.data} explain={explain} setExplain={setExplain} models={models} />}
    </Card>
  )
}

function ProjectionBody({ d, explain, setExplain, models }: { d: NextGamePrediction; explain: T; setExplain: (t: T) => void; models: ModelInfo[] }) {
  const e = d.explanations[explain]
  const maxC = Math.max(...(e?.top_contributions.map((c) => Math.abs(c.contribution ?? 0)) ?? [1]), 0.01)
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {TARGETS.map(({ key, label }) => {
          const p = d.predictions[key]
          if (!p) return null
          const mae = models.find((m) => m.target === key)?.metrics.mae
          return (
            <StatTile key={key} accent={key === 'pts'} label={`Projected ${label.toLowerCase()}`} value={p.value.toFixed(1)}
              sub={<>
                <span className="block">{Math.round(p.interval_level * 100)}% range {p.low.toFixed(1)}–{p.high.toFixed(1)}</span>
                <span className="block">Season avg {num(p.baselines.season_average)} · last 10 {num(p.baselines.last10_average)}</span>
                {mae !== undefined && <span className="block">Typical error ±{mae.toFixed(1)} (test MAE)</span>}
              </>} />
          )
        })}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-ink-50">Why this projection</p>
            <Segmented ariaLabel="Explain target" value={explain} onChange={setExplain} options={TARGETS.map((t) => ({ value: t.key, label: t.label }))} />
          </div>
          {e && (
            <>
              <p className="mb-3 text-[11px] text-ink-400">{e.method}{e.average_baseline !== null && <> Average-player baseline: <b className="text-ink-200">{e.average_baseline.toFixed(1)}</b>.</>}</p>
              <ul className="space-y-2">
                {e.top_contributions.map((c) => (
                  <li key={c.feature} className="grid grid-cols-[minmax(0,1fr)_7rem_3.5rem] items-center gap-3 text-xs">
                    <span className="min-w-0"><span className="block truncate text-ink-200">{c.label}</span><span className="text-[10px] text-ink-400">value {num(c.value, 2)}</span></span>
                    <span className="relative h-2 rounded-full bg-ink-800">
                      {c.contribution !== null && (
                        <span className="absolute top-0 h-2 rounded-full" style={{
                          left: c.contribution >= 0 ? '50%' : `${50 - (Math.abs(c.contribution) / maxC) * 50}%`,
                          width: `${(Math.abs(c.contribution) / maxC) * 50}%`,
                          background: c.contribution >= 0 ? DIVERGING.hot : DIVERGING.cold,
                        }} />
                      )}
                      <span className="absolute left-1/2 top-[-2px] h-3 w-px bg-ink-600" />
                    </span>
                    <span className={cx('text-right tabular-nums', (c.contribution ?? 0) >= 0 ? 'text-ball-300' : 'text-info')}>
                      {c.contribution === null ? '—' : `${c.contribution > 0 ? '+' : ''}${c.contribution.toFixed(2)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-ink-50">Recent performance <span className="font-normal text-ink-400">· last {d.recent_games.length} games through {shortDate(d.based_on_games_through)}</span></p>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={d.recent_games.map((g) => ({ ...g, label: shortDate(g.date) }))} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={1}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} interval={0} angle={-35} textAnchor="end" height={42} tick={{ fill: MUTED, fontSize: 10 }} />
              <YAxis {...axisProps} width={32} />
              <Tooltip {...tooltipProps} labelFormatter={(_, p) => {
                const g = p?.[0]?.payload as NextGamePrediction['recent_games'][number] | undefined
                return g ? `${shortDate(g.date)} ${g.home === null ? 'vs' : g.home ? 'vs' : '@'} ${g.opp}` : ''
              }} />
              {TARGETS.map((t, i) => <Bar key={t.key} dataKey={t.key} name={t.label} fill={SERIES[i]} radius={[3, 3, 0, 0]} isAnimationActive={false} />)}
              {d.predictions.pts && <ReferenceLine y={d.predictions.pts.value} stroke={SERIES[0]} strokeDasharray="5 4" label={{ value: `Projected pts ${d.predictions.pts.value}`, fill: MUTED, fontSize: 10, position: 'insideBottomLeft' }} />}
              <Legend {...legendProps} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  )
}

function History({ h, models }: { h: PredictionHistory; models: ModelInfo[] }) {
  const [t, setT] = useState<T>('pts')
  const data = h.games.map((g, i) => ({ n: i + 1, date: g.date, opp: g.opp, actual: g.actual[t], predicted: g.predicted[t] }))
  const s = h.summary[t]
  const overall = models.find((m) => m.target === t)?.metrics.mae
  return (
    <Card title="Prediction history (out-of-sample)" subtitle={h.note}
      actions={<Segmented ariaLabel="History target" value={t} onChange={setT} options={TARGETS.map((x) => ({ value: x.key, label: x.label }))} />}>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Games predicted" value={h.n_games} />
        <StatTile label="Player MAE" value={s.mae.toFixed(2)} sub={overall !== undefined ? `League-wide test MAE ${overall.toFixed(2)}` : undefined} />
        <StatTile label="Avg actual" value={s.mean_actual.toFixed(1)} />
        <StatTile label="Avg predicted" value={s.mean_predicted.toFixed(1)} />
      </div>
      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="n" {...axisProps} tickFormatter={(v) => `G${v}`} minTickGap={24} />
          <YAxis {...axisProps} width={36} />
          <Tooltip {...tooltipProps} labelFormatter={(_, p) => {
            const g = p?.[0]?.payload as (typeof data)[number] | undefined
            return g ? `${shortDate(g.date)} vs ${g.opp}` : ''
          }} formatter={(v, name) => [typeof v === 'number' ? v.toFixed(1) : v, name]} />
          <Line dataKey="actual" name="Actual" stroke={SERIES[1]} strokeWidth={0} dot={{ r: 3, fill: SERIES[1] }} isAnimationActive={false} />
          <Line dataKey="predicted" name="Predicted before the game" stroke={SERIES[0]} strokeWidth={2} dot={false} isAnimationActive={false} />
          <Legend {...legendProps} />
        </LineChart>
      </ResponsiveContainer>
    </Card>
  )
}

function PlayerSection({ playerId, st }: { playerId: number; st: MLStatus }) {
  const { season, setSeason } = useSeason()
  const testSeason = st.models[0].test_season
  const profile = useApi(`player:${playerId}`, () => api.player(playerId))
  const hist = useApi(season === testSeason ? `hist:${playerId}:${season}` : null, () => api.predictionHistory(playerId, testSeason))
  return (
    <div className="space-y-6">
      <Async state={profile} loading={<Skeleton className="h-16" />} compact>
        {(p) => (
          <div className="flex flex-wrap items-center gap-3">
            <TeamChip abbr={p.last_team} size="md" />
            <div>
              <Link to={`/players/${p.player_id}`} className="font-display text-xl font-semibold text-ink-50 hover:text-ball-300">{p.name}</Link>
              <p className="text-xs text-ink-400">{p.position ?? '—'} · {p.last_team ?? '—'}</p>
            </div>
          </div>
        )}
      </Async>
      {profile.data && <Projection playerId={playerId} models={st.models} ownTeam={profile.data.last_team} />}
      {season !== testSeason ? (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-200">
            <span className="flex items-center gap-2"><Info size={16} className="text-info" /> Out-of-sample prediction history exists only for {testSeason}. {season} was used to train the models, so in-sample predictions would not be a fair test.</span>
            <button onClick={() => setSeason(testSeason)} className="rounded-lg bg-cta px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-cta-hover">Switch to {testSeason}</button>
          </div>
        </Card>
      ) : (
        hist.error?.code === 'prediction_not_available'
          ? <Card><EmptyState title="No prediction history for this player" hint={hist.error.message} /></Card>
          : <Async state={hist} loading={<Skeleton className="h-80" />}>{(h) => <History h={h} models={st.models} />}</Async>
      )}
    </div>
  )
}

export default function Predictions() {
  const models = useApi('ml:models', api.mlModels)
  const { season } = useSeason()
  const [params, setParams] = useSearchParams()
  const playerId = Number(params.get('player')) || null
  const leaders = useApi(`leaders:pts:${season}`, () => api.leaders(season!, 'pts', 6))

  return (
    <>
      <PageHeader tone="feature" icon={<Brain size={24} />} eyebrow="AI predictions · machine learning" title="Performance predictions"
        description="Next-game points, rebounds and assists from models trained on earlier seasons and tested on a season they never saw. Every number on this page comes from the trained models and their real evaluation." />
      <Async state={models}>
        {(st) => st.status !== 'ready' ? (
          <Card>
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-ball-500/15 text-ball-400"><CircleAlert size={22} /></span>
              <div><h2 className="font-display text-lg font-semibold text-ink-50">Model not trained yet</h2><p className="mt-1 text-sm text-ink-200">{st.message}</p></div>
            </div>
          </Card>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-200">
              <CircleCheck size={18} className="text-good" /> <b className="text-ink-50">{st.models_available} models active</b>
              <Badge tone="good">status: ready</Badge><span className="text-xs text-ink-400">{st.message}</span>
            </div>
            <ModelCards st={st} />
            <Evaluation st={st} />
            <Card title="Project a player" subtitle="Search any player with at least 6 games in the latest season."
              actions={<Brain size={16} className="text-ink-400" />}>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <PlayerSearch className="w-full lg:max-w-sm" placeholder="Choose a player…" onSelect={(p) => setParams({ player: String(p.player_id) }, { replace: true })} />
                {leaders.data && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-400">
                    <span>Scoring leaders:</span>
                    {leaders.data.leaders.map((l) => (
                      <button key={l.player_id} onClick={() => setParams({ player: String(l.player_id) }, { replace: true })}
                        className={cx('rounded-full border px-2.5 py-1', playerId === l.player_id ? 'border-ball-500 text-ball-300' : 'border-ink-700 text-ink-200 hover:border-ball-500')}>
                        {l.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Card>
            {playerId ? <PlayerSection key={playerId} playerId={playerId} st={st} /> : <Card><EmptyState icon={<Brain size={18} />} title="Choose a player to see their projection and prediction history" /></Card>}
            <Method m={st.models[0]} />
          </div>
        )}
      </Async>
      {models.loading && <Spinner label="Loading models" />}
    </>
  )
}
