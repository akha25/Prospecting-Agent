import { useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { Aperture, ArrowLeft, ArrowUpRight, Building2, ChartNoAxesCombined, LayoutDashboard, ListChecks } from 'lucide-react'
import { Overview, type OverviewData } from './Overview'
import './style.css'

const day = 86_400
const now = Math.floor(Date.now() / 1000)
const companies = [
  { id: 7, name: 'Juniper Works', domain: 'juniper.example', industry: 'Manufacturing', created_at: now, stage: 'Researched', score: 52 },
  { id: 6, name: 'Fieldstone Studio', domain: 'fieldstone.example', industry: 'Software', created_at: now - day, stage: 'Qualified', score: 72 },
  { id: 5, name: 'Bracken Finance', domain: 'bracken.example', industry: 'Financial services', created_at: now - day, stage: 'Outreach Drafted', score: 61 },
  { id: 4, name: 'Harborlight Supply', domain: 'harborlight.example', industry: 'Manufacturing', created_at: now - 2 * day, stage: 'New', score: null },
  { id: 3, name: 'Northbeam Labs', domain: 'northbeam.example', industry: 'Software', created_at: now - 2 * day, stage: 'Contacted', score: 70 },
  { id: 2, name: 'Meadowline Health', domain: 'meadowline.example', industry: 'Healthcare', created_at: now - 3 * day, stage: 'Researched', score: 43 },
  { id: 1, name: 'Pinewell Systems', domain: 'pinewell.example', industry: 'Software', created_at: now - 4 * day, stage: 'Qualified', score: 50 },
]
const scored = companies.flatMap(company => company.score === null ? [] : [company.score])
const stages = ['New', 'Researched', 'Qualified', 'Outreach Drafted', 'Contacted'].map(stage => ({
  stage, count: companies.filter(company => company.stage === stage).length,
}))
const snapshot: OverviewData = {
  analytics: {
    prospects: companies.length, average_score: scored.reduce((sum, score) => sum + score, 0) / scored.length,
    outreach_drafts: 2, stages,
  },
  companies: companies.slice(0, 5),
  jobs: companies.filter(company => company.score !== null).map(company => ({
    id: company.id, company: company.name, state: 'completed', created_at: company.created_at,
  })),
}

const pages = {
  overview: { label: 'Overview', icon: LayoutDashboard },
  prospects: { label: 'Prospects', icon: Building2 },
  analytics: { label: 'Analytics', icon: ChartNoAxesCombined },
  jobs: { label: 'Analysis jobs', icon: ListChecks },
}
type Page = keyof typeof pages

function Demo() {
  const [page, setPage] = useState<Page>('overview')
  const [selected, setSelected] = useState<number | null>(null)
  const company = companies.find(item => item.id === selected)
  function navigate(destination: Page, prospect: number | null = null) {
    setSelected(prospect)
    setPage(destination)
    window.scrollTo(0, 0)
  }

  return <div className="app">
    <a className="skip-link" href="#demo-content">Skip to workspace</a>
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon"><Aperture size={21} aria-hidden="true" /></span><span>PROSPECTX AI</span></div>
      <nav aria-label="Workspace">
        {(Object.entries(pages) as [Page, typeof pages[Page]][]).map(([destination, { label, icon: Icon }]) =>
          <button key={destination} aria-current={destination === page ? 'page' : undefined} onClick={() => navigate(destination)}>
            <Icon size={18} aria-hidden="true" />{label}
          </button>)}
      </nav>
      <div className="sidebar-footer"><a className="signout" href="https://prospecting-agent-plum.vercel.app/">Get ProspectX <ArrowUpRight size={15} aria-hidden="true" /></a></div>
    </aside>
    <main className="main-panel" id="demo-content" tabIndex={-1}>
      <div className="workspace-topbar">
        <div className="breadcrumb"><span>Workspace</span><strong>{pages[page].label}</strong></div>
        <span className="status"><i aria-hidden="true" />Demo · sample data</span>
      </div>
      <div className="workspace-content" key={page}>
        <header className="page-heading"><h1>{pages[page].label}</h1></header>
        {page === 'overview' && <Overview snapshot={snapshot} readOnly openProspects={() => navigate('prospects')}
          openProspect={id => navigate('prospects', id)} openAnalytics={() => navigate('analytics')} openJobs={() => navigate('jobs')} />}
        {page === 'prospects' && (company ?
          <section className="card wide">
            <button className="quiet-link" onClick={() => navigate('prospects')}><ArrowLeft size={15} />All sample prospects</button>
            <h2>{company.name}</h2><p>{company.domain}</p>
            <dl><dt>Industry</dt><dd>{company.industry}</dd><dt>Pipeline stage</dt><dd>{company.stage}</dd>
              <dt>Lead score</dt><dd>{company.score === null ? 'Unscored' : company.score + ' / 100'}</dd></dl>
          </section> :
          <section className="overview-card"><div className="overview-card-head"><div><h2>Sample companies</h2><p>Open a company to see its demo profile.</p></div></div>
            <ul className="overview-list">{companies.map(item => <li key={item.id}>
              <button className="company-row" onClick={() => navigate('prospects', item.id)}>
                <span className="company-mark" aria-hidden="true">{item.name.slice(0, 2).toUpperCase()}</span>
                <span className="company-text"><strong>{item.name}</strong><small>{item.domain}</small></span>
                <span className="job-state">{item.stage}</span>
              </button></li>)}</ul>
          </section>)}
        {page === 'analytics' && <section className="overview-card wide">
          <div className="overview-card-head"><div><h2>Pipeline stages</h2><p>Stage distribution for {companies.length} sample companies</p></div></div>
          <ul className="pipeline-list">{stages.map(stage => <li key={stage.stage} style={{ '--bar-color': 'var(--accent)' } as CSSProperties}>
            <div className="pipeline-label"><span>{stage.stage}</span><strong>{stage.count}</strong></div>
            <span className="pipeline-track" aria-hidden="true"><span style={{ width: stage.count / companies.length * 100 + '%' }} /></span>
          </li>)}</ul>
        </section>}
        {page === 'jobs' && <section className="overview-card">
          <div className="overview-card-head"><div><h2>Sample analysis jobs</h2><p>Completed jobs for fictional prospects</p></div></div>
          <ul className="overview-list activity-list">{snapshot.jobs?.map(job => <li key={job.id}>
            <span className="company-text"><strong>{job.company}</strong></span><span className="job-state completed">Completed</span>
          </li>)}</ul>
        </section>}
      </div>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<Demo />)
