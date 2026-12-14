import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from 'node:http'
import { connect, createServer } from 'node:net'
import { once } from 'node:events'
import transport from '../desktop/transport.cjs'
test('route preference allows small jitter, drops lost links and picks a lower latency relay', () => {
  const direct = { host: 'core', ms: 90 }
  const near = { host: 'near', ms: 24, edge: {} }
  const unstable = { host: 'unstable', ms: Infinity, edge: {} }
  assert.deepEqual(transport.rank([direct, near, unstable]), [near, direct])
  assert.equal(transport.rank([near, { ...direct, ms: 48 }], 'core')[0].host, 'core')
  assert.equal(transport.rank([near, unstable], 'unstable')[0].host, 'near')
})
test('browser bridge serves only the core and carries data in both directions', async (t) => {
  const echo = createServer((s) => s.pipe(s)).listen(0, '127.0.0.1')
  await once(echo, 'listening')
  let hits = 0
  const bridge = await transport.bridge({ host: 'core.test' }, async () => {
    hits++
    const s = connect(echo.address().port, '127.0.0.1')
    await once(s, 'connect')
    return s
  })
  t.after(() => {
    bridge.close()
    echo.close()
  })
  const open = async (path) => {
    const r = request({ hostname: '127.0.0.1', port: bridge.address().port, path, method: 'CONNECT' })
    const upgrade = once(r, 'connect')
    r.end()
    return (await upgrade)[1]
  }
  await assert.rejects(open('other.test:443'))
  await assert.rejects(open('core.test:80'))
  const client = await open('core.test:443')
  client.write('test bytes')
  assert.equal(String((await once(client, 'data'))[0]), 'test bytes')
  assert.equal(hits, 1)
  client.destroy()
})
