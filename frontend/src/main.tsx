import { useEffect, useState, type FormEvent } from 'react'
import { Activity, Aperture, ChevronRight, Database, LayoutDashboard, LogOut, School, WifiOff, Building2, Puzzle, ChartNoAxesCombined, ListChecks } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import { api } from './api'
import { Prospects } from './Prospects'
import { ExtensionSettings } from './ExtensionSettings'
import { Analytics } from './Analytics'
import { Jobs } from './Jobs'
import { Overview } from './Overview'
import { Schools } from './Schools'
import './style.css'

type User = { username: string; role: string }
type Session = { setup_required: boolean; user: User | null }
type Health = { status: string; database: string }

const pages = {
  overview: { label: 'Overview', icon: LayoutDashboard },
  prospects: { label: 'Prospects', icon: Building2 },
  schools: { label: 'Schools', icon: School },
  jobs: { label: 'Analysis jobs', icon: ListChecks },
  analytics: { label: 'Analytics', icon: ChartNoAxesCombined },
  extension: { label: 'Chrome extension', icon: Puzzle },
  health: { label: 'System health', icon: Activity },
}
type Page = keyof typeof pages

function Brand() {
  return <div className="brand"><span className="brand-icon"><Aperture size={21} aria-hidden="true" /></span><span>PROSPECTX AI</span></div>
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [page, setPage] = useState<Page>('overview')
  const [selectedProspect, setSelectedProspect] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function loadSession() {
    setError('')
    try {
      setSession(await api<Session>('/auth/status'))
    } catch {
      setError('The local service could not be reached. Start PROSPECTX AI and retry.')
    }
  }

  useEffect(() => { void loadSession() }, [])
  useEffect(() => {
    if (!session?.user) return
    let active = true
    async function checkHealth() {
      try {
        const result = await api<Health>('/health')
        if (active) setHealth(result)
      } catch {
        if (active) setHealth({ status: 'unavailable', database: 'unavailable' })
      }
    }
    void checkHealth()
    const timer = window.setInterval(checkHealth, 15_000)
    return () => { active = false; window.clearInterval(timer) }
  }, [session?.user])

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const user = await api<User>(session?.setup_required ? '/auth/setup' : '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(fields)),
      })
      setSession({ setup_required: false, user })
    } catch (failure) {
      setError(String((failure as Error).message))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setError('')
    try {
      await api('/auth/logout', { method: 'POST' })
      setSession({ setup_required: false, user: null })
      setHealth(null)
      setPage('overview')
      setSelectedProspect(null)
    } catch {
      setError('Could not sign out. Check that the local service is running.')
    }
  }

  if (!session) return <main className="gate"><section className="gate-panel">
    <Brand />
    <p role={error ? 'alert' : 'status'}>{error || 'Connecting to your local workspace…'}</p>
    {error && <button onClick={loadSession}>Retry</button>}
  </section></main>

  if (!session.user) return <main className="gate">
    <section className="gate-panel">
      <Brand />
      <h1>{session.setup_required ? 'Set up your workspace' : 'Sign in'}</h1>
      {session.setup_required && <p>Use the one-time setup code shown in the local service console.</p>}
      <form onSubmit={authenticate}>
        <label>Username<input name="username" minLength={3} maxLength={64} pattern="[a-zA-Z0-9_.\-]+" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" minLength={12} maxLength={256} autoComplete={session.setup_required ? 'new-password' : 'current-password'} required /></label>
        {session.setup_required && <label>Setup code<input name="code" autoComplete="off" maxLength={64} required /></label>}
        {error && <p className="alert" role="alert">{error}</p>}
        <button disabled={busy}>{busy ? 'Please wait…' : session.setup_required ? 'Create workspace' : 'Sign in'}</button>
      </form>
    </section>
  </main>

  function navigate(destination: Page, prospect: number | null = null) {
    setSelectedProspect(prospect)
    setPage(destination)
  }

  const ready = health?.status === 'ready'
  const label = pages[page].label
  return <div className="app">
    <a className="skip-link" href="#workspace-content">Skip to workspace</a>
    <aside className="sidebar">
      <Brand />
      <nav aria-label="Workspace">
        {(Object.entries(pages) as [Page, typeof pages[Page]][]).map(([destination, { label, icon: Icon }]) =>
          <button key={destination} aria-current={page === destination ? 'page' : undefined}
            onClick={() => navigate(destination)}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>)}
      </nav>
      <div className="sidebar-footer">
        <div className="account"><span className="account-avatar" aria-hidden="true">{session.user.username.slice(0, 2).toUpperCase()}</span><div><strong>{session.user.username}</strong><span>{session.user.role}</span></div></div>
        <button className="signout" onClick={signOut}><LogOut size={16} aria-hidden="true" />Sign out</button>
      </div>
    </aside>
    <main className="main-panel" id="workspace-content" tabIndex={-1}>
      <div className="workspace-topbar">
        <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>{label}</strong></div>
        <span className={ready ? 'status ready' : 'status'} role="status"><i aria-hidden="true" />{ready ? 'Local service connected' : health ? 'Service unavailable' : 'Checking service'}</span>
      </div>
      <div className="workspace-content" key={page}>
        <header className="page-heading">
          <h1>{label}</h1>
          {page === 'overview' && <time dateTime={new Date().toLocaleDateString('sv-SE')}>
            {new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())}
          </time>}
        </header>
        {error && <p className="alert" role="alert">{error}</p>}
        {page === 'overview' ? <Overview
          openProspects={() => navigate('prospects')}
          openProspect={(id) => navigate('prospects', id)}
          openAnalytics={() => navigate('analytics')}
          openJobs={() => navigate('jobs')}
        /> : page === 'prospects' ? <Prospects selected={selectedProspect} onSelect={setSelectedProspect} /> : page === 'schools' ? <Schools /> : page === 'extension' ? <ExtensionSettings /> : page === 'analytics' ? <Analytics /> : page === 'jobs' ? <Jobs /> : <div className="cards">
          <section className="card"><Activity /><h2>Local API</h2><p>{ready ? 'Ready' : health?.status ?? 'Checking'}</p></section>
          <section className="card"><Database /><h2>SQLite</h2><p>{health?.database ?? 'Checking'}</p></section>
          <section className="card"><WifiOff /><h2>Core operation</h2><p>Local service</p></section>
        </div>}
      </div>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
