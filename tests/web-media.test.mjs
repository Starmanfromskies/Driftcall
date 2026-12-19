import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  canUseVideoPiP,
  defaultNoiseModeForPlatform,
  isIosEnv,
  isMobileWebEnv,
  isVideoInPiP,
  roomOptionsForPlatform,
  shouldAutoReconnectOnForeground,
  supportsScreenShare,
  rememberWatchedStreams,
  restoreWatchedStreams,
  forgetWatchedStreams,
} from '../src/webMedia.ts'

const UA_IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const UA_IPADOS_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.15'
const UA_ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
const UA_DESKTOP_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'

test('isIosEnv and isMobileWebEnv accurately distinguish desktop, iOS, iPadOS, and Android', () => {
  assert.equal(isIosEnv({ userAgent: UA_IPHONE_SAFARI, maxTouchPoints: 5 }), true)
  assert.equal(isIosEnv({ userAgent: UA_IPADOS_DESKTOP, maxTouchPoints: 5 }), true)
  assert.equal(isIosEnv({ userAgent: UA_IPADOS_DESKTOP, maxTouchPoints: 0 }), false)
  assert.equal(isIosEnv({ userAgent: UA_ANDROID_CHROME, maxTouchPoints: 5 }), false)

  assert.equal(isMobileWebEnv({ platform: 'win32', userAgent: UA_IPHONE_SAFARI, viewportWidth: 390 }), false)
  assert.equal(isMobileWebEnv({ platform: 'web', userAgent: UA_IPHONE_SAFARI, viewportWidth: 390 }), true)
  assert.equal(isMobileWebEnv({ platform: 'web', userAgent: UA_ANDROID_CHROME, viewportWidth: 412 }), true)
  assert.equal(isMobileWebEnv({ platform: 'web', userAgent: UA_DESKTOP_WINDOWS, viewportWidth: 700 }), true)
  assert.equal(isMobileWebEnv({ platform: 'web', userAgent: UA_DESKTOP_WINDOWS, viewportWidth: 1280 }), false)
})

test('roomOptionsForPlatform keeps desktop unchanged, disables disconnectOnPageLeave on web, and disables webAudioMix on mobile web/iOS', () => {
  const fakeCtx = {}
  assert.deepEqual(
    roomOptionsForPlatform(
      { platform: 'win32', userAgent: UA_DESKTOP_WINDOWS, viewportWidth: 1280 },
      fakeCtx,
    ),
    {
      adaptiveStream: false,
      dynacast: false,
      webAudioMix: { audioContext: fakeCtx },
    },
  )

  assert.deepEqual(
    roomOptionsForPlatform({ platform: 'web', userAgent: UA_DESKTOP_WINDOWS, viewportWidth: 1280 }, fakeCtx),
    {
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: false,
      webAudioMix: { audioContext: fakeCtx },
    },
  )

  assert.deepEqual(
    roomOptionsForPlatform({ platform: 'web', userAgent: UA_IPHONE_SAFARI, viewportWidth: 390 }, fakeCtx),
    {
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: false,
      webAudioMix: false,
    },
  )

  assert.deepEqual(
    roomOptionsForPlatform({ platform: 'web', userAgent: UA_ANDROID_CHROME, viewportWidth: 412 }, fakeCtx),
    {
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: false,
      webAudioMix: false,
    },
  )
})

test('defaultNoiseModeForPlatform defaults mobile web and iOS to system suppression', () => {
  assert.equal(defaultNoiseModeForPlatform({ platform: 'win32', userAgent: UA_DESKTOP_WINDOWS }), 'rnnoise')
  assert.equal(
    defaultNoiseModeForPlatform({ platform: 'web', userAgent: UA_DESKTOP_WINDOWS, viewportWidth: 1280 }),
    'rnnoise',
  )
  assert.equal(
    defaultNoiseModeForPlatform({ platform: 'web', userAgent: UA_IPHONE_SAFARI, viewportWidth: 390 }),
    'system',
  )
  assert.equal(
    defaultNoiseModeForPlatform({ platform: 'web', userAgent: UA_ANDROID_CHROME, viewportWidth: 412 }),
    'system',
  )
})

test('supportsScreenShare keeps iOS web and respects getDisplayMedia capability on other web browsers', () => {
  assert.equal(supportsScreenShare({ platform: 'win32', userAgent: UA_IPHONE_SAFARI }), true)
  assert.equal(
    supportsScreenShare({ platform: 'web', userAgent: UA_IPHONE_SAFARI, hasGetDisplayMedia: true }),
    true,
  )
  assert.equal(
    supportsScreenShare({ platform: 'web', userAgent: UA_IPHONE_SAFARI, hasGetDisplayMedia: false }),
    true,
  )
  assert.equal(
    supportsScreenShare({ platform: 'web', userAgent: UA_DESKTOP_WINDOWS, hasGetDisplayMedia: true }),
    true,
  )
  assert.equal(
    supportsScreenShare({ platform: 'web', userAgent: UA_DESKTOP_WINDOWS, hasGetDisplayMedia: false }),
    false,
  )
})

test('shouldAutoReconnectOnForeground only reconnects unexpected web disconnects', () => {
  assert.equal(
    shouldAutoReconnectOnForeground({
      platform: 'web',
      disconnected: true,
      rejoining: false,
      userLeft: false,
    }),
    true,
  )
  assert.equal(
    shouldAutoReconnectOnForeground({
      platform: 'web',
      disconnected: true,
      rejoining: false,
      userLeft: true,
    }),
    false,
  )
  assert.equal(
    shouldAutoReconnectOnForeground({
      platform: 'web',
      disconnected: true,
      rejoining: true,
      userLeft: false,
    }),
    false,
  )
  assert.equal(
    shouldAutoReconnectOnForeground({
      platform: 'web',
      disconnected: false,
      rejoining: false,
      userLeft: false,
    }),
    false,
  )
  assert.equal(
    shouldAutoReconnectOnForeground({
      platform: 'win32',
      disconnected: true,
      rejoining: false,
      userLeft: false,
    }),
    false,
  )
})

test('canUseVideoPiP and isVideoInPiP detect WebKit presentation mode fallback cleanly', () => {
  assert.equal(canUseVideoPiP(null), false)
  assert.equal(isVideoInPiP(null), false)

  const safariVideo = {
    disablePictureInPicture: false,
    webkitSupportsPresentationMode: (mode) => mode === 'picture-in-picture',
    webkitPresentationMode: 'picture-in-picture',
  }
  assert.equal(canUseVideoPiP(safariVideo), true)
  assert.equal(isVideoInPiP(safariVideo), true)

  const plainVideo = {
    disablePictureInPicture: true,
    webkitSupportsPresentationMode: () => false,
    webkitPresentationMode: 'inline',
  }
  assert.equal(canUseVideoPiP(plainVideo), false)
  assert.equal(isVideoInPiP(plainVideo), false)
})

test('watched streams are restored only for the same call within the memory window', () => {
  forgetWatchedStreams()
  rememberWatchedStreams('a|General', ['7', '9'], 1000)
  assert.deepEqual(restoreWatchedStreams('a|General', 2000), ['7', '9'])
  assert.deepEqual(restoreWatchedStreams('a|Other', 2000), [])
  assert.deepEqual(restoreWatchedStreams('a|General', 1000 + 16 * 60 * 1000), [])
  rememberWatchedStreams('a|General', [], 3000)
  assert.deepEqual(restoreWatchedStreams('a|General', 3000), [])
  rememberWatchedStreams('a|General', ['7'], 4000)
  forgetWatchedStreams()
  assert.deepEqual(restoreWatchedStreams('a|General', 4000), [])
})
