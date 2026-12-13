# Driftcall

An English Windows x64 desktop app for hanging out with friends. Version 1.0.6 includes private servers, friend requests, direct messages, group voice, video and live screen sharing.

## Join a group

1. Install the Windows setup file from the owner. The per-user installer adds a desktop shortcut. The build has no Windows publisher certificate.
2. Select **Create account** and enter your friend's invitation. On the provisioned owner PC, the first invite is already filled in. The first registration owns The Hangout.
3. Choose **Invite friends** to copy a reusable code. An existing user can press **+** and **Join with an invite code**.
4. Join **Lounge** for voice. **Share screen** lists individual windows and full displays. Windows system audio is optional and can include other apps and the call itself.
5. The title bar checks for updates on launch. Click the version to check again. Choose **Install & restart** when a newer release is offered. Finish calls before updating. A compact update reuses the previous Windows installer when possible. If the cached copy is missing or incompatible, you can approve a full download. New installations use the full setup file from GitHub.

## Stream quality

The share picker offers **Sharp HD** for text and desktop apps (1080p, 60 FPS, 16 Mbps), **Smooth** for movement (1080p, 60 FPS, 12 Mbps), **Data saver** and **High detail**. Sharp HD replaces the old personal default of 720p, 60 FPS, 6 Mbps and Detail. Older profiles with that exact combination also move to Sharp HD. You can select the previous values again. Other personal combinations and saved server defaults stay in place.

The overlay shows the encoded or received dimensions, FPS and video bitrate. The sender also sees CPU or network limits reported by WebRTC. Detail favors resolution even if frames arrive more slowly. Motion can reduce resolution in steps when the sender is under sustained pressure and increase it after recovery. Driftcall stops scaling down at 720p for HD sources. Small windows, hardware and network conditions can still limit delivered quality.

## Server settings

Select the gear beside the server name, next to the boost and invite icons. Everyone can view the settings. Owners and admins can rename the server and save changes for members. The ping in the header appears during a voice call on this server.

- **Voice quality** sets the microphone bitrate ceiling for new channels and channels following the server default. Changes reach connected microphones without rejoining. Custom channel bitrates stay in place unless you select **Apply to all voice channels**. To return one channel to the shared rate, open its gear and choose **Server default**. The baseline is 64 kbps. Boosts enable higher rates up to 256 kbps.
- **Screen sharing** starts on **Personal** to preserve each member's preferences. Choose **Data saver** for 720p at 30 FPS, **Smooth** for 1080p at 60 FPS or **High detail** for 1440p at 60 FPS. Change individual values for a custom default up to 2160p at 60 FPS and 64 Mbps. Motion prioritizes frame rate. Detail prioritizes resolution.
- Click **Save changes**. The next share dialog in this server starts with these values. The person sharing can change them for that share or choose **Use my settings**. Active shares, open pickers, direct calls and other servers keep their settings. The network and hardware determine the delivered quality.

## Calls and settings

- **Close to tray**. The window's **X** hides Driftcall. Your microphone, camera and screen share keep their current state. Click the tray icon to reopen Driftcall or right-click for call controls, settings and **Quit Driftcall**.
- A green ring around each speaking participant's avatar follows live voice activity in the current call. It remains visible in the sidebar while you browse messages.
- Click the sliders next to your profile to choose your microphone and speakers before joining or during a call. **Test mic** shows a local level meter. **Test speakers** plays two tones. **Apply changes** saves the device selection and volume on this PC.
- Click a channel's gear to see its settings. Owners and admins can edit its name, topic and voice bitrate. The bitrate sets the microphone encoder's upper limit for updated clients. Anyone can mute desktop alerts for a text channel on this PC.

## Profiles and expressions

- Click your avatar at the lower left and choose **Edit profile**. Choose **Global profile** or the current server at the top. Set your display name, status, bio and pronouns in **Details**. **Artwork** accepts a separate avatar, banner and background, including animated GIFs up to 8 MiB each. A server profile can be reset to the global profile.
- In **Frames**, preview 20 animated designs on your profile and at voice-list size. Pick a design or **Remove frame**, then **Save changes**. Frames respect reduced motion. **Effects** controls banner animation and name styles.
- Right-click a member in the voice list, call, roster or chat to see their avatar, banner, background, status and actions. Use **Shift+F10** on a focused member for keyboard access. Open their profile, message them, manage a friendship or copy their ID. In the same call, **Mute for me** and **User volume** change only your playback. Authorized moderators can also open a removal confirmation.
- Click a member in the roster or a name in chat to open their profile. The original host owner can use **Grant VIP** and **Remove VIP** there. Royal, Eclipse and Prism are special looks for VIPs. Permanent VIPs can lend three friends 14-day passes from their profiles. No payment is required.
- Open **GIFs → Tenor**, enter a search, pick a GIF to preview and select **Send GIF**. **Save** puts a copy in **My GIFs → Favorites** on this PC. Your draft stays in the composer. Searches go directly to the Tenor website in a separate browser session. Only a GIF you send goes to the chat server as an attachment. The picker uses the site's GIF rendition within the 8 MiB inline preview limit. Availability depends on access to Tenor and its page layout. [Google retired the Tenor API](https://support.google.com/tenor/answer/10455265?hl=en) on June 30, 2026.
- **My GIFs** also has 40 original reactions available without Tenor. The other tabs include 320 stickers and 16 animated emoji. Star favorites, revisit recent items or choose **Add** to import artwork. Selecting a local tile sends it immediately. Use **Add reaction** on a message for animated super reactions.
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

On the owner PC, run `npm run publish:windows -- 1.0.7` with the next version number to build and publish a desktop update. Keep previous installers and their block maps in `release/` for [differential updates](ops/README.md#desktop-updates). The publisher signs a manifest with the local Ed25519 key, then uses OpenSSH to transfer the release files to the configured host. The server exposes the new manifest after the installer checksums match. Use `npm run publish:windows -- --upload-only` to retry the same transfer. GitHub source and release publication are separate from in-app updates.

The update signing key is outside the repository. It defaults to `~/.ssh/driftcall_release_ed25519.pem`. Set `DRIFTCALL_RELEASE_KEY` to use another path. Preserve the private key offline. Losing it or changing the pinned TLS identity requires redistributing a client that trusts the new identity.

See [release verification and test results](ops/VALIDATION.md) for measured frame rates, test conditions and untested hardware.
