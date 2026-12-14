import { turnAccess } from './relay.mjs'
import { X509Certificate } from 'node:crypto'
import { readFileSync, statfsSync } from 'node:fs'
import { freemem, totalmem, uptime, loadavg, cpus } from 'node:os'
import { isIPv4 } from 'node:net'

export function usage(path) {
  const { blocks, bavail, bsize } = statfsSync(path)
  let rx = 0,
    tx = 0
  try {
    for (const line of readFileSync('/proc/net/dev', 'utf8').trim().split('\n').slice(2)) {
      const [nic, rest] = line.split(':')
      if (nic.trim() === 'lo') continue
      const fields = rest.trim().split(/\s+/)
      rx += Number(fields[0])
      tx += Number(fields[8])
    }
  } catch {
    rx = null
    tx = null
  }
  return {
    rx,
    tx,
    memory: totalmem() - freemem(),
    ram: totalmem(),
    disk: blocks * bsize,
    free: bavail * bsize,
    load: loadavg()[0],
    cores: cpus().length,
    uptime: uptime(),
  }
}

export function bestRoute(candidates, samples, preferred) {
  const cost = (n) =>
    samples.map((p) => p?.[n.id]).map((v) => (Number.isFinite(v) && v >= 0 && v < 10000 ? v : Infinity))
  const score = (n) => Math.max(...cost(n))
  return candidates
    .filter((n) => Number.isFinite(score(n)))
    .sort(
      (a, b) => Number(b.id === preferred) - Number(a.id === preferred) || score(a) - score(b) || a.id - b.id,
    )[0]
}

export function fleet({ db, get, run, all, events, requireValue: check, config, id, text }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS nodes(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT,host TEXT UNIQUE,cert TEXT,lk TEXT UNIQUE,secret TEXT,enabled INTEGER DEFAULT 1,updates INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS routes(serverId INTEGER PRIMARY KEY REFERENCES servers ON DELETE CASCADE,nodeId INTEGER);
  `)
  const peers = new Map(),
    rooms = new Map()
  const core = { id: 0, name: 'Core', online: true }
  function nodes() {
    return [
      core,
      ...all('SELECT id,name,host,enabled FROM nodes').map((n) => ({
        ...n,
        online: !!peers.get(n.id)?.ready,
        relay: !!peers.get(n.id)?.relay,
        turn: !!peers.get(n.id)?.turn,
      })),
    ]
  }
  function publicNodes() {
    return nodes().filter((n) => !n.id || n.enabled)
  }
  function directory() {
    return { nodes: all('SELECT host,cert,updates FROM nodes WHERE enabled=1') }
  }
  function attach(socket, secret, access) {
    const row = get('SELECT id FROM nodes WHERE secret=? AND enabled=1', secret)
    if (!row) return socket.close(4003)
    const nid = row.id
    peers.get(nid)?.socket.terminate()
    const peer = { socket, seen: Date.now(), ready: false, links: new Set() }
    peers.set(nid, peer)
    const timer = setInterval(() => {
      if (Date.now() - peer.seen > 30000) socket.terminate()
    }, 10000)
    socket.on('close', () => {
      clearInterval(timer)
      for (const s of peer.links) s.destroy()
      if (peers.get(nid) === peer) {
        peers.delete(nid)
        events.changed()
      }
    })
    socket.on('message', (raw) => {
      if (peers.get(nid) !== peer) return
      try {
        const m = JSON.parse(raw)
        if (m.type === 'report') {
          const ready = m.ready === true
          peer.seen = Date.now()
          peer.stats = Object.fromEntries(
            ['rx', 'tx', 'memory', 'ram', 'disk', 'free', 'load', 'cores', 'uptime'].map((k) => [
              k,
              Number.isFinite(m.stats[k]) ? m.stats[k] : null,
            ]),
          )
          const relay = m.relay === 1
          const turn = relay && Number.isInteger(m.turn) && m.turn >= 18000 && m.turn < 30000 ? m.turn : 0
          if (ready !== peer.ready || relay !== peer.relay || turn !== peer.turn) {
            peer.relay = relay
            peer.turn = turn
            peer.ready = ready
            events.changed()
          }
          socket.send(JSON.stringify({ type: 'ack', relay: 1 }))
        } else if (m.type === 'access' && Number.isSafeInteger(m.uid) && Number.isSafeInteger(m.cid)) {
          socket.send(JSON.stringify({ request: m.request, allowed: !!access(m.uid, m.cid, nid) }))
        }
      } catch {
        socket.close(1007)
      }
    })
  }
  function acceptRelay(secret, socket) {
    const row = get('SELECT id FROM nodes WHERE secret=? AND enabled=1', secret)
    const peer = row && peers.get(row.id)
    if (!peer?.relay || peer.socket.readyState !== 1 || peer.links.size >= 4096) return
    peer.links.add(socket)
    socket.once('close', () => peer.links.delete(socket))
    return row.id
  }
  function command(nid, data) {
    const socket = peers.get(nid)?.socket
    if (socket?.readyState === 1) socket.send(JSON.stringify(data))
  }
  function moderate(uid, ids) {
    for (const cid of ids) {
      const room = rooms.get(cid)
      if (room?.node) command(room.node, { type: uid ? 'kick' : 'close', uid, cid })
      if (!uid) rooms.delete(cid)
      else {
        room?.members.delete(uid)
        room?.gateways.delete(uid)
      }
    }
  }
  function active(cid) {
    const room = rooms.get(cid)
    if (!room) return
    for (const [uid, until] of room.members)
      if (until < Date.now() && !events.inRoom?.(uid, cid)) {
        room.members.delete(uid)
        room.gateways.delete(uid)
      }
    if (room.members.size) return room
    rooms.delete(cid)
  }
  const route = (sid) => get('SELECT nodeId FROM routes WHERE serverId=?', sid)?.nodeId ?? -1
  function select(uid, c, pings, smart) {
    const existing = active(c.id)
    const candidates = publicNodes().filter((n) => n.online)
    let target
    // Modern calls default to one shared SFU. Each participant can enter through
    // a different gateway without dividing the room into isolated conferences.
    const edges = smart && publicNodes().filter((n) => n.turn && n.id !== smart.avoid)
    const via =
      edges &&
      (edges.find((n) => n.id === smart.via) ||
        (smart.alternate || !Number.isFinite(pings?.[0]) ? bestRoute(edges, [pings], -1) : null))
    const preferred = c.serverId ? route(c.serverId) : -1
    const pinned = candidates.find((n) => n.id === preferred && Number.isFinite(pings?.[n.id]))
    if (
      smart &&
      (!existing ||
        existing.node === 0 ||
        !candidates.some((n) => n.id === existing.node && Number.isFinite(pings?.[n.id])) ||
        smart.alternate)
    ) {
      target = !existing && !smart.alternate && pinned ? pinned : core
      if (existing && existing.node !== target.id) {
        const old = existing.node
        existing.node = target.id
        events.moveCall(c.id, old, target.id)
      }
    } else if (existing) {
      target = candidates.find((n) => n.id === existing.node)
      const reachable = target && (!target.id || Number.isFinite(pings?.[target.id]))
      if (!reachable && c.type === 'dm' && pings) {
        // A network may have changed since the caller's last latency report.
        const other = c.a === uid ? c.b : c.a
        target = bestRoute(candidates, [pings, events.pings(other) ?? { 0: 0 }], -1)
        check(target, 'No common call server is reachable. Check the connection and retry.', 503)
        const old = existing.node
        existing.node = target.id
        events.moveCall(c.id, old, target.id)
      } else
        check(reachable, 'Cannot reach the active call server. Check your connection or update Lucid.', 409)
    } else if (pings) {
      const samples = [pings]
      if (c.type === 'dm') samples.push(events.pings(c.a === uid ? c.b : c.a) ?? { 0: 0 })
      target = bestRoute(candidates, samples, c.serverId ? route(c.serverId) : -1)
      check(target, 'No common call server is reachable. Check the connection and retry.', 503)
    } else target = core
    const room = existing ?? { node: target.id, members: new Map(), gateways: new Map() }
    room.members.set(uid, Date.now() + 30000)
    if (via && !target.id) room.gateways.set(uid, via.id)
    else room.gateways.delete(uid)
    rooms.set(c.id, room)
    const keys = target.id
      ? get('SELECT lk,secret FROM nodes WHERE id=?', target.id)
      : { lk: config.LK_KEY, secret: config.LK_SECRET }
    const turn =
      !target.id && via
        ? turnAccess(
            { ...get('SELECT host,secret FROM nodes WHERE id=?', via.id), port: peers.get(via.id).turn },
            uid,
            c.id,
          )
        : undefined
    return { ...keys, node: target.id, host: target.host, turn }
  }
  function allowed(uid, cid, nid) {
    const room = active(cid)
    return !!room && room.node === nid && room.members.has(uid)
  }
  function release(uid, cid, nid) {
    const room = rooms.get(cid)
    if (room && room.node === nid) {
      room.members.delete(uid)
      room.gateways.delete(uid)
    }
  }
  function assigned(cid) {
    return rooms.get(cid)?.node
  }
  function setRoute(sid, nid) {
    check(nid === -1 || publicNodes().some((n) => n.id === nid), 'Unknown call server.')
    run('INSERT OR REPLACE INTO routes VALUES(?,?)', sid, nid)
  }
  function manage(action, b) {
    if (action === 'nodeAdd') {
      const host = text(b.host, 253).toLowerCase()
      check(
        isIPv4(host) || /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host),
        'Invalid domain or IPv4 address.',
      )
      check(!get('SELECT id FROM nodes WHERE host=?', host), 'This server already exists.')
      check(nodes().length <= 24, 'Server limit reached.')
      let cert
      try {
        cert = new X509Certificate(b.cert)
      } catch {}
      check(
        cert && (isIPv4(host) ? cert.checkIP(host) : cert.checkHost(host)),
        'Certificate does not match the endpoint.',
      )
      check(/^DC[a-f0-9]{20}$/.test(b.lk) && /^[a-f0-9]{64}$/.test(b.secret), 'Invalid media credentials.')
      run(
        'INSERT INTO nodes(name,host,cert,lk,secret) VALUES(?,?,?,?,?)',
        text(b.name),
        host,
        cert.toString(),
        b.lk,
        b.secret,
      )
      return
    }
    const nid = b.nodeId
    if (action === 'updates' && nid === 0) return run('UPDATE nodes SET updates=0')
    const row = get('SELECT * FROM nodes WHERE id=?', id(nid))
    check(row, 'Server not found.')
    if (action === 'updates') {
      check(row.enabled && peers.get(nid)?.ready, 'Server is offline.')
      run('UPDATE nodes SET updates=(id=?)', nid)
    } else if (action === 'nodeRename') run('UPDATE nodes SET name=? WHERE id=?', text(b.name), nid)
    else if (action === 'nodeToggle' || action === 'nodeRemove') {
      check(!row.updates, 'Switch the update origin first.')
      check(
        ![...rooms.keys()].some((cid) => {
          const r = active(cid)
          return r && (r.node === nid || [...r.gateways.values()].includes(nid))
        }),
        'Calls are still using this server.',
      )
      if (action === 'nodeRemove') run('DELETE FROM nodes WHERE id=?', nid)
      else run('UPDATE nodes SET enabled=NOT enabled WHERE id=?', nid)
      run('DELETE FROM routes WHERE nodeId=?', nid)
      peers.get(nid)?.socket.close()
    } else check(false, 'Unknown operation.')
  }
  function report() {
    for (const cid of rooms.keys()) active(cid)
    return nodes().map((n) => ({
      ...n,
      stats: n.id ? peers.get(n.id)?.stats : usage(config.DB),
      updates: n.id
        ? !!get('SELECT updates FROM nodes WHERE id=?', n.id).updates
        : !get('SELECT 1 FROM nodes WHERE updates=1'),
      connections: peers.get(n.id)?.links.size ?? 0,
      calls: [...rooms.values()].filter((r) => r.node === n.id).length,
    }))
  }
  return {
    select,
    allowed,
    release,
    assigned,
    command,
    moderate,
    attach,
    acceptRelay,
    manage,
    report,
    route,
    setRoute,
    publicNodes,
    directory,
    close() {
      for (const p of peers.values()) p.socket.terminate()
    },
  }
}
