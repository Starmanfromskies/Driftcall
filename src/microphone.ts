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
  private graph?: { output: AudioNode; hasGate: boolean; setThreshold(n: number): void; close(): void }
  readonly settings: import('./audioEngine').Processing
  constructor(settings: import('./audioEngine').Processing) {
    this.settings = { noiseMode: settings.noiseMode, micThreshold: settings.micThreshold ?? 0 }
  }
  processedTrack?: MediaStreamTrack
  private source?: MediaStreamAudioSourceNode
  private node?: GainNode
  private analyser?: AnalyserNode
  private unsubMeter?: () => void
  private meterTimer = 0
  private level = 1

  get hasGate() {
    return !!this.graph?.hasGate
  }

  setVolume(percent: number) {
    this.level = percent / 100
    if (this.node) this.node.gain.setTargetAtTime(this.level, this.node.context.currentTime, 0.01)
  }

  setThreshold(threshold: number) {
    this.settings.micThreshold = threshold
    this.graph?.setThreshold(threshold)
  }

  private stopMeterLoop() {
    if (this.meterTimer) {
      window.clearInterval(this.meterTimer)
      this.meterTimer = 0
    }
    if (this.analyser) {
      try {
        this.source?.disconnect(this.analyser)
      } catch {}
      this.analyser.disconnect()
      this.analyser = undefined
    }
  }

  private startMeterLoop(gate: typeof import('./micGate')) {
    if (this.meterTimer || !this.source) return
    const ctx = this.source.context as AudioContext
    if (ctx.state === 'closed') return
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    analyser.smoothingTimeConstant = 0.65
    this.source.connect(analyser)
    this.analyser = analyser
    const time = new Float32Array(analyser.fftSize)
    const freq = new Uint8Array(analyser.frequencyBinCount)
    this.meterTimer = window.setInterval(() => {
      if (document.hidden || !this.analyser) return
      analyser.getFloatTimeDomainData(time)
      analyser.getByteFrequencyData(freq)
      let sum = 0
      for (let i = 0; i < time.length; i++) sum += time[i] * time[i]
      const rms = Math.sqrt(sum / time.length) * this.level
      const percent = gate.rmsToPercent(rms)
      const threshold = this.settings.micThreshold ?? 0
      gate.publishLiveMic({ percent, open: threshold <= 0 || percent >= threshold, bands: freq })
    }, 33)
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
    const gate = await import('./micGate')
    this.unsubMeter = gate.registerLiveMicSource((enabled) => {
      if (enabled) this.startMeterLoop(gate)
      else this.stopMeterLoop()
    })
  }

  async restart(options: AudioProcessorOptions) {
    await this.destroy()
    await this.init(options)
  }

  async destroy() {
    this.unsubMeter?.()
    this.unsubMeter = undefined
    this.stopMeterLoop()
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
  const threshold = Math.max(0, Math.min(100, settings.micThreshold ?? 0))
  const current = track.getProcessor()
  if (
    current instanceof InputGain &&
    current.settings.noiseMode === settings.noiseMode &&
    (current.hasGate || threshold === 0)
  ) {
    current.setVolume(percent)
    current.setThreshold(threshold)
  } else if (
    current instanceof InputGain ||
    percent !== 100 ||
    threshold > 0 ||
    ['rnnoise', 'gtcrn', 'dfn3'].includes(settings.noiseMode)
  ) {
    const gain = new InputGain({ noiseMode: settings.noiseMode, micThreshold: threshold })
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

type ExtendedAudioEncoding = RTCRtpEncodingParameters & {
  adaptivePtime?: boolean
  networkPriority?: RTCPriorityType
}

export type MicEncodingOptions = {
  kbps: number
  adaptivePtime?: boolean
  priority?: RTCPriorityType
}

const unsupportedExtendedParams = new WeakSet<RTCRtpSender>()

export async function applyMicEncoding(sender: RTCRtpSender, options: MicEncodingOptions) {
  const params = sender.getParameters()
  const maxBitrate = Math.round(options.kbps * 1000)
  const priority = options.priority ?? 'high'
  const useExtended = !unsupportedExtendedParams.has(sender)
  const adaptivePtime = useExtended ? options.adaptivePtime : undefined
  if (!params.encodings.length) return
  const unchanged = params.encodings.every((e) => {
    const ext = e as ExtendedAudioEncoding
    return (
      ext.maxBitrate === maxBitrate &&
      (!useExtended || ext.priority === priority) &&
      (!useExtended || ext.networkPriority === undefined || ext.networkPriority === priority) &&
      (adaptivePtime === undefined || ext.adaptivePtime === adaptivePtime)
    )
  })
  if (unchanged) return
  for (const encoding of params.encodings) {
    const ext = encoding as ExtendedAudioEncoding
    ext.maxBitrate = maxBitrate
    if (useExtended) {
      ext.priority = priority
      ext.networkPriority = priority
      if (adaptivePtime !== undefined) ext.adaptivePtime = adaptivePtime
    }
  }
  try {
    await sender.setParameters(params)
  } catch {
    // Some WebRTC implementations reject adaptivePtime or networkPriority; remember and retry with core fields.
    unsupportedExtendedParams.add(sender)
    const fallback = sender.getParameters()
    if (!fallback.encodings.length) return
    for (const encoding of fallback.encodings) {
      encoding.maxBitrate = maxBitrate
      encoding.priority = priority
    }
    try {
      await sender.setParameters(fallback)
    } catch {
      const minimal = sender.getParameters()
      if (!minimal.encodings.length) return
      for (const encoding of minimal.encodings) encoding.maxBitrate = maxBitrate
      await sender.setParameters(minimal)
    }
  }
}

export async function setMicBitrate(sender: RTCRtpSender, kbps: number) {
  await applyMicEncoding(sender, { kbps })
}
