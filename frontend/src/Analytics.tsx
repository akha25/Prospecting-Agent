import { useEffect, useState } from 'react'
import { api } from './api'

type AnalyticsData = {
  prospects: number; average_score: number | null; outreach_drafts: number
  stages: { stage: string; count: number }[]
}

export function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api<AnalyticsData>('/workspace/analytics', { signal: controller.signal }).then(setData)
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [])
  if (error) return <p className="alert" role="alert">{error}</p>
  if (!data) return <p role="status">Loading analytics…</p>
  return <div className="prospect-page">
    <div className="cards">
      <section className="card"><h2>Prospects</h2><p>{data.prospects}</p></section>
      <section className="card"><h2>Average lead score</h2><p>{data.average_score === null ? 'No scores yet' : data.average_score.toFixed(1)}</p></section>
      <section className="card"><h2>Outreach drafts</h2><p>{data.outreach_drafts}</p></section>
    </div>
    <section className="card wide">
      <h2>Current pipeline stages</h2>
      <dl className="funnel">{data.stages.map(({ stage, count }) => <div key={stage}>
        <dt>{stage}</dt><dd><meter aria-label={stage} value={count} max={Math.max(data.prospects, 1)} /><span>{count}</span></dd>
      </div>)}</dl>
    </section>
  </div>
}
