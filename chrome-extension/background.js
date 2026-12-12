const BASE = 'http://127.0.0.1:8765/api/extension/'
const ALARM = 'sync-captures'
const MAX_QUEUE = 300
let ongoing = Promise.resolve()

function serialize(operation) {
  const result = ongoing.then(operation)
  ongoing = result.catch(() => {})
  return result
}

function restrictStorage() {
  return chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
}

async function start() {
  await restrictStorage()
  if (!await chrome.alarms.get(ALARM)) {
    await chrome.alarms.create(ALARM, { periodInMinutes: 1 })
  }
}

chrome.runtime.onInstalled.addListener(start)
chrome.runtime.onStartup.addListener(start)

async function localRequest(path, token, body) {
  const headers = new Headers()
  if (token) headers.set('Authorization', 'Bearer ' + token)
  if (body) headers.set('Content-Type', 'application/json')
  const response = await fetch(BASE + path, {
    method: body ? 'POST' : 'GET',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  })
  const data = await response.json()
  if (!response.ok) {
    const error = new Error(typeof data.detail === 'string' ? data.detail : 'The local service rejected the request.')
    error.status = response.status
    throw error
  }
  return data
}

async function sync() {
  const state = await chrome.storage.local.get({ queue: [], token: '', tokenExpiresAt: 0, latest: null })
  if (!state.token || state.tokenExpiresAt <= Date.now()) {
    return { connection: 'Pairing required', pending: state.queue.length, latest: state.latest }
  }

  try {
    if (!state.queue.length) await localRequest('status', state.token)
    while (state.queue.length) {
      const batch = state.queue.slice(0, 20)
      const response = await localRequest('sync', state.token, { items: batch })
      const delivered = new Map(response.items.map(item => [item.key, item.id]))
      if (batch.some(item => !delivered.has(item.idempotency_key))) throw new Error('Incomplete sync acknowledgement.')
      if (state.latest && delivered.has(state.latest.key)) {
        state.latest.id = delivered.get(state.latest.key)
      }
      state.queue = state.queue.filter(item => !delivered.has(item.idempotency_key))
      await chrome.storage.local.set({ queue: state.queue, latest: state.latest })
    }
    return { connection: 'Connected', pending: 0, latest: state.latest }
  } catch (error) {
    if (error.status === 401) {
      await chrome.storage.local.remove(['token', 'tokenExpiresAt'])
      return { connection: 'Pairing required', pending: state.queue.length, latest: state.latest }
    }
    return {
      connection: error.status ? 'Sync rejected' : 'Local service unavailable',
      pending: state.queue.length,
      latest: state.latest,
    }
  }
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === ALARM) void serialize(sync).catch(() => {})
})

async function handle(message) {
  await start()
  switch (message.type) {
    case 'status':
      return sync()
    case 'pair': {
      const result = await localRequest('pair', '', { code: message.code })
      await chrome.storage.local.set({
        token: result.access_token,
        tokenExpiresAt: Date.now() + result.expires_in * 1000,
      })
      return sync()
    }
    case 'save': {
      const { queue } = await chrome.storage.local.get({ queue: [] })
      if (queue.length >= MAX_QUEUE) throw new Error('Sync the queued captures before saving more.')
      const record = { ...message.capture, idempotency_key: crypto.randomUUID(), captured_at: new Date().toISOString() }
      await chrome.storage.local.set({
        queue: [...queue, record],
        latest: { key: record.idempotency_key, name: record.name },
      })
      return sync()
    }
    case 'profile': {
      const { token } = await chrome.storage.local.get({ token: '' })
      return localRequest('prospects/' + encodeURIComponent(message.id), token)
    }
    case 'research': {
      const { token } = await chrome.storage.local.get({ token: '' })
      return localRequest('research', token, { prospect_id: message.id, keywords: String(message.keywords).split(',').slice(0, 20) })
    }
    case 'note': {
      const { token } = await chrome.storage.local.get({ token: '' })
      return localRequest('notes', token, { prospect_id: message.id, text: message.text })
    }
    default:
      throw new Error('Unknown request.')
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL("/"))) return false
  serialize(() => handle(message)).then(data => reply({ data }), error => reply({ error: error.message }))
  return true
})
