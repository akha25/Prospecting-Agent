import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import vm from 'node:vm'

test('service worker retains a capture while offline and removes it after a successful retry', async () => {
  const script = await readFile(new URL('../chrome-extension/background.js', import.meta.url), 'utf8')
  const stored = { token: 'test-token', tokenExpiresAt: Date.now() + 3600000 }
  const values = () => structuredClone(stored)
  const origin = 'chrome-extension://' + 'a'.repeat(32)
  let onMessage
  let alarm
  let offline = true
  const attempts = []
  const chrome = {
    runtime: {
      id: 'a'.repeat(32),
      getURL: value => origin + value,
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener(callback) { onMessage = callback } },
    },
    storage: {
      local: {
        async setAccessLevel() {},
        async get(defaults) { return { ...defaults, ...values() } },
        async set(update) { Object.assign(stored, structuredClone(update)) },
        async remove(keys) { for (const key of keys) delete stored[key] },
      },
    },
    alarms: {
      async get() { return {} },
      onAlarm: { addListener(callback) { alarm = callback } },
    },
  }
  vm.runInNewContext(script, {
    chrome, Headers, AbortSignal, crypto, encodeURIComponent,
    fetch: async (url, request) => {
      assert.equal(url, 'http://127.0.0.1:8765/api/extension/sync')
      assert.equal(request.credentials, 'omit')
      assert.equal(request.headers.get('Authorization'), 'Bearer test-token')
      const { items } = JSON.parse(request.body)
      attempts.push(items.map(item => item.idempotency_key))
      if (offline) throw new Error('Connection refused')
      return Response.json({ items: items.map(item => ({ key: item.idempotency_key, id: 7 })) })
    },
  })
  const send = message => new Promise(resolve => {
    assert.equal(onMessage(message, { id: chrome.runtime.id, url: origin + '/popup.html' }, resolve), true)
  })
  const capture = await send({ type: 'save', capture: { name: 'Example', website: 'https://example.com/' } })
  assert.equal(capture.data.pending, 1)
  assert.equal(capture.data.connection, 'Local service unavailable')
  offline = false
  alarm({ name: 'sync-captures' })
  for (let i = 0; i < 20 && stored.queue.length; i++) await new Promise(resolve => setTimeout(resolve, 10))
  assert.deepEqual(attempts[0], attempts[1])
  assert.equal(stored.queue.length, 0)
  assert.equal(stored.latest.id, 7)
})
