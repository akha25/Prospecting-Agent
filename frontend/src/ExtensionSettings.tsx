import { useState, type FormEvent } from 'react'
import { api } from './api'

export function ExtensionSettings() {
  const [code, setCode] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  async function createCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCode('')
    setStatus('')
    setError('')
    setWorking(true)
    const fields = new FormData(event.currentTarget)
    try {
      const result = await api<{ code: string }>('/settings/extension/pairing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extension_id: String(fields.get('extension_id')).trim() }),
      })
      setCode(result.code)
    } catch (failure) {
      setError((failure as Error).message)
    } finally {
      setWorking(false)
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code)
      setStatus('Pairing code copied.')
    } catch {
      setStatus('Select the code and copy it.')
    }
  }

  return <section className="card wide pairing-card">
    <h2>Pair your Chrome extension</h2>
    <p>Copy the extension ID from its popup. Generate a code here, then enter it in the popup within five minutes.</p>
    <form onSubmit={createCode}>
      <label>Extension ID<input name="extension_id" pattern="[a-p]{32}" required autoComplete="off" /></label>
      <button disabled={working}>Generate pairing code</button>
    </form>
    {code && <div className="pairing-code">
      <label>Pairing code<input value={code} readOnly /></label>
      <button onClick={() => void copyCode()}>Copy code</button>
    </div>}
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="alert">{error}</p>}
  </section>
}
