import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync, existsSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:https'
import { createServer } from 'node:http'
import { randomBytes, createHash } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'
import { TokenVerifier } from 'livekit-server-sdk'
import { start } from './index.mjs'

const random = () => randomBytes(32).toString('hex')

test('Driftcall HTTPS integration', { timeout: 30000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'driftcall-test-'))
  const config = {
    HOST: '127.0.0.1',
    PORT: 0,
    DB: join(dir, 'test.sqlite'),
    UPDATES: dir,
    TLS_CERT: join(dir, 'cert.pem'),
    TLS_KEY: join(dir, 'key.pem'),
    INVITE: random(),
    LK_KEY: random(),
    LK_SECRET: random(),
  }
  const exe = join(dir, 'Setup-1.0.exe')
  const manifest = join(dir, 'latest.json')
  const gitOpenSSL = 'C:/Program Files/Git/usr/bin/openssl.exe'
  execFileSync(
    existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-keyout',
      config.TLS_KEY,
      '-out',
      config.TLS_CERT,
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
    ],
    { stdio: 'pipe' },
  )
  writeFileSync(exe, 'installer')
  writeFileSync(manifest, '{"version":"1.0"}')
  const ca = readFileSync(config.TLS_CERT)
  const upstream = createServer((req, res) => {
    if (req.url.startsWith('/rtc')) res.end('valid')
    else res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
  })
  const media = new WebSocketServer({ server: upstream })
  media.on('connection', (ws) => ws.on('message', (data) => ws.send(data)))
  upstream.listen(0, config.HOST)
  await once(upstream, 'listening')
  config.LK_PORT = upstream.address().port
  let app = start(config)
  await once(app, 'listening')
  const sockets = new Set()
  t.after(async () => {
    for (const ws of sockets) ws.terminate()
    for (const ws of media.clients) ws.terminate()
    app.close()
    await once(app, 'close')
    upstream.close()
    await once(upstream, 'close')
    for (const path of [exe, manifest, config.DB, config.TLS_CERT, config.TLS_KEY]) unlinkSync(path)
    if (existsSync(join(dir, 'attachments'))) rmdirSync(join(dir, 'attachments'))
    rmdirSync(dir)
  })
  function fetch(path, body, token, expected = 200, meta) {
    return new Promise((resolve, reject) => {
      const headers = { 'content-type': 'application/json', origin: 'null' }
      if (token) headers.authorization = 'Bearer ' + token
      if (meta) {
        headers['content-type'] = 'application/octet-stream'
        headers['x-drift-meta'] = Buffer.from(JSON.stringify(meta)).toString('base64')
        headers['content-length'] = body.length
      }
      const req = request(
        {
          host: config.HOST,
          port: app.address().port,
          ca,
          path,
          headers,
          method: body ? 'POST' : 'GET',
        },
        (res) => {
          let data = ''
          res.setEncoding('utf8')
          res.on('data', (chunk) => {
            data += chunk
          })
          res.on('end', () => {
            if (res.statusCode !== expected)
              return reject(new Error(`${path} got ${res.statusCode} expected ${expected}`))
            if (res.headers['access-control-allow-origin'] !== '*') return reject(new Error('CORS'))
            resolve(data)
          })
        },
      )
      req.on('error', reject)
      req.end(meta ? body : body ? JSON.stringify(body) : undefined)
    })
  }
  const call =
    (token) =>
    async (action, body = {}, status) =>
      JSON.parse(await fetch('/api/' + action, body, token, status))
  const anon = call(null)
  const password = random()
  const register = (username) => anon('register', { username, password, invite: config.INVITE })
  const open = async (path) => {
    const ws = new WebSocket(`wss://127.0.0.1:${app.address().port}${path}`, { ca })
    sockets.add(ws)
    await once(ws, 'open')
    return ws
  }
  async function connect(token) {
    const ws = await open('/ws')
    const ready = once(ws, 'message')
    ws.send(JSON.stringify({ type: 'auth', token }))
    assert.equal(JSON.parse((await ready)[0]).type, 'ready')
    return ws
  }
  function waitEvent(ws, type) {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('No ' + type + ' event')), 2000)
      function handler(raw) {
        const data = JSON.parse(raw)
        if (data.type !== type) return
        clearTimeout(timeout)
        ws.off('message', handler)
        resolve(data)
      }
      ws.on('message', handler)
    })
  }

  await t.test('health, update and invalid auth responses', async () => {
    assert.equal(JSON.parse(await fetch('/health')).ok, true)
    assert.equal(await fetch('/updates/latest.json'), '{"version":"1.0"}')
    assert.equal(await fetch('/updates/Setup-1.0.exe'), 'installer')
    await fetch('/updates/../test.sqlite', null, null, 404)
    await anon('state', {}, 401)
    await anon('register', { username: 'ada', password, invite: 'wrong' }, 400)
    const ws = await open('/ws')
    ws.send(JSON.stringify({ type: 'auth', token: 'bad' }))
    assert.equal((await once(ws, 'close'))[0], 4001)
  })
  const adaToken = (await register('ada')).token
  const kaiToken = (await register('kai')).token
  const samToken = (await register('sam')).token
  const ada = call(adaToken),
    kai = call(kaiToken),
    sam = call(samToken)
  const adaWs = await connect(adaToken),
    kaiWs = await connect(kaiToken)
  const {
    servers: [home],
    me: a,
  } = await ada('state')
  const { me: k } = await kai('state')
  const { me: s } = await sam('state')
  const [chat, voice] = home.channels

  await t.test('first invite ownership, sessions, presence and profile', async () => {
    assert.equal(home.members.find((m) => m.userId === a).role, 'owner')
    assert.equal(home.members.find((m) => m.userId === k).role, 'member')
    await anon('register', { username: 'Ada', password, invite: home.invite }, 409)
    await anon('login', { username: 'ada', password: random() }, 401)
    const { token } = await anon('login', { username: 'Ada', password })
    assert.equal((await call(token)('state')).me, a)
    await call(token)('logout')
    await call(token)('state', {}, 401)
    await kai('profile', { displayName: 'Kai', status: 'Ready' })
    const friend = (await ada('state')).users.find((u) => u.id === k)
    assert.ok(friend.online)
    assert.equal(friend.displayName, 'Kai')
    assert.equal(friend.status, 'Ready')
  })

  await t.test('animated profiles, scoped identity, VIP styles and owner grants', async () => {
    const data = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
    const { id } = await kai('uploadPicture', { data })
    await ada('picture', { id }, 404)
    await ada('profile', { avatar: id }, 403)
    await kai('profile', {
      avatar: id,
      background: id,
      banner: id,
      bio: 'hello',
      effect: 'meteor',
      pronouns: 'they',
      accent: '#deb4f8',
    })
    assert.equal((await ada('picture', { id })).data, data)
    await kai('profile', { serverId: home.id, status: 'Legacy global' })
    assert.equal((await ada('state')).users.find((u) => u.id === k).status, 'Legacy global')
    await kai('profile', { scope: 'server', serverId: home.id, displayName: 'On stage', status: 'Hello' })
    const st = await ada('state')
    assert.equal(st.users.find((u) => u.id === k).displayName, 'Kai')
    assert.equal(st.servers[0].members.find((m) => m.userId === k).look.displayName, 'On stage')
    await kai('profile', { scope: 'server', serverId: home.id, reset: true })
    await kai('profile', { decoration: 'royal' }, 403)
    await kai('vip', { userId: k, vip: true }, 403)
    await ada('vip', { userId: k, vip: true })
    await kai('profile', { decoration: 'royal', effect: 'eclipse', nameStyle: 'prism' })
    assert.equal((await ada('state')).users.find((u) => u.id === k).effect, 'eclipse')
    await ada('vip', { userId: k, vip: false })
    assert.equal((await ada('state')).users.find((u) => u.id === k).effect, '')
    await kai('profile', { status: 'Ready' })
    assert.equal((await ada('state')).users.find((u) => u.id === k).avatar, id)
  })
  await t.test('server boosts are shared, portable and independent of admin rights', async () => {
    const data = { serverId: home.id }
    await kai('boost', data)
    await kai('boost', data)
    await kai('boost', data, 400)
    assert.deepEqual((await ada('state')).servers[0].boosts, [k, k])
    const setRate = (audioBitrate) =>
      ada('editChannel', { channelId: voice.id, name: 'Lounge', audioBitrate })
    await setRate(256)
    assert.equal((await kai('state')).servers[0].channels[1].audioBitrate, 256)
    await kai('boost', { ...data, remove: true })
    assert.deepEqual((await ada('state')).servers[0].boosts, [k])
    assert.equal((await kai('state')).servers[0].channels[1].audioBitrate, 192)
    await setRate(64)
  })
  await t.test('messages, replies, files, search, reactions, toggles, edit, delete', async () => {
    const channelId = chat.id
    const typing = waitEvent(kaiWs, 'typing')
    adaWs.send(JSON.stringify({ type: 'typing', channelId }))
    assert.equal((await typing).userId, a)
    const got = waitEvent(kaiWs, 'messages')
    const { message } = await ada('send', { channelId, text: 'Hi!' })
    const messageId = message.id
    assert.equal((await got).messageId, messageId)
    await kai('edit', { messageId, text: 'HI' }, 403)
    await kai('delete', { messageId }, 403)
    await ada('edit', { messageId, text: 'Hello' })
    await kai('pin', { messageId })
    await kai('react', { messageId, emoji: '👍' })
    await kai('react', { messageId, emoji: '!🎉' })
    assert.ok(
      (await ada('messages', { channelId })).messages[0].reactions.some(
        (r) => r.emoji === '!🎉' && r.userIds.includes(k),
      ),
    )
    await kai('react', { messageId, emoji: '!🎉' })
    const filtered = await ada('messages', { channelId, search: 'HELLO', pinned: true })
    assert.deepEqual(filtered.messages[0].reactions[0], { emoji: '👍', userIds: [k] })
    await kai('react', { messageId, emoji: '👍' })
    const file = { name: 'pic.bin', data: Buffer.from('test').toString('base64') }
    const reply = (await kai('send', { channelId, replyTo: messageId, text: '', file })).message
    assert.deepEqual(reply.file, { name: 'pic.bin', size: 4 })
    assert.deepEqual(await ada('file', { messageId: reply.id }), file)
    assert.equal((await kai('messages', { channelId, before: reply.id })).messages[0].reactions.length, 0)
    assert.equal((await kai('messages', { channelId, after: messageId })).messages[0].replyTo, messageId)
    await ada('delete', { messageId })
    assert.equal((await kai('messages', { channelId })).messages[0].replyTo, null)
    await ada('delete', { messageId: reply.id })
  })

  await t.test('friends, private DMs and access boundaries', async () => {
    await kai('friend', { username: 'ada' })
    assert.deepEqual((await ada('state')).incoming, [k])
    await ada('friend', { username: 'kai' })
    assert.deepEqual((await kai('state')).friends, [a])
    await ada('pass', { userId: k })
    assert.equal((await kai('state')).users.find((u) => u.id === k).vip, true)
    await kai('pass', { userId: s }, 403)
    await ada('pass', { userId: k, revoke: true })
    assert.equal((await kai('state')).users.find((u) => u.id === k).vip, false)
    const dm = await kai('dm', { userId: a })
    assert.deepEqual(await ada('dm', { userId: k }), dm)
    const { message } = await kai('send', { ...dm, text: 'Private', file: { name: 'a', data: 'YQ==' } })
    await sam('messages', dm, 403)
    await sam('file', { messageId: message.id }, 403)
    await sam('voice', dm, 403)
    await ada('delete', { messageId: message.id }, 403)
    await ada('send', { channelId: chat.id, text: 'Invalid reply', replyTo: message.id }, 400)
    await ada('unfriend', { userId: k })
    assert.deepEqual((await kai('state')).friends, [])
  })

  await t.test('streamed file, restricted download and deletion', async () => {
    const { channelId } = await kai('dm', { userId: a })
    const data = Buffer.alloc(8388609, 65)
    const meta = { name: 'session.bin', text: 'Session file', channelId }
    const { message } = JSON.parse(await fetch('/api/upload', data, kaiToken, 200, meta))
    assert.equal(message.file.size, data.length)
    assert.equal((await ada('messages', { channelId })).messages.at(-1).file.size, data.length)
    const payload = { messageId: message.id }
    await sam('download', payload, 403)
    assert.equal(await fetch('/api/download', payload, adaToken), data.toString())
    await kai('delete', payload)
    await kai('download', payload, 404)
  })
  if (process.env.DRIFTCALL_LARGE_TEST === '1')
    await t.test('1 GB streamed without buffering the complete file', async () => {
      const size = 1_000_000_000
      const options = { host: config.HOST, port: app.address().port, ca, method: 'POST' }
      const chunk = randomBytes(1_000_000)
      const sent = createHash('sha256')
      const upload = request({
        ...options,
        path: '/api/upload',
        headers: {
          authorization: 'Bearer ' + adaToken,
          'content-length': size,
          'x-drift-meta': Buffer.from(JSON.stringify({ channelId: chat.id, name: 'payload.bin' })).toString(
            'base64',
          ),
        },
      })
      const ack = once(upload, 'response')
      for (let i = 0; i < 1000; i++) {
        sent.update(chunk)
        if (!upload.write(chunk)) await once(upload, 'drain')
      }
      upload.end()
      const [response] = await ack
      let result = ''
      for await (const part of response) result += part
      const { message } = JSON.parse(result)
      assert.equal(message.file.size, size)
      const download = request({
        ...options,
        path: '/api/download',
        headers: { authorization: 'Bearer ' + kaiToken, 'content-type': 'application/json' },
      })
      const started = once(download, 'response')
      download.end(JSON.stringify({ messageId: message.id }))
      const [stream] = await started
      const got = createHash('sha256')
      for await (const part of stream) got.update(part)
      await ada('delete', { messageId: message.id })
      assert.equal(got.digest('hex'), sent.digest('hex'))
    })
  await t.test('voice presence, channel-scoped JWT and RTC reverse proxy', async () => {
    const channelId = voice.id
    const changed = waitEvent(kaiWs, 'state')
    adaWs.send(JSON.stringify({ type: 'voice', channelId, streaming: true }))
    await changed
    const peer = (await kai('state')).users.find((u) => u.id === a)
    assert.equal(peer.voiceId, channelId)
    assert.equal(peer.streaming, true)
    const { token } = await ada('voice', { channelId })
    const grant = await new TokenVerifier(config.LK_KEY, config.LK_SECRET).verify(token)
    assert.equal(grant.sub, String(a))
    assert.equal(grant.video.room, 'channel-' + channelId)
    assert.equal(grant.video.roomJoin, true)
    assert.equal(await fetch('/rtc/validate'), 'valid')
    const signal = await open('/rtc/v1?access_token=' + token)
    const echoed = once(signal, 'message')
    signal.send('connect')
    assert.equal((await echoed)[0].toString(), 'connect')
    signal.close()
    await assert.rejects(open('/rtc?access_token=invalid'), /403/)
    adaWs.send(JSON.stringify({ type: 'voice', channelId: null }))
  })

  await t.test('private servers, role checks and revoked signaling access', async () => {
    const group = await sam('createServer', { name: 'Shelter' })
    const server = (await sam('state')).servers.find((item) => item.id === group.serverId)
    const invite = server.invite
    const channelId = server.channels[1].id
    const channel = { ...group, name: 'extra', type: 'text' }
    await ada('messages', { channelId }, 403)
    await ada('createChannel', channel, 403)
    await ada('join', { invite })
    await ada('createChannel', channel, 403)
    await sam('role', { ...group, userId: a, role: 'admin' })
    await ada('createChannel', channel)
    await ada('kick', { ...group, userId: s }, 403)
    const { token } = await ada('voice', { channelId })
    await sam('kick', { ...group, userId: a })
    await ada('voice', { channelId }, 403)
    await assert.rejects(open('/rtc?access_token=' + token), /403/)
    await ada('join', { invite }, 400)
  })

  await t.test('settings use the channel’s actual server and reach other members', async () => {
    assert.equal(voice.audioBitrate, 64)
    const change = { channelId: voice.id, name: 'Studio', topic: 'Music', audioBitrate: 96 }
    const other = await kai('createServer', { name: 'Other group' })
    await kai('editChannel', { ...change, serverId: other.serverId }, 403)
    const changed = waitEvent(kaiWs, 'state')
    await ada('editChannel', change)
    await changed
    const edited = (await kai('state')).servers[0].channels.find((c) => c.id === voice.id)
    assert.deepEqual(edited, {
      id: voice.id,
      type: 'voice',
      name: 'Studio',
      topic: 'Music',
      audioBitrate: 96,
      usesServerBitrate: false,
    })
    await ada('editChannel', { ...change, name: 'Bad rate', audioBitrate: -42 }, 400)
    await ada('role', { serverId: home.id, userId: k, role: 'admin' })
    await kai('editChannel', { channelId: chat.id, name: 'social', topic: 'Plan a session' })
    assert.equal((await ada('state')).servers[0].channels[0].topic, 'Plan a session')
  })

  const stream = { height: 1080, fps: 60, mbps: 12, priority: 'motion' }
  await t.test(
    'server quality edits are scoped, atomic, shared and limited by available boosts',
    async () => {
      assert.deepEqual(home.quality, { audioBitrate: 64, stream: null })
      assert.equal(voice.usesServerBitrate, true)
      const body = { serverId: home.id, name: 'Headquarters', audioBitrate: 192, stream }
      const read = async () => (await ada('state')).servers[0]
      const other = (await kai('state')).servers[1]
      await sam('editServer', body, 403)
      await ada('editServer', { ...body, serverId: other.id }, 403)
      await ada('editServer', { ...body, audioBitrate: 256 }, 400)
      for (const bad of [{ height: 900 }, { fps: 45 }, { mbps: 10 }, { priority: 'other' }])
        await kai('editServer', { ...body, stream: { ...stream, ...bad }, applyToAll: true }, 400)
      const original = await read()
      assert.equal(original.name, home.name)
      assert.deepEqual(original.quality, home.quality)
      const changed = waitEvent(adaWs, 'state')
      await kai('editServer', body)
      await changed
      const updated = await read()
      assert.equal(updated.name, body.name)
      assert.deepEqual(updated.quality, { audioBitrate: 192, stream })
      assert.equal(updated.channels[1].audioBitrate, 96)
      assert.deepEqual((await kai('state')).servers[1], other)
      await ada('createChannel', { serverId: home.id, type: 'voice', name: 'Games' })
      const games = (await read()).channels.at(-1)
      assert.equal(games.usesServerBitrate, true)
      assert.equal(games.audioBitrate, 192)
      await kai('boost', { serverId: home.id, remove: true })
      const capped = await read()
      assert.equal(capped.quality.audioBitrate, 128)
      assert.equal(capped.channels.at(-1).audioBitrate, 128)
      await ada('editServer', { serverId: home.id, stream: null })
      await kai('boost', { serverId: home.id })
      assert.deepEqual((await read()).quality, { audioBitrate: 192, stream: null })
    },
  )

  await t.test('a voice channel can inherit the default individually or with the whole server', async () => {
    const read = async () => (await sam('state')).servers[0]
    const body = { channelId: voice.id, name: 'Studio', topic: 'Music' }
    await ada('editChannel', { ...body, audioBitrate: 0 })
    assert.equal((await read()).channels[1].audioBitrate, 192)
    await ada('editChannel', { ...body, audioBitrate: 48 })
    await ada('editServer', { serverId: home.id, audioBitrate: 96, stream })
    const before = await read()
    assert.equal(before.channels[1].audioBitrate, 48)
    assert.equal(before.channels.at(-1).audioBitrate, 96)
    await ada('editServer', { serverId: home.id, applyToAll: true })
    const after = await read()
    assert.equal(after.channels[1].topic, 'Music')
    assert.deepEqual(after.channels[0], before.channels[0])
    for (const channel of after.channels.filter((c) => c.type === 'voice')) {
      assert.equal(channel.usesServerBitrate, true)
      assert.equal(channel.audioBitrate, 96)
    }
  })

  await t.test('logout closes socket and restart retains sessions and messages', async () => {
    const closed = once(kaiWs, 'close')
    await kai('logout')
    assert.equal((await closed)[0], 4001)
    await kai('state', {}, 401)
    await ada('send', { channelId: chat.id, text: 'Persist' })
    adaWs.close()
    await once(adaWs, 'close')
    app.close()
    await once(app, 'close')
    app = start(config)
    await once(app, 'listening')
    assert.equal((await ada('messages', { channelId: chat.id })).messages[0].text, 'Persist')
    const group = (await ada('state')).servers[0]
    assert.equal(group.name, 'Headquarters')
    assert.deepEqual(group.quality, { audioBitrate: 96, stream })
    const saved = group.channels[1]
    assert.equal(saved.usesServerBitrate, true)
    assert.equal(saved.name, 'Studio')
    assert.equal(saved.audioBitrate, 96)
    assert.equal((await ada('state')).users.find((u) => u.id === k).bio, 'hello')
  })
})
