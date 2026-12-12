const byId = id => document.getElementById(id)
let capture
let activeProspect

async function send(type, fields = {}) {
  const result = await chrome.runtime.sendMessage({ type, ...fields })
  if (result.error) throw new Error(result.error)
  return result.data
}

function renderStatus(state) {
  byId('connection').textContent = state.connection
  byId('pending').textContent = state.pending ? state.pending + ' captures waiting to sync' : ''
  byId('pairing').open = state.connection === 'Pairing required'
  activeProspect = state.latest?.id
  if (!activeProspect) byId('profile').hidden = true
}

function capturePublicMetadata() {
  const clean = (value, max) => String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, max)
  const canonical = document.querySelector('link[rel="canonical"]')?.href
  let url = new URL(location.pathname, location.origin)
  if (canonical) {
    try {
      const parsed = new URL(canonical)
      if (parsed.origin === location.origin) url = new URL(parsed.pathname, parsed.origin)
    } catch {}
  }
  const mailto = Array.from(document.querySelectorAll('a[href^="mailto:"]')).find(link => link.getClientRects().length > 0 && getComputedStyle(link).visibility === 'visible')
  const email = mailto?.getAttribute('href')?.slice(7).split('?')[0] ?? ''
  const company = document.querySelector('meta[property="og:site_name"]')?.content
  if (!url.hostname.includes('.') || !/[a-z]/i.test(url.hostname.split('.').at(-1)) || url.href.length > 2048) return null
  return {
    name: clean(company || document.title || location.hostname, 200),
    website: url.href,
    description: clean(document.querySelector('meta[name="description"]')?.content, 2000),
    public_email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? email : '',
  }
}

async function updateProfile() {
  if (!activeProspect) return
  const record = await send('profile', { id: activeProspect })
  byId('profile-name').textContent = record.prospect.name
  byId('review-score').textContent = record.review.score == null ? '' :
    'Lead score: ' + record.review.score + '/100 · ' + record.review.report.priority
  for (const [id, items] of [
    ['sources', record.sources.map(row => row.url)],
    ['notes', record.notes.map(row => row.text)],
  ]) {
    byId(id).replaceChildren(...items.map(item => {
      const li = document.createElement('li')
      li.textContent = item
      return li
    }))
  }
  byId('profile').hidden = false
}

function run(action) {
  return async event => {
    event?.preventDefault()
    byId('feedback').textContent = ''
    const button = event?.submitter ?? event?.currentTarget
    if (button instanceof HTMLButtonElement) button.disabled = true
    try {
      await action()
    } catch (error) {
      byId('feedback').textContent = error.message
    } finally {
      if (button instanceof HTMLButtonElement) button.disabled = false
    }
  }
}

byId('extension-id').value = chrome.runtime.id
byId('panel').hidden = new URLSearchParams(location.search).has('panel')
byId('panel').onclick = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  await chrome.sidePanel.open({ windowId: tab.windowId })
  window.close()
}

function updateKeywordScore() {
  if (!capture) return
  const terms = [...new Set(byId('keywords').value.toLowerCase().split(',').map(term => term.trim()).filter(Boolean))].slice(0, 20)
  const corpus = [capture.name, capture.website, capture.description].join(' ').toLowerCase()
  const matches = terms.filter(term => corpus.includes(term)).length
  byId('keyword-score').textContent = terms.length ? 'Keyword fit: ' + Math.round(100 * matches / terms.length) + '%' : ''
}

byId('keywords').oninput = updateKeywordScore
byId('research').onclick = run(async () => {
  if (!activeProspect) return
  await send('research', { id: activeProspect, keywords: byId('keywords').value })
  await updateProfile()
  byId('feedback').textContent = 'Analysis updated.'
})

byId('dashboard').onclick = () => chrome.tabs.create({ url: 'http://127.0.0.1:8765/' })
byId('pair').onsubmit = run(async () => {
  renderStatus(await send('pair', { code: byId('code').value.trim() }))
  byId('code').value = ''
  await updateProfile()
})
byId('sync').onclick = run(async () => {
  renderStatus(await send('status'))
  await updateProfile()
})
byId('capture').onclick = run(async () => {
  capture = undefined
  byId('preview').hidden = true
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id || !/^https?:\/\//.test(tab.url || '')) throw new Error('Open a company website first.')
  const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: capturePublicMetadata })
  if (!result) throw new Error('Page details are unavailable.')
  capture = result
  byId('name').textContent = capture.name
  byId('domain').textContent = new URL(capture.website).hostname
  byId('description').textContent = capture.description
  byId('public-email').textContent = capture.public_email
  updateKeywordScore()
  byId('preview').hidden = false
})
byId('save').onclick = run(async () => {
  if (!capture) return
  const state = await send('save', { capture })
  capture = undefined
  byId('preview').hidden = true
  renderStatus(state)
  byId('feedback').textContent = state.pending ? 'Capture queued on this device.' : 'Prospect saved.'
  await updateProfile()
})
byId('add-note').onsubmit = run(async () => {
  if (!activeProspect) return
  await send('note', { id: activeProspect, text: byId('note').value })
  byId('note').value = ''
  await updateProfile()
  byId('feedback').textContent = 'Note saved.'
})
void run(async () => {
  const state = await send('status')
  renderStatus(state)
  if (state.connection === 'Connected') await updateProfile()
})()
