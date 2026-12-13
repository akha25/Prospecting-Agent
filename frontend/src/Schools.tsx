import { useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { Download, School as SchoolIcon } from 'lucide-react'
import { api } from './api'

type School = { id: number; school_name: string; official_website: string; country: string; city: string; curriculum: string }
type Finding = { kind: 'email' | 'phone' | 'name'; value: string; category: string; evidence: string }
type ImportResult = { school_id: number | null; saved: boolean; contacts: Finding[] }
type Directory = { total: number; items: School[] }
type Detail = {
  school: School
  sources: { id: number; url: string; type: string; extracted_at: number }[]
  contacts: (Finding & { source_id: number })[]
}
const pageSize = 30

export function Schools() {
  const [listing, setListing] = useState<Directory | null>(null)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState('')
  const [offset, setOffset] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [preview, setPreview] = useState<ImportResult | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [html, setHtml] = useState('')
  const [permission, setPermission] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: query, country, offset: String(offset) })
      api<Directory>('/schools?' + params, { signal: controller.signal }).then(setListing)
        .catch((failure: Error) => { if (!controller.signal.aborted) setError(failure.message) })
    }, 200)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, country, offset, refresh])

  async function inspect(id: number) {
    setError('')
    try { setDetail(await api<Detail>('/schools/' + id)) }
    catch (failure) { setError((failure as Error).message) }
  }

  async function extract(payload: string, save: boolean) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await api<ImportResult>('/schools/import?preview=' + !save, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload,
      })
      if (save && result.school_id !== null) {
        setPreview(null)
        setPending(null)
        setOffset(0)
        setRefresh(value => value + 1)
        setNotice('School and source saved.')
        await inspect(result.school_id)
      } else {
        setPreview(result)
        setPending(payload)
      }
    } catch (failure) { setError((failure as Error).message) }
    finally { setBusy(false) }
  }

  async function fetchSource(event: MouseEvent<HTMLButtonElement>) {
    const form = event.currentTarget.form
    if (!form || !permission) return
    const source = form.querySelector<HTMLInputElement>('[name="source_url"]')
    if (!source?.reportValidity()) return
    setBusy(true)
    setError('')
    setNotice('')
    setPreview(null)
    setPending(null)
    try {
      const result = await api<{ html: string }>('/schools/fetch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source_url: source.value, permitted: true }),
      })
      setHtml(result.html)
      setNotice('Page fetched. Preview the contacts before saving.')
    } catch (failure) { setError((failure as Error).message) }
    finally { setBusy(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPreview(null)
    setPending(null)
    void extract(JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))), false)
  }

  function changeFilter(value: string, setter: (value: string) => void) {
    setListing(null)
    setOffset(0)
    setter(value)
  }

  return <div className="prospect-page">
    {error && <p className="alert" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="intake">
      <section className="card">
        <h2>Import a school source</h2>
        <p>Fetch an authorized public page about one school or paste its HTML. Review the extracted contacts before saving.</p>
        <form onSubmit={submit} onChange={() => { setPreview(null); setPending(null) }}>
          <fieldset className="school-fields" disabled={busy}>
          <label>School name<input name="school_name" required maxLength={180} /></label>
          <label>Country<input name="country" required maxLength={100} /></label>
          <label>Official website<input name="official_website" required type="url" /></label>
          <label>Source URL<input name="source_url" required type="url" /></label>
          <label>Source type<select name="source_type">
            <option value="school website">School website</option>
            <option value="government directory">Government directory</option>
            <option value="education association">Education association</option>
            <option value="public directory">Public directory</option>
          </select></label>
          <label>City<input name="city" maxLength={100} /></label>
          <label>State or province<input name="state" maxLength={100} /></label>
          <label>Curriculum<input name="curriculum" maxLength={100} /></label>
          <label>School category<input name="school_category" maxLength={100} /></label>
          <label>Published address<input name="address" maxLength={400} /></label>
          <div className="school-html school-fetch">
            <label><input type="checkbox" checked={permission} onChange={event => setPermission(event.target.checked)} />
              This public source permits automated access.</label>
            <button type="button" disabled={!permission} onClick={fetchSource}>Fetch public page</button>
          </div>
          <label className="school-html">Page HTML<textarea name="html" rows={5} required maxLength={600000}
            value={html} onChange={event => setHtml(event.target.value)} /></label>
          <button disabled={busy}>Preview contacts</button>
          </fieldset>
        </form>
      </section>
      <section className="card">
        <h2>Contact preview</h2>
        {!preview ? <p>Preview a source to see what will be saved.</p> : <>
          <p>{preview.contacts.length} contact observations. Source and delivery verification are pending.</p>
          {preview.contacts.length > 0 && <ul>{preview.contacts.map(finding =>
            <li key={finding.kind + finding.value + finding.category}><strong>{finding.value}</strong> · {finding.category} · {finding.evidence}</li>)}</ul>}
          <button disabled={busy || !pending} onClick={() => pending && void extract(pending, true)}>Save school and source</button>
        </>}
      </section>
    </div>
    <section className="card">
      <div className="table-top">
        <label>Search schools<input value={query} onChange={event => changeFilter(event.target.value, setQuery)} /></label>
        <label>Filter by country<input value={country} onChange={event => changeFilter(event.target.value, setCountry)} /></label>
        <div className="row-actions">
          <a className="download" href="/api/schools/export.csv"><Download size={16} />CSV</a>
          <a className="download" href="/api/schools/export.xlsx"><Download size={16} />Excel</a>
        </div>
      </div>
      {!listing ? <p role="status">Loading schools…</p> : !listing.items.length ? <p>No schools match these filters.</p> : <>
        <div className="table-scroll"><table>
          <thead><tr><th>School</th><th>Country</th><th>City</th><th>Curriculum</th></tr></thead>
          <tbody>{listing.items.map(school => <tr key={school.id}>
            <th scope="row"><button className="text-button" onClick={() => void inspect(school.id)}>{school.school_name}</button></th>
            <td>{school.country}</td><td>{school.city || '—'}</td><td>{school.curriculum || '—'}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="table-top pagination"><span>{offset + 1}–{Math.min(offset + pageSize, listing.total)} of {listing.total}</span>
          <div className="row-actions"><button disabled={!offset} onClick={() => setOffset(offset - pageSize)}>Previous</button>
            <button disabled={offset + pageSize >= listing.total} onClick={() => setOffset(offset + pageSize)}>Next</button></div>
        </div>
      </>}
    </section>
    {detail && <section className="card">
      <h2>{detail.school.school_name}</h2>
      <p><a href={detail.school.official_website} target="_blank" rel="noreferrer">School website</a></p>
      {detail.sources.map(source => <article className="school-source" key={source.id}>
        <h3><SchoolIcon size={15} aria-hidden="true" /> {source.type}</h3>
        <p><a href={source.url} target="_blank" rel="noreferrer">{source.url}</a> · {new Date(source.extracted_at * 1000).toLocaleString()}</p>
        {detail.contacts.some(contact => contact.source_id === source.id)
          ? <ul>{detail.contacts.filter(contact => contact.source_id === source.id).map(contact =>
              <li key={contact.kind + contact.value + contact.category}>{contact.value} · {contact.category} · {contact.evidence} · Unverified</li>)}</ul>
          : <p>No supported contacts were extracted from this source.</p>}
      </article>)}
    </section>}
  </div>
}
