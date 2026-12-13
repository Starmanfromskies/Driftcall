# Driftcall

An English Windows x64 desktop app for hanging out with friends. Version 1.0.3 includes private servers, friend requests, direct messages, group voice, video and live screen sharing.

## Join a group

1. Install the Windows setup file from the owner. The per-user installer adds a desktop shortcut. The build has no Windows publisher certificate.
2. Select **Create account** and enter your friend's invitation. On the provisioned owner PC, the first invite is already filled in. The first registration owns The Hangout.
3. Choose **Invite friends** to copy a reusable code. An existing user can press **+** and **Join with an invite code**.
4. Join **Lounge** for voice. **Share screen** lists individual windows and full displays. Windows system audio is optional and can include other apps and the call itself.
5. The title bar checks for updates on launch. Click the version to check again. Choose **Install & restart** when a newer release is offered.

## Calls and settings

- **Close to tray**. The window's **X** hides Driftcall. Your microphone, camera and screen share keep their current state. Click the tray icon to reopen Driftcall or right-click for call controls, settings and **Quit Driftcall**.
- A green ring around each speaking participant's avatar follows live voice activity in the current call. It remains visible in the sidebar while you browse messages.
- Click the sliders next to your profile to choose your microphone and speakers before joining or during a call. **Test mic** shows a local level meter. **Test speakers** plays two tones. **Apply changes** saves the device selection and volume on this PC.
- Click a channel's gear to see its settings. Owners and admins can edit its name, topic and voice bitrate. The bitrate sets the microphone encoder's upper limit for updated clients. Anyone can mute desktop alerts for a text channel on this PC.

## Profiles and expressions

- Click your avatar at the lower left and choose **Edit profile**. Choose **Global profile** or the current server at the top. Set your display name, status, bio and pronouns in **Details**. **Artwork** accepts a separate avatar, banner and background, including animated GIFs up to 8 MiB each. **Effects** previews avatar decorations, banner animation and name styles. A server profile can be reset to the global profile.
- Click a member in the roster or a name in chat to open their profile. The original host owner can use **Grant VIP** and **Remove VIP** there. Royal, Eclipse and Prism are special looks for VIPs. Permanent VIPs can lend three friends 14-day passes from their profiles. No payment is required.
- Open **GIFs** beside the message box to search 40 original reaction GIFs, 320 stickers and 16 animated emoji. Star favorites, revisit recent items or choose **Add** to import your own artwork on this PC. Select a tile to send it immediately. Chat drafts stay in the composer. Use **Add reaction** on a message for animated super reactions.
- The gear beside your account opens 24 themes, accent and background tint controls and six window and tray icons. The desktop shortcut retains the installer icon.
- Use the gem beside the server name to assign or take back either of your two boosts. One boost adds 192 kbps to the voice channel settings. Two add 256 kbps. Reducing the boost count lowers the active ceiling until the boosts return.
- Open **Soundboard** in a call to play an included sound, import up to five seconds of a clip, or choose an entrance sound. Camera blur and image backgrounds run on this device using the bundled segmentation model.

## Features and limits

- Persistent channels and DMs, messages up to 4,000 characters, typing, live unread badges, message search, pins, replies, edits, deletion, emoji reactions, files up to 1 GB and desktop notifications. Media previews are available up to 8 MiB. Larger files use a streamed transfer.
- Member profiles, custom status, friend requests, server membership, owner and admin roles, channel creation and member removal with invite rotation.
- Group and direct calls, mute, deafen, per-person volume, camera, device selection, noise suppression, focused-window push-to-talk via right Ctrl, stream focus and full screen.
- Live voice-server ping appears beside the call name. It refreshes every two seconds, even while muted or in text chat. A dash means no current reading.
- Select 720p, 1080p, 1440p or 2160p, 30 or 60 FPS and a 2–64 Mbps ceiling. Motion favors frame rate. Detail favors resolution. The overlay measures encoded or received video. Hardware and network conditions determine delivered quality.
- Designed for small groups. No third-party bot platform, mobile apps, paid features, public discovery, federated accounts or full Discord compatibility. There is no email recovery service.
- TLS protects API traffic and WebRTC encrypts media in transit. This is a server-mediated service. Messages, attachments and profile data are readable by the host administrator. No end-to-end encryption claim.

## Build and operate

Use Node 24, npm, Git for Windows and a Windows x64 build host. Run `npm ci`, `npm test`, `npm run typecheck` and `npm run build`. The output is under `release/`. The frontend runs from local files with an isolated Electron preload bridge. The host, TLS certificate pin and update verification key are in `desktop/`. Only the public certificate and public verification key are in Git.

The server uses Node 24 with SQLite, WebSockets and a private LiveKit signaling endpoint. See [the API](server/API.md) and [deployment notes](ops/README.md). The voice and text data stores are independent of any other application on the host.

On the owner PC, run `npm run publish:windows -- 1.0.4` with the next version number to build and publish a desktop update. The publisher signs a manifest with the local Ed25519 key, then uses OpenSSH to transfer it and the installer to the configured host. The server exposes the new manifest after the installer checksum matches. Use `npm run publish:windows -- --upload-only` to retry the same transfer. GitHub source and release publication are separate from in-app updates.

The update signing key is outside the repository. It defaults to `~/.ssh/driftcall_release_ed25519.pem`. Set `DRIFTCALL_RELEASE_KEY` to use another path. Preserve the private key offline. Losing it or changing the pinned TLS identity requires redistributing a client that trusts the new identity.

See [release verification and test results](ops/VALIDATION.md) for measured frame rates, test conditions and untested hardware.
