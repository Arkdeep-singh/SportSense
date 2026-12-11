import { CircleCheck, ExternalLink } from 'lucide-react'
import { api } from '../api/endpoints'
import { Async, Badge, Card, PageHeader } from '../components/ui/primitives'
import { useApi } from '../hooks/useApi'
import { date, int } from '../lib/format'

export default function DataSources() {
  const state = useApi('dataset', api.dataset)
  return (
    <>
      <PageHeader eyebrow="Transparency" title="Data sources & methods" description="Where every number in SportSense comes from, read live from the dataset metadata in Firestore." />
      <Async state={state}>
        {(m) => (
          <div className="space-y-6">
            <div className="grid gap-6 lg:grid-cols-3">
              <Card className="lg:col-span-2" title={m.sources[0]?.name} subtitle={m.sources[0]?.owner}>
                <p className="text-sm text-ink-200">{m.sources[0]?.terms}</p>
                <p className="mt-2 text-xs text-ink-400">Client library: <span className="font-mono">{m.sources[0]?.url}</span> <ExternalLink size={11} className="inline" /></p>
                <div className="-mx-5 mt-4 overflow-x-auto px-5">
                  <table className="w-full text-sm tabular-nums">
                    <thead><tr className="text-left text-[11px] uppercase tracking-wider text-ink-400"><th className="py-2 font-semibold">Endpoint</th><th className="text-right font-semibold">Requests</th><th className="text-right font-semibold">Rows</th><th className="text-right font-semibold">Collected</th></tr></thead>
                    <tbody>
                      {m.sources[0]?.endpoints.map((e) => (
                        <tr key={e.endpoint} className="border-t border-ink-800 text-ink-200">
                          <td className="py-2 font-mono text-xs">{e.endpoint}</td><td className="text-right">{e.requests}</td>
                          <td className="text-right">{int(e.rows)}</td><td className="text-right text-xs">{date(e.first_pulled_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card title="Dataset">
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-ink-400">League</dt><dd className="text-ink-50">{m.league}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-400">Seasons</dt><dd className="text-ink-50">{m.seasons.join(', ')}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-400">Season type</dt><dd className="text-ink-50">{m.season_type}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-400">Pipeline</dt><dd className="text-ink-50">v{m.pipeline_version}</dd></div>
                  <div className="flex justify-between"><dt className="text-ink-400">Built</dt><dd className="text-ink-50">{date(m.generated_at)}</dd></div>
                  <div className="flex items-center justify-between"><dt className="text-ink-400">Validation</dt><dd>{m.validation.ok ? <Badge tone="good"><CircleCheck size={11} /> passed</Badge> : <Badge tone="bad">failed</Badge>}</dd></div>
                </dl>
                <p className="mt-4 mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Firestore documents</p>
                <dl className="space-y-1 text-xs">{Object.entries(m.collection_counts).map(([k, v]) => <div key={k} className="flex justify-between"><dt className="font-mono text-ink-400">{k}</dt><dd className="tabular-nums text-ink-200">{int(v)}</dd></div>)}</dl>
              </Card>
            </div>
            <Card title="Known limitations">
              <ul className="list-disc space-y-2 pl-5 text-sm text-ink-200 marker:text-ball-500">{m.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
            </Card>
            {m.validation.warnings.length > 0 && (
              <Card title="Validation warnings" subtitle="Source inconsistencies kept as published (not errors)">
                <ul className="space-y-1 font-mono text-[11px] text-ink-400">{m.validation.warnings.map((w) => <li key={w} className="break-words">{w}</li>)}</ul>
              </Card>
            )}
          </div>
        )}
      </Async>
    </>
  )
}
