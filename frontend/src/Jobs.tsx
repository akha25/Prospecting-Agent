import { useEffect, useState } from 'react'
import { api } from './api'

type Job = { id: number; company: string; state: string; attempts: number; duration_ms: number | null; error: string | null }
const actions: Record<string, string[]> = { queued: ['pause', 'cancel'], paused: ['resume', 'cancel'], failed: ['retry'], cancelled: ['retry'] }

export function Jobs() {
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  async function load(signal?: AbortSignal) {
    try {
      const result = await api<{ items: Job[] }>('/jobs', { signal })
      setJobs(result.items)
    } catch (failure) {
      if (!signal?.aborted) setError((failure as Error).message)
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    const timer = window.setInterval(() => void load(controller.signal), 2500)
    return () => { controller.abort(); window.clearInterval(timer) }
  }, [])

  async function change(id: number, action: string) {
    setWorking(true)
    setError('')
    try {
      await api('/jobs/' + id + '/action', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }),
      })
      await load()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWorking(false)
    }
  }

  return <section className="card">
    {error && <p className="alert" role="alert">{error}</p>}
    {!jobs ? <p role="status">Loading jobs…</p> : jobs.length === 0 ? <p>Queue an analysis from a company profile.</p> :
      <div className="table-scroll"><table>
        <thead><tr><th>Company</th><th>Status</th><th>Attempts</th><th>Duration</th><th>Actions</th></tr></thead>
        <tbody>{jobs.map(job => <tr key={job.id}>
          <th scope="row">{job.company}</th><td>{job.state}{job.error && <p className="alert">{job.error}</p>}</td><td>{job.attempts}</td>
          <td>{job.duration_ms === null ? '—' : job.duration_ms + ' ms'}</td>
          <td><div className="row-actions">{actions[job.state]?.map(action =>
            <button key={action} disabled={working} onClick={() => void change(job.id, action)}>{action[0].toUpperCase() + action.slice(1)}</button>)}</div></td>
        </tr>)}</tbody>
      </table></div>}
  </section>
}
