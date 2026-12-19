import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  detectPwaState,
  dismissInstallBanner,
  getBrowserPwaState,
  isInstallBannerDismissed,
  subscribeInstallPrompt,
  triggerNativeInstall,
} from '../src/pwaInstall.ts'

const UA_IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const UA_IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/125.0.6422.80 Mobile/15E148 Safari/604.1'
const UA_IPHONE_FIREFOX =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/126.0 Mobile/15E148 Safari/605.1.15'
const UA_IPADOS_DESKTOP =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
const UA_ANDROID_CHROME =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36'
const UA_DESKTOP_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'

test('detectPwaState recognizes iPhone Safari', () => {
  const state = detectPwaState({ userAgent: UA_IPHONE_SAFARI, maxTouchPoints: 5 })
  assert.deepEqual(state, {
    isIos: true,
    isIosSafari: true,
    isIosOtherBrowser: false,
    isAndroid: false,
    isMobile: true,
    isStandalone: false,
    hasInstallPrompt: false,
    mode: 'ios-safari',
  })
})

test('detectPwaState recognizes iPhone Chrome (CriOS) and Firefox (FxiOS) as other iOS browsers', () => {
  for (const ua of [UA_IPHONE_CHROME, UA_IPHONE_FIREFOX]) {
    const state = detectPwaState({ userAgent: ua, maxTouchPoints: 5 })
    assert.equal(state.isIos, true)
    assert.equal(state.isIosSafari, false)
    assert.equal(state.isIosOtherBrowser, true)
    assert.equal(state.isAndroid, false)
    assert.equal(state.isMobile, true)
    assert.equal(state.isStandalone, false)
    assert.equal(state.mode, 'ios-browser')
  }
})

test('detectPwaState recognizes iPadOS desktop-mode Safari via Macintosh UA + touch points', () => {
  const ipad = detectPwaState({ userAgent: UA_IPADOS_DESKTOP, maxTouchPoints: 5 })
  assert.deepEqual(ipad, {
    isIos: true,
    isIosSafari: true,
    isIosOtherBrowser: false,
    isAndroid: false,
    isMobile: true,
    isStandalone: false,
    hasInstallPrompt: false,
    mode: 'ios-safari',
  })

  // Real macOS Safari without multi-touch must stay desktop browser.
  const mac = detectPwaState({ userAgent: UA_IPADOS_DESKTOP, maxTouchPoints: 0 })
  assert.equal(mac.isIos, false)
  assert.equal(mac.isMobile, false)
  assert.equal(mac.mode, 'browser')
})

test('detectPwaState reports installed mode on iPhone standalone', () => {
  const state = detectPwaState({
    userAgent: UA_IPHONE_SAFARI,
    maxTouchPoints: 5,
    standalone: true,
  })
  assert.equal(state.isIos, true)
  assert.equal(state.isStandalone, true)
  assert.equal(state.mode, 'installed')
})

test('detectPwaState reports prompt mode on Android Chrome with install prompt', () => {
  const state = detectPwaState({
    userAgent: UA_ANDROID_CHROME,
    maxTouchPoints: 5,
    hasInstallPrompt: true,
  })
  assert.deepEqual(state, {
    isIos: false,
    isIosSafari: false,
    isIosOtherBrowser: false,
    isAndroid: true,
    isMobile: true,
    isStandalone: false,
    hasInstallPrompt: true,
    mode: 'prompt',
  })

  // Installed takes precedence even if an install prompt flag is passed.
  const installed = detectPwaState({
    userAgent: UA_ANDROID_CHROME,
    maxTouchPoints: 5,
    standalone: true,
    hasInstallPrompt: true,
  })
  assert.equal(installed.mode, 'installed')
})

test('detectPwaState recognizes desktop browsers with and without install prompt', () => {
  const plain = detectPwaState({ userAgent: UA_DESKTOP_WINDOWS, maxTouchPoints: 0 })
  assert.deepEqual(plain, {
    isIos: false,
    isIosSafari: false,
    isIosOtherBrowser: false,
    isAndroid: false,
    isMobile: false,
    isStandalone: false,
    hasInstallPrompt: false,
    mode: 'browser',
  })

  const promptable = detectPwaState({
    userAgent: UA_DESKTOP_WINDOWS,
    maxTouchPoints: 0,
    hasInstallPrompt: true,
  })
  assert.equal(promptable.isMobile, false)
  assert.equal(promptable.hasInstallPrompt, true)
  assert.equal(promptable.mode, 'prompt')
})

test('browser helpers degrade safely under Node without DOM globals', async () => {
  assert.equal(getBrowserPwaState().mode, 'browser')
  assert.equal(isInstallBannerDismissed(), false)
  assert.doesNotThrow(() => dismissInstallBanner())
  const unsub = subscribeInstallPrompt(() => {})
  assert.doesNotThrow(() => unsub())
  assert.equal(await triggerNativeInstall(), 'unavailable')
})
