import { useEffect, useState, type FormEvent } from 'react'
import { Activity, Aperture, Database, LayoutDashboard, LogOut, Shield, WifiOff, Building2, Puzzle, ChartNoAxesCombined, ListChecks } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import { api } from './api'
import { Prospects } from './Prospects'
import { ExtensionSettings } from './ExtensionSettings'
import { Analytics } from './Analytics'
import { Jobs } from './Jobs'
import './style.css'

type User = { username: string; role: string }
type Session = { setup_required: boolean; user: User | null }
type Health = { status: string; database: string }

function Brand() {
  return <div className="brand"><Aperture size={22} aria-hidden="true" /> PROSPECTX AI</div>
}

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [page, setPage] = useState<'overview' | 'health' | 'prospects' | 'extension' | 'analytics' | 'jobs'>('overview')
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

  const ready = health?.status === 'ready'
  return <div className="app">
    <aside>
      <Brand />
      <nav aria-label="Workspace">
        <button aria-current={page === 'overview' ? 'page' : undefined} onClick={() => setPage('overview')}><LayoutDashboard size={17} />Overview</button>
        <button aria-current={page === 'prospects' ? 'page' : undefined} onClick={() => setPage('prospects')}><Building2 size={17} />Prospects</button>
        <button aria-current={page === 'jobs' ? 'page' : undefined} onClick={() => setPage('jobs')}><ListChecks size={17} />Analysis jobs</button>
        <button aria-current={page === 'analytics' ? 'page' : undefined} onClick={() => setPage('analytics')}><ChartNoAxesCombined size={17} />Analytics</button>
        <button aria-current={page === 'extension' ? 'page' : undefined} onClick={() => setPage('extension')}><Puzzle size={17} />Chrome extension</button>
        <button aria-current={page === 'health' ? 'page' : undefined} onClick={() => setPage('health')}><Activity size={17} />System health</button>
      </nav>
      <div className="account"><Shield size={17} /><div><strong>{session.user.username}</strong><span>{session.user.role}</span></div></div>
      <button className="signout" onClick={signOut}><LogOut size={16} />Sign out</button>
    </aside>
    <main className="main-panel">
      <header>
        <h1>{page === 'overview' ? 'Overview' : page === 'prospects' ? 'Prospects' : page === 'extension' ? 'Chrome extension' : page === 'analytics' ? 'Analytics' : page === 'jobs' ? 'Analysis jobs' : 'System health'}</h1>
        <span className={ready ? 'status ready' : 'status'} role="status">{ready ? 'Local service connected' : health ? 'Service unavailable' : 'Checking service'}</span>
      </header>
      {error && <p className="alert" role="alert">{error}</p>}
      {page === 'overview' ? <section className="card wide">
        <h2>Your local workspace</h2>
        <p>Sign-in and workspace data are managed by the PROSPECTX service on this computer.</p>
        <button className="secondary" onClick={() => setPage('prospects')}>Open prospects</button>
      </section> : page === 'prospects' ? <Prospects /> : page === 'extension' ? <ExtensionSettings /> : page === 'analytics' ? <Analytics /> : page === 'jobs' ? <Jobs /> : <div className="cards">
        <section className="card"><Activity /><h2>Local API</h2><p>{ready ? 'Ready' : health?.status ?? 'Checking'}</p></section>
        <section className="card"><Database /><h2>SQLite</h2><p>{health?.database ?? 'Checking'}</p></section>
        <section className="card"><WifiOff /><h2>Core operation</h2><p>Local service</p></section>
      </div>}
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
