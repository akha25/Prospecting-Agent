import { useEffect, useState, type FormEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { api } from './api'
import { ProspectProfile } from './ProspectProfile'

type Prospect = { id: number; name: string; domain: string; website: string; industry: string; location: string }
type Listing = { items: Prospect[]; total: number }
type ImportReport = {
  rows: number; added: number; duplicates: number; invalid: number
  errors: { line: number; message: string }[]
  sample: { name: string; website: string; duplicate: boolean }[]
}
const pageSize = 25

export function Prospects({ selected, onSelect }: { selected: number | null; onSelect: (id: number | null) => void }) {
  const [list, setList] = useState<Listing | null>(null)
  const [query, setQuery] = useState('')
  const [offset, setOffset] = useState(0)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [message, setMessage] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [preview, setPreview] = useState(false)
  const [working, setWorking] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    setList(null)
    setLoadError('')
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({ q: query, offset: String(offset), limit: String(pageSize) })
      api<Listing>('/prospects?' + params, { signal: controller.signal })
        .then(setList)
        .catch((failure: Error) => { if (!controller.signal.aborted) setLoadError(failure.message) })
    }, 200)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, offset, revision])

  function refresh() {
    setOffset(0)
    setRevision(value => value + 1)
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setWorking(true)
    setError('')
    setMessage('')
    try {
      await api('/prospects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      })
      form.reset()
      setMessage('Company saved.')
      refresh()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWorking(false)
    }
  }

  async function importProspects(previewOnly: boolean) {
    if (!file) return
    setWorking(true)
    setError('')
    setMessage('')
    setReport(null)
    setPreview(false)
    try {
      setReport(await api<ImportReport>('/prospects/import?preview=' + previewOnly, {
        method: 'POST',
        headers: { 'Content-Type': file.name.toLowerCase().endsWith('.xlsx') ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv' },
        body: file,
      }))
      setPreview(previewOnly)
      if (!previewOnly) refresh()
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWorking(false)
    }
  }

  if (selected !== null) return <ProspectProfile key={selected} id={selected} onBack={() => onSelect(null)} />

  return <div className="prospect-page">
    <div className="intake">
      <section className="card">
        <h2>Add a company</h2>
        <form onSubmit={add}>
          <label>Company name<input name="name" maxLength={200} required /></label>
          <label>Website<input name="website" maxLength={2048} placeholder="example.com" required /></label>
          <label>Industry<input name="industry" maxLength={100} /></label>
          <label>Location<input name="location" maxLength={180} /></label>
          <button disabled={working}>Save company</button>
        </form>
      </section>
      <section className="card">
        <h2>Import companies</h2>
        <p>Choose a UTF-8 CSV or Excel .xlsx file up to 16 MB with name and website columns. Excel uses the first visible worksheet.</p>
        <label className="file-label">Company file<input type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={working} onChange={event => {
          setFile(event.currentTarget.files?.[0] ?? null)
          setReport(null)
          setError('')
        }} /></label>
        <div className="row-actions">
          <button disabled={!file || working} onClick={() => void importProspects(true)}>Preview file</button>
          {preview && report && <button disabled={working} onClick={() => void importProspects(false)}><Upload size={16} />Import companies</button>}
        </div>
        {report && <div role="status">
          <p>{report.rows} rows · {report.duplicates} duplicates · {report.invalid} invalid{preview ? '' : ' · ' + report.added + ' added'}</p>
          {report.errors.length > 0 && <ul>{report.errors.map(error => <li key={error.line}>Line {error.line}. {error.message}</li>)}</ul>}
          {report.sample.length > 0 && <ul>{report.sample.map((row, index) => <li key={index}>{row.name} · {row.website}{row.duplicate && ' · Duplicate'}</li>)}</ul>}
        </div>}
      </section>
    </div>
    {error && <p className="alert" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    <section className="card">
      <div className="table-top">
        <label>Search companies<input value={query} onChange={event => { setOffset(0); setQuery(event.target.value) }} /></label>
        <a className="download" href="/api/prospects/export"><Download size={16} />Export all CSV</a>
      </div>
      {loadError ? <p className="alert" role="alert">{loadError} <button onClick={refresh}>Retry</button></p>
        : !list ? <p role="status">Loading companies…</p>
        : !list.items.length ? <p>{query ? 'No companies match this search.' : 'Add a company or import a company file to get started.'}</p>
        : <>
          <div className="table-scroll">
            <table><thead><tr><th>Company</th><th>Website</th><th>Industry</th><th>Location</th></tr></thead>
              <tbody>{list.items.map(company => <tr key={company.id}>
                <th scope="row"><button className="text-button" onClick={() => onSelect(company.id)}>{company.name}</button></th><td><a href={company.website} target="_blank" rel="noreferrer">{company.domain}</a></td>
                <td>{company.industry || '—'}</td><td>{company.location || '—'}</td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="table-top pagination">
            <span>{offset + 1}–{Math.min(offset + pageSize, list.total)} of {list.total}</span>
            <div className="row-actions">
              <button disabled={offset === 0} onClick={() => setOffset(value => value - pageSize)}>Previous</button>
              <button disabled={offset + pageSize >= list.total} onClick={() => setOffset(value => value + pageSize)}>Next</button>
            </div>
          </div>
        </>}
    </section>
  </div>
}
