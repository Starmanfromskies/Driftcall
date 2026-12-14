import type { AudioProcessorOptions, LocalAudioTrack } from 'livekit-client'

type Capture = { input: string; noiseMode: string }

export function micOptions(prefs: Capture) {
  return {
    deviceId: prefs.input || 'default',
    noiseSuppression: prefs.noiseMode === 'system',
    echoCancellation: true,
    autoGainControl: true,
  }
}

// Chromium can resolve applyConstraints while keeping the old filter, or drop
// echo cancellation across device switches. Never send a system-suppressed
// stream through a second neural suppression pass, and reacquire if AEC turned off.
export async function syncMicMode(track: LocalAudioTrack, prefs: Capture) {
  const actual = track.getSourceTrackSettings()
  const wanted = prefs.noiseMode === 'system'
  const wrongNoise = actual.noiseSuppression !== undefined && actual.noiseSuppression !== wanted
  const missingEcho = actual.echoCancellation === false
  if (!wrongNoise && !missingEcho) return
  const next = {
    ...micOptions(prefs),
    ...(wrongNoise ? { noiseSuppression: { exact: wanted } } : {}),
  }
  if (missingEcho) {
    try {
      await track.restartTrack({ ...next, echoCancellation: { exact: true } })
      return
    } catch {
      // Fall back if the capture device rejects an exact echoCancellation constraint.
    }
  }
  await track.restartTrack(next)
}

// LiveKit owns the capture track and AudioContext, including re-acquisition
// after changing inputs. Only the gain graph and its output belong to us.
class InputGain {
  readonly name = 'Lucid voice processing'
  private graph?: { output: AudioNode; close(): void }
  readonly settings: import('./audioEngine').Processing
  constructor(settings: import('./audioEngine').Processing) {
    this.settings = { noiseMode: settings.noiseMode }
  }
  processedTrack?: MediaStreamTrack
  private source?: MediaStreamAudioSourceNode
  private node?: GainNode
  private level = 1

  setVolume(percent: number) {
    this.level = percent / 100
    if (this.node) this.node.gain.setTargetAtTime(this.level, this.node.context.currentTime, 0.01)
  }

  async init({ audioContext, track }: AudioProcessorOptions) {
    this.source = audioContext.createMediaStreamSource(new MediaStream([track]))
    this.node = audioContext.createGain()
    this.node.gain.value = this.level
    const output = audioContext.createMediaStreamDestination()
    output.channelCount = 1
    this.graph = await (await import('./audioEngine')).voiceChain(audioContext, this.source, this.settings)
    this.graph.output.connect(this.node).connect(output)
    this.processedTrack = output.stream.getAudioTracks()[0]
  }

  async restart(options: AudioProcessorOptions) {
    await this.destroy()
    await this.init(options)
  }

  async destroy() {
    this.graph?.close()
    this.graph = undefined
    this.source?.disconnect()
    this.node?.disconnect()
    this.processedTrack?.stop()
  }
}

export async function setInputVolume(
  track: LocalAudioTrack,
  percent: number,
  settings: import('./audioEngine').Processing,
) {
  const current = track.getProcessor()
  if (current instanceof InputGain && current.settings.noiseMode === settings.noiseMode)
    current.setVolume(percent)
  else if (
    current instanceof InputGain ||
    percent !== 100 ||
    ['rnnoise', 'gtcrn', 'dfn3'].includes(settings.noiseMode)
  ) {
    const gain = new InputGain(settings)
    gain.setVolume(percent)
    await track.setProcessor(gain)
  }
}

const keyNames: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  IntlBackslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Escape: 'Esc',
  ContextMenu: 'Menu',
  ArrowUp: 'Up Arrow',
  ArrowDown: 'Down Arrow',
  ArrowLeft: 'Left Arrow',
  ArrowRight: 'Right Arrow',
  NumpadAdd: 'Numpad +',
  NumpadSubtract: 'Numpad -',
  NumpadMultiply: 'Numpad *',
  NumpadDivide: 'Numpad /',
  NumpadDecimal: 'Numpad .',
  NumpadEqual: 'Numpad =',
  NumpadComma: 'Numpad ,',
}
const modifiers: Record<string, string> = { Control: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Meta: 'Windows' }

// Readable name for a push-to-talk key saved as a KeyboardEvent.code, for example
// 'ControlRight' is 'Right Ctrl' and 'KeyV' is 'V'.
export function keyName(code: string) {
  if (keyNames[code]) return keyNames[code]
  const side = /^(Control|Shift|Alt|Meta|OS)(Left|Right)$/.exec(code)
  if (side) return side[2] + ' ' + (modifiers[side[1]] ?? 'Windows')
  const single = /^(?:Key|Digit)(\w)$/.exec(code)
  if (single) return single[1]
  if (/^Numpad./.test(code)) return 'Numpad ' + code.slice(6)
  return code.replace(/([a-z])([A-Z0-9])/g, '$1 $2')
}

export async function setMicBitrate(sender: RTCRtpSender, kbps: number) {
  const params = sender.getParameters()
  const maxBitrate = kbps * 1000
  if (!params.encodings.length || params.encodings.every((e) => e.maxBitrate === maxBitrate)) return
  for (const encoding of params.encodings) encoding.maxBitrate = maxBitrate
  await sender.setParameters(params)
}
