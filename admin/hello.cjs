const { execFile } = require('node:child_process')

const DEFAULT_MESSAGE = 'Sign in to Lucid Admin'

function sanitizeMessage(message) {
  const cleaned = String(message ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
  return cleaned || DEFAULT_MESSAGE
}

const WINRT_PREAMBLE = [
  "$ProgressPreference = 'SilentlyContinue'",
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  '[Windows.Security.Credentials.UI.UserConsentVerifier, Windows.Security.Credentials.UI, ContentType = WindowsRuntime] | Out-Null',
  "$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
].join('\n')

function availabilityScript() {
  return [
    WINRT_PREAMBLE,
    '$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::CheckAvailabilityAsync()',
    '$task = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerifierAvailability]).Invoke($null, @($op))',
    '$task.Wait(-1) | Out-Null',
    '[Console]::Out.Write($task.Result.ToString())',
  ].join('\n')
}

function verificationScript(message) {
  const safe = sanitizeMessage(message)
  const b64 = Buffer.from(safe, 'utf8').toString('base64')
  return [
    WINRT_PREAMBLE,
    `$msg = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}'))`,
    '$op = [Windows.Security.Credentials.UI.UserConsentVerifier]::RequestVerificationAsync($msg)',
    '$task = $asTaskGeneric.MakeGenericMethod([Windows.Security.Credentials.UI.UserConsentVerificationResult]).Invoke($null, @($op))',
    '$task.Wait(-1) | Out-Null',
    '[Console]::Out.Write($task.Result.ToString())',
  ].join('\n')
}

function defaultRunner(script, timeout = 60000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      { windowsHide: true, timeout },
      (err, stdout) => {
        if (err) reject(err)
        else resolve(String(stdout ?? ''))
      },
    )
  })
}

function parseStatus(output, fallback) {
  const raw = typeof output === 'string' ? output : String(output?.stdout ?? '')
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const last = lines.at(-1) || ''
  return /^[A-Za-z][A-Za-z0-9_]*$/.test(last) ? last : fallback
}

function createHello(runner) {
  const custom = typeof runner === 'function'
  const exec = custom ? runner : defaultRunner

  async function isAvailable() {
    if (!custom && process.platform !== 'win32') return { available: false, status: 'Unavailable' }
    try {
      const out = await exec(availabilityScript(), 15000)
      const status = parseStatus(out, 'Unavailable')
      return { available: status === 'Available', status }
    } catch {
      return { available: false, status: 'Unavailable' }
    }
  }

  async function verify(message = DEFAULT_MESSAGE) {
    if (!custom && process.platform !== 'win32') return { verified: false, status: 'Unavailable' }
    try {
      const out = await exec(verificationScript(message), 60000)
      const status = parseStatus(out, 'Canceled')
      return { verified: status === 'Verified', status }
    } catch (err) {
      return { verified: false, status: err?.killed ? 'Canceled' : 'Unavailable' }
    }
  }

  return { isAvailable, verify, sanitizeMessage }
}

const shared = createHello()

module.exports = {
  createHello,
  isAvailable: shared.isAvailable,
  verify: shared.verify,
  sanitizeMessage,
}
