import { useEffect, useState, type CSSProperties } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Building2, ChartNoAxesCombined, CircleCheck, FileText, ListChecks, Plus, Target } from 'lucide-react'
import { api } from './api'

type Prospect = { id: number; name: string; domain: string; industry: string; created_at: number }
type Analytics = { prospects: number; average_score: number | null; outreach_drafts: number; stages: { stage: string; count: number }[] }
type Job = { id: number; company: string; state: string; created_at: number }
export type OverviewData = { analytics: Analytics | null; companies: Prospect[] | null; jobs: Job[] | null }

function relativeDate(seconds: number) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(seconds * 1000)
}

export function Overview({ openProspects, openProspect, openAnalytics, openJobs, snapshot, readOnly }: {
  openProspects: () => void; openProspect: (id: number) => void; openAnalytics: () => void; openJobs: () => void
  snapshot?: OverviewData; readOnly?: boolean
}) {
  const [data, setData] = useState<OverviewData | null>(snapshot ?? null)
  const [request, setRequest] = useState(0)

  useEffect(() => {
    if (snapshot) return
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.allSettled([
      api<Analytics>('/workspace/analytics', options),
      api<{ items: Prospect[] }>('/prospects?limit=5', options),
      api<{ items: Job[] }>('/jobs', options),
    ]).then(([analytics, companies, jobs]) => {
      if (controller.signal.aborted) return
      setData({
        analytics: analytics.status === 'fulfilled' ? analytics.value : null,
        companies: companies.status === 'fulfilled' ? companies.value.items : null,
        jobs: jobs.status === 'fulfilled' ? jobs.value.items : null,
      })
    })
    return () => controller.abort()
  }, [request, snapshot])

  function retry() {
    setData(null)
    setRequest(value => value + 1)
  }

  const stages = data?.analytics?.stages.filter(stage => stage.count > 0) ?? []
  const analyzed = data?.jobs?.filter(job => job.state === 'completed').length
  const score = data?.analytics?.average_score
  const number = (value?: number) => value === undefined ? (data ? '—' : '…') : value.toLocaleString()
  const metrics = [
    { icon: Building2, label: 'Total prospects', value: number(data?.analytics?.prospects), detail: 'In your workspace', tone: 'lavender' },
    { icon: Target, label: 'Average lead score', value: score == null ? number() : score.toFixed(1), detail: score === null ? 'No scores yet' : 'Out of 100', tone: 'mint' },
    { icon: FileText, label: 'Outreach drafts', value: number(data?.analytics?.outreach_drafts), detail: 'Saved for review', tone: 'peach' },
    { icon: CircleCheck, label: 'Completed analyses', value: number(analyzed), detail: 'Among the last 100 jobs', tone: 'blue' },
  ]

  return <div className="overview">
    <section className="overview-hero">
      <div className="hero-content">
        <p className="hero-kicker"><span /> Prospect workspace</p>
        <h2>Sales at a glance</h2>
        <p className="hero-copy">Review your pipeline, add companies, and see where your research stands.</p>
        <div className="hero-actions">
          <button type="button" className="hero-primary" onClick={openProspects}>{readOnly ? <Building2 size={17} /> : <Plus size={17} />} {readOnly ? 'Browse sample prospects' : 'Manage prospects'}</button>
          <button type="button" className="hero-secondary" onClick={openAnalytics}>View analytics <ArrowUpRight size={16} /></button>
        </div>
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="art-grid" />
        <i className="orbit orbit-one" /><i className="orbit orbit-two" /><i className="orbit orbit-three" />
        <div className="orbit-center"><ChartNoAxesCombined size={42} strokeWidth={1.65} /></div>
        <span className="orbit-node node-one"><Target size={18} /></span>
        <span className="orbit-node node-two"><Building2 size={17} /></span>
        <span className="orbit-node node-three"><ListChecks size={17} /></span>
        <span className="art-dot dot-one" /><span className="art-dot dot-two" /><span className="art-dot dot-three" />
      </div>
    </section>

    {data && (!data.analytics || !data.companies || !data.jobs) && <div className="overview-notice" role="status">
      <span>Some workspace data could not be loaded.</span><button type="button" onClick={retry}>Retry</button>
    </div>}

    <section className="metric-grid" aria-label="Workspace metrics" aria-busy={!data}>
      {metrics.map(({ icon: Icon, label, value, detail, tone }, index) =>
        <article className="metric-card" key={label} style={{ '--delay': index * 45 + 'ms' } as CSSProperties}>
          <span className={'metric-icon ' + tone}><Icon size={19} /></span>
          <p>{label}</p><strong>{value}</strong><small>{detail}</small>
        </article>)}
    </section>

    <div className="overview-columns">
      <section className="overview-card" aria-busy={!data}>
        <div className="overview-card-head"><div><h2>Recent prospects</h2><p>Companies most recently added</p></div>
          <button className="quiet-link" type="button" onClick={openProspects}>View all <ArrowUpRight size={15} /></button></div>
        {!data ? <p className="overview-empty">Loading prospects…</p>
          : data.companies === null ? <p className="overview-empty">Prospects are temporarily unavailable.</p>
          : !data.companies.length ? <p className="overview-empty">Add a company or import a list to populate this view.</p>
          : <ul className="overview-list">
            {data.companies.map(company => <li key={company.id}>
              <button className="company-row" type="button" onClick={() => openProspect(company.id)}>
                <span className="company-mark" aria-hidden="true">{company.name.trim().slice(0, 2).toUpperCase()}</span>
                <span className="company-text"><strong>{company.name}</strong><small>{company.domain}</small></span>
                {company.industry && <span className="company-industry">{company.industry}</span>}
                <span className="row-date">{relativeDate(company.created_at)}</span><ArrowRight className="row-arrow" size={15} />
              </button>
            </li>)}
          </ul>}
      </section>

      <section className="overview-card" aria-busy={!data}>
        <div className="overview-card-head"><div><h2>Pipeline snapshot</h2><p>Prospects by current stage</p></div>
          <button className="quiet-link" type="button" onClick={openAnalytics} aria-label="Open pipeline analytics"><ArrowUpRight size={18} /></button></div>
        {!data ? <p className="overview-empty">Loading stages…</p>
          : data.analytics === null ? <p className="overview-empty">Pipeline data is temporarily unavailable.</p>
          : !stages.length ? <p className="overview-empty">Stages appear after a prospect is saved.</p>
          : <ul className="pipeline-list">
            {stages.slice(0, 5).map((stage, index) => {
              const ratio = 100 * stage.count / Math.max(data.analytics?.prospects ?? 0, 1)
              return <li key={stage.stage} style={{ '--bar-color': ['#6753db', '#2b8c77', '#a070d4', '#c27443', '#467ec9'][index] } as CSSProperties}>
                <div className="pipeline-label"><span>{stage.stage}</span><strong>{stage.count.toLocaleString()}</strong></div>
                <span className="pipeline-track" aria-hidden="true"><span style={{ width: ratio + '%' }} /></span>
              </li>
            })}
          </ul>}
      </section>
    </div>

    <section className="overview-card activity-card" aria-busy={!data}>
      <div className="overview-card-head"><div><h2>Analysis activity</h2><p>Latest jobs from your local workspace</p></div>
        <button type="button" className="quiet-link" onClick={openJobs}>Open jobs <ArrowDownRight size={15} /></button></div>
      {!data ? <p className="overview-empty">Loading jobs…</p>
        : data.jobs === null ? <p className="overview-empty">Job data is temporarily unavailable.</p>
        : !data.jobs.length ? <p className="overview-empty">Open a prospect to queue your first analysis.</p>
        : <ul className="overview-list activity-list">{data.jobs.slice(0, 3).map(job => <li key={job.id}>
          <span className="company-text"><strong>{job.company}</strong><small>{relativeDate(job.created_at)}</small></span>
          <span className={'job-state ' + job.state}>{job.state.replaceAll('_', ' ')}</span>
        </li>)}</ul>}
    </section>
  </div>
}
