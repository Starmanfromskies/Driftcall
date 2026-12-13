# Windows release 1.0.5 validation

Checked on Windows on 13 December 2026. All 20 standard tests and TypeScript passed. The optional 1 GB check remained off. Server tests cover owner and admin saves, access control, atomic updates, isolation, inherited and explicit rates, changing boosts and persistence after a restart.

- Two separate Electron profiles connected to temporary accounts and a private test room on the Iran host. With generated audio, both microphone senders changed from a 48 kbps channel override to the server's 128 kbps limit and then 96 kbps without rejoining. The regular member could view the saved values. The owner could change them.
- **Smooth** opened the member's picker at 1080p, 60 FPS, 12 Mbps and Motion. Switching between personal and shared values worked. The synthetic moving test pattern requested 1920 × 1080 at 60 FPS. The actual sender had 12,000,000 bps and 60 FPS ceilings. Receiver samples ranged from 640 × 360 at startup to 1920 × 1080 across runs. Sustained frame rate and physical capture on two PCs were not measured.
- Changing the server preset during sharing left the active stream running. The next picker used the new preset. A later change with that picker open preserved the pending selection. The PC retained its original preferences. The member also received custom 2160p, 60 FPS and 48 Mbps defaults. This verified synchronization only for 4K.
- The gear and dialog fit at 1000 × 660. To repeat, open the server gear in an owner profile during a call, change the bitrate and preset, save, then open the gear and share picker as a second member. Compare both microphone senders and the next picker with the selected values.

## Windows release 1.0.4 validation

Checked on Windows on 13 December 2026. All 18 standard `npm test` checks and the TypeScript check passed. This release changes the desktop client only. The optional 1 GB transfer test was left off.

- Two isolated Electron profiles used temporary accounts on the Iran host with a separate database and voice rooms. The client opened live Tenor web results for `dancing cat` and `خنده`. Selecting a GIF opened a preview. Saving added it to **My GIFs → Favorites**, sending displayed it on the other client and the chat draft stayed intact. Switching tabs and pressing Escape removed the embedded view. The picker also switched from **Stickers** to **My GIFs** correctly.
- The second user saved an animated avatar, banner, background and Phoenix frame. The first client saw the frame in the voice sidebar and the artwork in the right-click card. With generated audio, a local playback change to 62%, mute and unmute produced volume values of 0.62, 0 and 0.62. **View profile** and **Message** opened their destinations.
- Separate UI fixtures exercised frame selection and removal, VIP access, reduced motion, narrow windows, keyboard navigation, friendship actions and moderation confirmation. The gallery has 20 designs. Check the speaking ring at both voice-list and full-call sizes when changing frame artwork.
- Live search depends on the Tenor website and network reachability. To repeat the check, search in **GIFs → Tenor**, select an animated result, save it and send it to a second account. Verify animation in chat, the original draft and the saved favorite. Use **My GIFs** when Tenor is unavailable. These checks used one PC and synthetic audio. Physical audio quality and access from other networks remain unverified.

## Windows release 1.0.3 validation

Checked on 13 December 2026 on Windows. The standard `npm test` suite has 15 checks. An additional local HTTPS streaming test ran with `DRIFTCALL_LARGE_TEST=1` and compared SHA-256 after a 1,000,000,000-byte round trip. All 16 checks passed after the delete handler was changed to await attachment removal. TypeScript and the x64 installer build passed.

- Two disposable Windows profiles used a temporary chat database and isolated voice rooms on the Iran host. The second account displayed the other user's uploaded GIF avatar, animated banner and background. A server profile changed the displayed name for both members. Granting VIP enabled the badge on the second account. A repeat on the final server code checked the scoped name, custom color change, GIF delivery and both microphone senders at the selected boosted ceiling of 192 kbps.
- A GIF search and favorite, inline GIF playback, a sticker, an animated emoji, opening a profile from chat and remote receipt of a soundboard cue passed. A streamed 8,420,262-byte attachment matched the original after download from a second profile. The 1 GB check used local HTTPS only.
- Isolated Electron tests checked server-profile reset, reduced motion, narrow windows, personal expression imports, super reactions, custom clips, entrance sounds, and background processing with synthetic camera input. The segmentation model also ran from a packaged archive. A simulated capture publisher received 3840 × 2160 at 60 FPS and a 48 Mbps ceiling.
- Physical mic, speaker and camera quality and sustained 4K performance across two independent PCs remain unverified. For a listening test, join a voice channel with two updated clients, play a short cue, choose an entrance sound, rejoin and verify both output routing and deafen. For a stream test, compare the receiver's measured resolution and FPS with the sender's requested settings.

## Windows release 1.0.2 validation

Checked on 13 December 2026 on Windows. Run `npm test` with Node 24 to repeat the twelve automated checks. The integration suite now checks channel permissions, persistence and updates to another member's view.

- Two disposable Electron profiles used an isolated chat database and a dedicated room on the deployed media host. The second profile received the new topic and channel name. Both microphone senders used the selected 96 kbps ceiling. The first sender was checked again after a live switch to 48 kbps and reflected the new limit.
- A generated tone triggered the speaking rings. Muting or silencing the source cleared the corresponding ring. Resuming the signal brought it back. The microphone meter responded, the speaker test completed with system playback suppressed and the saved levels persisted. The remote audio element followed live output volume changes.
- Exercised close-to-tray, mute, unmute, deafen, return to call and leave through the actual Electron menu handlers. A separate window fixture checked quit, second launch and simulated update and session end paths.
- For a hardware check, use a second Windows PC. Choose each device, confirm the two speaker tones play on the selected output and verify the input level and speech with your friend. Hide the window with **X**, try the tray controls with the mouse, then use **Quit Driftcall**. Physical playback, hardware switching and this two-PC check remain unverified.

## Windows release 1.0.1 validation

Checked on 13 December 2026 with a disposable Electron profile, synthetic microphone, temporary chat database and isolated voice room on the deployed Iran media server. The sidebar showed 98 ms in the call and 56 ms while muted in text chat. Both readings matched the selected WebRTC connection's [currentRoundTripTime](https://developer.mozilla.org/en-US/docs/Web/API/RTCIceCandidatePairStats/currentRoundTripTime) converted to milliseconds. The room name truncated at minimum width without moving the ping or leave control offscreen. Leaving removed the indicator.

Run `npm test` with Node 24 to repeat the eleven automated checks. The new tests cover candidate selection, millisecond conversion, missing measurements, subscriber fallback and disconnection. To verify the UI, join Lounge, mute, view a text channel, return to voice, then leave. The reading should remain visible while connected and disappear on leaving.

## Windows release 1.0.0 validation

Checked on 13 December 2026 using two isolated Electron profiles on one Windows PC, the deployed LiveKit instance and a separate temporary SQLite chat service on the Iran host. Test accounts, messages and the temporary service were removed. The main account database was kept separate throughout.

- Eight automated tests passed with Node 24.20.0. Run `npm test` to repeat the HTTPS, WebSocket, authorization, chat, file, persistence and simulated signaling checks. The integration suite uses a temporary certificate generated by OpenSSL.
- Two clients registered, exchanged messages, sent and accepted a friend request, joined a private call and joined Lounge. Both stayed connected while browsing text chat. A generated audio tone and camera canvas replaced physical input devices. The receiver played audio and displayed video.
- The Windows picker listed a full display. Only a separate moving test window was actually streamed. The remote client rendered the window and stopped receiving when sharing ended. At the 720p Detail setting, recorded one-second samples ranged from 21 to 61 FPS. At 1080p Detail, another test measured 3–10 FPS. Motion mode reached 60 FPS at reduced resolution. These measurements vary with available bandwidth and load. A steady 1080p60 or 1440p60 session, an actual full-monitor broadcast, system audio, physical input and independent PCs remain unverified.
- The one-click NSIS installer ran under the current Windows user. The installed archive hash matched the packaged archive. The installed app displayed owner onboarding and the pinned host returned a successful health response. The private GitHub release and the server both received the same 121,932,145-byte executable.
- Verify the live manifest against this checkout with `node ops/verify-update.cjs`. Include `--download` to download and hash the full installer without starting it. The check also exercises rejection of modified size and digest values.

For a real-device check, use a second Windows PC on a separate connection. Join the same voice channel, confirm two-way speech, share only a test window, then switch to an empty display. Compare receiving stats in Motion and Detail modes, test both mute and deafen, stop sharing and verify the remote window disappears.

## In-app upgrade

A disposable client reporting version 0.9.9 detected 1.0.0, downloaded the signed update and launched the setup program. The test driver timed out looking for the progress label as the client exited. Windows confirmed the setup process and the newly started installed Driftcall window. The downloaded installer matched the SHA-256 of the GitHub asset and server copy. The installed archive matched the packaged archive and the provisioned owner invitation remained available. This exercised reinstallation over the same packaged version on one PC.
