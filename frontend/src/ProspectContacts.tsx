import { useEffect, useState, type FormEvent } from 'react'
import { api } from './api'

type Contact = {
  id: number; name: string; role: string; source_url: string; profile_url: string | null
  business_email: string; email_source: 'unspecified' | 'published' | 'guessed'; saved_at: number
}
type Contacts = { contacts: Contact[]; observed_emails: { email: string; source_url: string }[] }

const emailSource = {
  unspecified: 'Source unspecified',
  published: 'Publicly listed, as reported',
  guessed: 'Guessed',
}

export function ProspectContacts({ id }: { id: number }) {
  const [records, setRecords] = useState<Contacts | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const path = '/prospects/' + id + '/contacts'

  useEffect(() => {
    const controller = new AbortController()
    api<Contacts>(path, { signal: controller.signal }).then(setRecords)
      .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
    return () => controller.abort()
  }, [path])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields: Record<string, FormDataEntryValue | null> = Object.fromEntries(new FormData(form))
    fields.profile_url = fields.profile_url || null
    setError('')
    setBusy(true)
    try {
      const record = await api<Contact>(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
      })
      setRecords(current => current ? { ...current, contacts: [record, ...current.contacts] } : current)
      form.reset()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <section className="card profile-section">
    <h2>Decision-makers</h2>
    {error && <p className="alert" role="alert">{error}</p>}
    {records && records.contacts.length === 0 && <p>No contacts saved.</p>}
    {records?.contacts.map(person => <article key={person.id}>
      <h3>{person.name}</h3>
      <p>{person.role}</p>
      {person.business_email && <p>{person.business_email} · {emailSource[person.email_source]} · Delivery unverified</p>}
      <p><a href={person.source_url} target="_blank" rel="noreferrer">Source</a>
        {' · Saved ' + new Date(person.saved_at * 1000).toLocaleDateString()}
        {person.profile_url && <> · <a href={person.profile_url} target="_blank" rel="noreferrer">Profile</a></>}
      </p>
    </article>)}
    {!!records?.observed_emails.length && <details>
      <summary>Business email links captured from pages</summary>
      <ul>{records.observed_emails.map(entry =>
        <li key={entry.email + entry.source_url}>{entry.email} · <a href={entry.source_url} target="_blank" rel="noreferrer">Source</a></li>)}</ul>
    </details>}
    {records && <form onSubmit={save}>
      <label>Contact name<input name="name" required maxLength={160} /></label>
      <label>Role<input name="role" required maxLength={160} /></label>
      <label>Source URL<input name="source_url" type="url" required maxLength={2083} /></label>
      <label>Profile URL<input name="profile_url" type="url" maxLength={2083} /></label>
      <label>Business email<input name="business_email" type="email" maxLength={254} /></label>
      <label>Email source<select name="email_source" defaultValue="unspecified">
        <option value="unspecified">Unspecified</option>
        <option value="published">Publicly listed</option>
        <option value="guessed">Guessed</option>
      </select></label>
      <button disabled={busy}>Save contact</button>
    </form>}
  </section>
}
