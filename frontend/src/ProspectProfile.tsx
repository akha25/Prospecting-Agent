import { useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { api } from './api'
import { ProspectContacts } from './ProspectContacts'

const stages = ['New', 'Researched', 'Qualified', 'Contact Identified', 'Outreach Drafted', 'Contacted', 'Responded', 'Meeting Booked', 'Converted', 'Disqualified']

type Review = {
  stage: string; draft: string; score: number | null
  report: null | {
    priority: string; industry: string; industry_source: string; breakdown: Record<string, number>
    evidence: { description: string; url: string; captured_at: string; verification: string }[]
    matched_decision_makers?: { name: string; role: string; source_url: string }[]
    signals: { type: string; cue: string; url: string; verification: string }[]
  }
}

type Profile = {
  prospect: { name: string; industry: string; website: string; description: string }
  review: Review
  notes: { text: string; created_at: number }[]
}

export function ProspectProfile({ id, onBack }: { id: number; onBack: () => void }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [stage, setStage] = useState('New')
  const [draft, setDraft] = useState('')
  const [offer, setOffer] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [working, setWorking] = useState(false)
  const path = '/workspace/prospects/' + id

  useEffect(() => {
    const controller = new AbortController()
    api<Profile>(path, { signal: controller.signal }).then(result => {
      setProfile(result)
      setStage(result.review.stage)
      setDraft(result.review.draft)
    }).catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [path])

  async function send(method: string, suffix: string, fields: object) {
    setWorking(true)
    setError('')
    setStatus('')
    try {
      const review = await api<Review>(path + suffix, {
        method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
      })
      setProfile(current => current ? { ...current, review } : current)
      if (method === 'POST') setStage(previous => previous === 'New' ? review.stage : previous)
      setStatus(method === 'POST' ? 'Analysis updated.' : 'Prospect review saved.')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWorking(false)
    }
  }

  function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    void send('POST', '/analyze', {
      industry: String(fields.get('industry')), target_role: String(fields.get('target_role')),
      keywords: String(fields.get('keywords')).split(',').slice(0, 20),
    })
  }

  async function queueAnalysis(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form
    if (!form || !form.reportValidity()) return
    setWorking(true)
    setError('')
    setStatus('')
    const fields = new FormData(form)
    try {
      await api('/jobs', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prospect_id: id, industry: String(fields.get('industry')), target_role: String(fields.get('target_role')), keywords: String(fields.get('keywords')).split(',').slice(0, 20) }),
      })
      setStatus('Analysis queued. Track it under Analysis jobs.')
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWorking(false)
    }
  }

  function draftIntroduction() {
    if (!profile || !offer.trim()) return
    const evidence = profile.review.report?.evidence[0]?.description
    const details = evidence ? ' I saw this description on your website: “' + evidence.slice(0, 300) + '”' : ''
    setDraft('Subject: Introduction for ' + profile.prospect.name + '\n\nHello ' + profile.prospect.name + ' team,' + details +
      '\n\n' + offer.trim() + '\n\nWould you be open to a short introductory conversation?\n\nBest,\n[Your name]')
    setStatus('Draft generated. Review and save it below.')
  }

  return <div className="prospect-page">
    <div><button className="secondary" onClick={onBack}>Back to companies</button></div>
    {error && <p className="alert" role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {profile ? <>
      <section className="card">
        <h2>{profile.prospect.name}</h2>
        <a href={profile.prospect.website} target="_blank" rel="noreferrer">{profile.prospect.website}</a>
        {profile.prospect.description && <p>{profile.prospect.description}</p>}
      </section>
      <div className="intake">
        <section className="card profile-section">
          <h2>Company intelligence</h2>
          <form onSubmit={analyze}>
            <label>ICP keywords<input name="keywords" maxLength={500} placeholder="software, developer tools" /></label>
            <label>Target industry<input name="industry" maxLength={100} /></label>
            <label>Target decision-maker role<input name="target_role" maxLength={160} /></label>
            <button disabled={working}>Analyze saved evidence</button><button type="button" disabled={working} onClick={queueAnalysis}>Queue analysis</button>
          </form>
          {profile.review.report && <>
            <p><strong>{profile.review.score} / 100</strong> · {profile.review.report.priority}</p>
            <p>{profile.review.report.industry || 'Industry unknown'} · {profile.review.report.industry_source}</p>
            <dl>{Object.entries(profile.review.report.breakdown).map(([label, points]) =>
              <div key={label}><dt>{label}</dt><dd>{points}</dd></div>)}</dl>
            {profile.review.report.matched_decision_makers?.map((person, index) =>
              <p key={index}>{person.name} · {person.role} · <a href={person.source_url} target="_blank" rel="noreferrer">Role source</a></p>)}
            <h3>Research evidence</h3>
            {profile.review.report.evidence.length === 0 && <p>No extension evidence saved for this company.</p>}
            {profile.review.report.evidence.map((item, index) => <article key={index}>
              <p>{item.description}</p><p>{item.verification} · {new Date(item.captured_at).toLocaleDateString()}</p>
              <a href={item.url} target="_blank" rel="noreferrer">Open source</a>
            </article>)}
            {profile.review.report.signals.map((signal, index) => <p key={index}>
              {signal.type} · {signal.cue} · {signal.verification} <a href={signal.url} target="_blank" rel="noreferrer">Source</a>
            </p>)}
          </>}
          {profile.notes.length > 0 && <><h3>Notes</h3><ul>{profile.notes.map((note, index) => <li key={index}>{note.text}</li>)}</ul></>}
        </section>
        <section className="card profile-section">
          <h2>CRM and outreach</h2>
          <label>Your offer<textarea value={offer} onChange={event => setOffer(event.target.value)} maxLength={1500} rows={3} /></label>
          <button disabled={working || !offer.trim()} onClick={draftIntroduction}>Generate introduction</button>
          <form onSubmit={event => { event.preventDefault(); void send('PUT', '/review', { stage, draft }) }}>
            <label>Stage<select value={stage} onChange={event => setStage(event.target.value)}>{stages.map(value => <option key={value}>{value}</option>)}</select></label>
            <label>Outreach draft<textarea value={draft} onChange={event => setDraft(event.target.value)} maxLength={4000} rows={8} /></label>
            <button disabled={working}>Save review</button>
          </form>
        </section>
      </div>
      <ProspectContacts id={id} />
    </> : !error && <p role="status">Loading company…</p>}
  </div>
}
