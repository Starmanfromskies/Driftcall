import { promisify } from 'node:util'
import { scrypt } from 'node:crypto'
const hashPassword = promisify(scrypt)

export function administration({
  db,
  all,
  get,
  run,
  transaction,
  events,
  looks,
  fleet,
  diagnostics,
  entitlements,
  id,
  text,
  random,
  requireValue: check,
  api,
  member,
  createServer,
  failures,
}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS suspended(userId INTEGER PRIMARY KEY REFERENCES users);
    CREATE TABLE IF NOT EXISTS admin_log(id INTEGER PRIMARY KEY, at INTEGER, actor INTEGER, operation TEXT, target TEXT);
    CREATE TABLE IF NOT EXISTS admin_sessions(hash TEXT PRIMARY KEY REFERENCES sessions ON DELETE CASCADE);
  `)
  const owner = () => get("SELECT userId FROM members WHERE role='owner' ORDER BY serverId LIMIT 1")?.userId
  function guard(session) {
    check(
      session.userId === owner() &&
        get(
          'SELECT 1 FROM admin_sessions a JOIN sessions s USING(hash) WHERE hash=? AND expires>?',
          session.hash,
          Date.now(),
        ),
      'Sign in with the current Lucid owner account.',
      403,
    )
  }
  function dashboard() {
    const users = all(
      `SELECT u.id,username,displayName,status,joined,vip,expires AS passUntil,
      EXISTS(SELECT 1 FROM suspended WHERE userId=u.id) AS suspended,
      (SELECT count(*) FROM sessions WHERE userId=u.id AND expires>?) AS sessions
      FROM users u LEFT JOIN people p ON u.id=p.userId LEFT JOIN passes t ON u.id=t.userId AND expires>? ORDER BY u.id`,
      Date.now(),
      Date.now(),
    )
    const files = new Map(
      all(
        'SELECT userId,sum(size) bytes FROM large_files JOIN messages ON messageId=messages.id GROUP BY userId',
      ).map((r) => [r.userId, r.bytes]),
    )
    const overrides = entitlements ? entitlements.allUserOverrides() : new Map()
    for (const user of users) {
      const role = entitlements ? entitlements.userRole(user.id) : null
      Object.assign(user, events.presence(user.id), {
        bytes: files.get(user.id) ?? 0,
        roleId: role?.id ?? 'user',
        role: entitlements ? entitlements.roleBadge(role) : null,
        featureOverrides: overrides.get(user.id) ?? {},
      })
    }
    const servers = all(
      "SELECT id,name,invite,(SELECT userId FROM members WHERE serverId=s.id AND role='owner') AS owner FROM servers s ORDER BY id",
    )
    for (const s of servers) {
      s.members = all(
        'SELECT userId,role,(SELECT count(*) FROM boosts b WHERE b.userId=m.userId AND b.serverId=m.serverId) boosts FROM members m WHERE serverId=?',
        s.id,
      )
      s.channels = all('SELECT id,name,type FROM channels WHERE serverId=?', s.id)
      s.nodeId = fleet.route(s.id)
    }
    return {
      users,
      owner: owner(),
      servers,
      nodes: fleet.report(),
      roles: entitlements ? entitlements.listRoles() : [],
      diagnostics: diagnostics ? diagnostics.list(40) : [],
      log: all('SELECT * FROM admin_log ORDER BY id DESC LIMIT 100'),
    }
  }
  function end(uid) {
    for (const { id: cid } of all(
      "SELECT id FROM channels WHERE type!='text' AND (a=? OR b=? OR serverId IN (SELECT serverId FROM members WHERE userId=?))",
      uid,
      uid,
      uid,
    )) {
      if (events.inRoom(uid, cid) || fleet.allowed(uid, cid, fleet.assigned(cid))) events.kick(uid, [cid])
    }
    for (const row of all('DELETE FROM sessions WHERE userId=? RETURNING hash', uid)) events.logout(row.hash)
  }
  async function admin(session, b) {
    guard(session)
    const op = b.op
    if (op === 'dashboard') return dashboard()
    if (op === 'diagnosticsList') return { reports: diagnostics ? diagnostics.list(b.limit) : [] }
    if (op === 'diagnosticsGet') {
      check(diagnostics, 'Diagnostics unavailable.', 501)
      return diagnostics.detail(b.reportId)
    }
    if (op === 'diagnosticsClear') {
      check(diagnostics, 'Diagnostics unavailable.', 501)
      diagnostics.clear()
      run(
        'INSERT INTO admin_log(at,actor,operation,target) VALUES(?,?,?,?)',
        Date.now(),
        session.userId,
        op,
        'All diagnostic reports',
      )
      return {}
    }
    const sid = b.serverId,
      uid = b.userId
    const server =
      sid == null ? null : get("SELECT userId FROM members WHERE serverId=? AND role='owner'", id(sid))
    const user = uid == null ? null : get('SELECT username FROM users WHERE id=?', id(uid))
    if (sid != null) check(server, 'Community not found.')
    if (uid != null) check(user, 'Account not found.')
    let extraTarget = ''
    if (['nodeAdd', 'nodeToggle', 'nodeRemove', 'nodeRename', 'updates'].includes(op)) {
      fleet.manage(op, b)
    } else if (op === 'roleCreate') {
      const created = entitlements.createRole(b)
      extraTarget = 'Role ' + created.name
    } else if (op === 'roleUpdate') {
      const updated = entitlements.updateRole(b)
      extraTarget = 'Role ' + updated.name
    } else if (op === 'roleDelete') {
      const removed = entitlements.deleteRole(b)
      extraTarget = 'Role ' + removed
    } else if (op === 'roleRestoreDefaults') {
      entitlements.restoreDefaultRoles()
      extraTarget = 'Default roles'
    } else if (op === 'password' || op === 'create') {
      check(
        typeof b.password === 'string' && b.password.length >= 8 && b.password.length <= 256,
        'Use 8–256 password characters.',
      )
      const salt = random(16),
        hash = await hashPassword(b.password, salt, 64)
      guard(session)
      if (op === 'create') {
        check(server && member(server.userId, sid) === 'owner', 'Select an existing community.')
        const name = text(b.username, 32, 2)
        check(
          /^[A-Za-z0-9._-]+$/.test(name) && !get('SELECT 1 FROM users WHERE username=?', name),
          'Invalid or duplicate username.',
        )
        transaction(() => {
          const key = run(
            'INSERT INTO users(username,displayName,salt,hash) VALUES(?,?,?,?)',
            name,
            name,
            salt,
            hash,
          ).lastInsertRowid
          run('INSERT INTO people(userId,joined) VALUES(?,?)', key, Date.now())
          run("INSERT INTO members VALUES(?,?,'member')", sid, key)
        })
      } else {
        check(user && uid !== owner(), 'Change your own password in Lucid.')
        run('UPDATE users SET salt=?,hash=? WHERE id=?', salt, hash, uid)
        failures.delete(user.username.toLowerCase())
        end(uid)
      }
    } else if (op === 'community') {
      check(user && !get('SELECT 1 FROM suspended WHERE userId=?', uid), 'Choose an active owner.')
      transaction(() => createServer(uid, text(b.name)))
    } else if (op === 'invite') {
      check(server)
      run('UPDATE servers SET invite=? WHERE id=?', random(16), sid)
    } else if (
      [
        'role',
        'kick',
        'transfer',
        'editServer',
        'deleteServer',
        'createChannel',
        'deleteChannel',
        'editChannel',
      ].includes(op)
    ) {
      check(server)
      if (op === 'transfer')
        check(!get('SELECT 1 FROM suspended WHERE userId=?', id(uid)), 'Account is suspended.')
      if (op === 'editChannel' || op === 'deleteChannel')
        check(get('SELECT 1 FROM channels WHERE id=? AND serverId=?', id(b.channelId), sid))
      await api({ userId: server.userId }, op, b)
    } else {
      check(user, 'Choose an account.')
      switch (op) {
        case 'profile':
          looks.update(uid, { displayName: b.displayName, status: b.status }, true)
          break
        case 'clearProfile':
          if (sid) looks.update(uid, { scope: 'server', serverId: sid, reset: true }, true)
          else
            transaction(() => {
              run('DELETE FROM profiles WHERE userId=?', uid)
              run("UPDATE users SET displayName=username,status='' WHERE id=?", uid)
            })
          break
        case 'vip':
          looks.grant(owner(), b)
          break
        case 'userRole':
          extraTarget = 'Role ' + entitlements.assignRole(uid, b.roleId)
          looks.revokeStyle(uid)
          break
        case 'userFeatureOverride':
          entitlements.setUserOverrides(uid, b)
          extraTarget = b.feature ? 'Feature ' + b.feature : 'Feature overrides'
          looks.revokeStyle(uid)
          break
        case 'userFeatureReset':
          entitlements.resetUserOverrides(uid)
          extraTarget = 'Reset overrides'
          looks.revokeStyle(uid)
          break
        case 'pass':
          check(
            uid !== owner() && !get('SELECT 1 FROM people WHERE userId=? AND vip=1', uid),
            'Already permanent VIP.',
          )
          if (b.revoke) run('DELETE FROM passes WHERE userId=?', uid)
          else run('INSERT OR REPLACE INTO passes VALUES(?,?,?)', owner(), uid, Date.now() + 14 * 86400000)
          break
        case 'boost':
          looks.boost(uid, b, true)
          break
        case 'addMember':
          check(server && !member(uid, sid), 'Already a member.')
          run("INSERT INTO members VALUES(?,?,'member')", sid, uid)
          break
        case 'unlock':
          failures.delete(user.username.toLowerCase())
          break
        case 'disconnect': {
          const cid = events.presence(uid).voice?.voiceId
          if (cid) events.kick(uid, [cid])
          break
        }
        case 'suspend':
          check(uid !== owner(), 'Cannot suspend the Lucid owner.')
          run('INSERT OR IGNORE INTO suspended VALUES(?)', uid)
          end(uid)
          break
        case 'resume':
          run('DELETE FROM suspended WHERE userId=?', uid)
          break
        case 'logout':
          end(uid)
          break
        default:
          check(false, 'Unknown operation.')
      }
    }
    const target = [
      uid && 'User ' + uid,
      sid && 'Community ' + sid,
      b.nodeId != null && 'Node ' + b.nodeId,
      op === 'nodeAdd' && b.host,
      op === 'create' && b.username,
      extraTarget,
    ]
      .filter(Boolean)
      .join(' · ')
    run(
      'INSERT INTO admin_log(at,actor,operation,target) VALUES(?,?,?,?)',
      Date.now(),
      session.userId,
      op,
      target,
    )
    events.changed()
    return {}
  }
  return { owner, admin }
}
