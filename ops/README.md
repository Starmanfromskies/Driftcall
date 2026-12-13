# Driftcall operations

## First installation

The reference server is Ubuntu 24.04 x64 with systemd. The client talks to the IP in desktop/host.json. It checks the public TLS certificate bundled in desktop/server.crt. A browser without that certificate will not automatically trust the service.

1. Fetch the [Node 24.20.0 x64 archive](https://nodejs.org/dist/v24.20.0/node-v24.20.0-linux-x64.tar.xz) as node.tar.xz and the [LiveKit 1.14.0 archive](https://github.com/livekit/livekit/releases/download/v1.14.0/livekit_1.14.0_linux_amd64.tar.gz) as lk.tgz into a private staging directory. The checked hashes are in prepare.sh.
2. On a new machine run `bash prepare.sh <public-ip>` as root from that directory. It creates a service account, runtime, fresh TLS identity, media credentials and a first-use invitation. Existing deployments retain /etc/driftcall and /var/lib/driftcall. Restore the original certificate and key for existing clients.
3. Place server/*.mjs and server/package*.json in /opt/driftcall/server. Set `PATH=/opt/driftcall/runtime/bin:$PATH` and run `npm ci --omit=dev --ignore-scripts` in that directory. Install the two .service files into /etc/systemd/system. Run `systemctl daemon-reload` then `systemctl enable --now drift-media driftcall`.
4. The Node service owns TCP 443. LiveKit signaling is on loopback TCP 7880. Media uses UDP 7882 with TCP 7881 fallback. See [LiveKit ports](https://docs.livekit.io/transport/self-hosting/ports-firewall/). Keep unrelated services on their existing ports.
5. On a fresh deployment, copy the public certificate to desktop/server.crt, update the fingerprint and host in desktop/host.json and allowed connections in index.html. Supply a matching Ed25519 release verification key and protect the private key separately. Deliver the first invitation privately to the owner or place only its value in the owner profile at %APPDATA%/Driftcall/owner-invite. The app removes this file after successful sign-in.
6. Verify `curl --cacert desktop/server.crt https://<public-ip>/health` returns a true ok value. Test registration in an isolated database, then check text, audio and a moving test window with two clients. Read actual received FPS in the overlay. No live owner registration is needed for this test.

## Maintenance and recovery

Version 1.0.5 adds shared server quality. Install `server/store.mjs` and `server/customization.mjs` together over the 1.0.3 backend before distributing updated clients. Keep the prior files and a consistent private SQLite snapshot. Restart `driftcall.service` and check HTTPS health. The media service needs no restart. Verify the new `server_quality` table and the [two-profile checks](VALIDATION.md). Existing voices keep their explicit channel rates. Stream defaults remain personal until an owner or admin saves a preset.

For a server rollback to 1.0.3, stop the chat service, take a fresh snapshot and restore both prior modules. Convert any zero inheritance markers to positive channel rates before restarting the older code. The following statement materializes the saved server rate for those rows. The previous server applies its usual boost cap. Channels without a settings row return to the older 64 kbps default. Leave `server_quality` intact for a future upgrade.

```sql
UPDATE channel_settings
SET audioBitrate=coalesce((
  SELECT q.audioBitrate FROM channels c JOIN server_quality q ON q.serverId=c.serverId
  WHERE c.id=channel_settings.channelId
),64)
WHERE audioBitrate=0;
```

Version 1.0.3 adds `server/customization.mjs` alongside `index.mjs` and `store.mjs`. Install all three together. The server creates the additional SQLite tables on startup. Profile images and files up to 8 MiB stay in SQLite. Larger attachments use the `attachments` directory beside the configured database. The service creates that directory on demand. Include it with the database in a consistent snapshot. Track free disk space, especially on hosts with multiple large uploads. To roll back the server, restore the previous code files together and restart the chat service. Keep the new tables and attachments intact. Older servers cannot serve large files or profile artwork.

- Inspect `systemctl status drift-media driftcall` and service logs. Track free disk space because attachments share the SQLite file. Use the SQLite backup API for a consistent copy or stop the service before copying the database and WAL files. Store database copies, TLS material and service.env outside Git.
- For a server update keep the previous server directory, package lock and consistent database snapshot. Install dependencies from the new lock, restart driftcall and check health. To roll back, restore the previous server directory and restart it. Restore data only after reviewing changes made since the snapshot.
- Publishing a desktop version does not restart the chat service. To withdraw an update, restore the previous signed latest.json with its matching installer. Already updated clients only accept a higher version, so ship the corrected code with a new version.
- Windows Authenticode and the in-app Ed25519 signature serve different purposes. This build verifies the in-app manifest and SHA-256 after download. It does not have a public Authenticode certificate.
